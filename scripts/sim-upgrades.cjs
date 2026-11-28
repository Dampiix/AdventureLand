// Upgrade strategy simulator (design talk 2026-11-25 / 2026-11-27, nothing in the bot yet).
// Monte Carlo with the server's own upgrade and compound formulas (node/server.js socket "upgrade" / "compound"):
// base chance from G.upgrades / G.compounds, scroll grade bonus, offering branches, the grace terms (item grace, own
// failure grace per level, offering grace), the caps, and what a success or a failure does to every grace.
// Not modelled: server grace (other players reset it - taken as 0), the lucky inventory slot, massproduction.
//
// Strategies (per attempt the option with the lowest expected gold per success, E = (k x V + scroll + offering) / p,
// k = 1 upgrade / 3 compound, V = what the risked copy costs to replace, p = the exact preview with the live grace):
//   A  scroll choice only (grade or one above) - what the workshop does today
//   B  A x {no offering, Primling}
//   C  B + fodder: before a step the cheap fodder (Helmet) is failed at that level to fill our failure grace when the
//      saving on the main step beats the fodder's cost (upgrades only - compounds have no player failure grace)
//
// Run: node scripts/sim-upgrades.cjs <G.js> [--primling 8000000] [--targets 1500] [--seed 1]
const fs = require("fs");

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf("--" + name); return i >= 0 ? Number(args[i + 1]) : def; };
new Function(fs.readFileSync(args[0], "utf8") + "\nglobalThis.G = G;")();

// ---- parameters (values without market prices; change here) ------------------------------------------------------
let PRIMLING = opt("primling", 8000000);          // own supply cost of one Primling (design talk: 6-10M; our buy order: 350k)
const TARGETS = opt("targets", 1500);              // finished copies per item and strategy
const CAMPAIGN = 5;                                // copies made back to back (grace carries over), then a fresh state
const FODDER = "helmet";                           // the cheapest shop upgrade item
const ITEMS = [
    // name, target level, value of a +0 copy, where that value comes from
    { name: "firestaff", to: 8, base: 160000, why: "essence of fire 140k (our buy order) + the shop staff" },
    { name: "ololipop", to: 8, base: 150000, why: "our buy order (4-5 per Jr. kill)" },
    { name: "helmet1", to: 8, base: 96000, why: "game value x3 (the workshop's rule for drops)" },
    { name: "helmet", to: 8, base: 3200, why: "NPC price" },
    { name: "cave_loaded_die", to: 2, base: 216000, why: "game value x3 (10 Cave Amber)" },
    { name: "intring", to: 4, base: 24000, why: "NPC price" },
];

// ---- seeded random ------------------------------------------------------------------------------------------------
const SEED = opt("seed", 1) >>> 0 || 1;
let seed = SEED;
function rand() { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; }

// ---- game data ----------------------------------------------------------------------------------------------------
function gradeAt(name, level) { // common_functions.js calculate_item_grade
    const d = G.items[name], g = d.grades || [9, 10, 11, 12];
    if (!(d.upgrade || d.compound)) return 0;
    return level >= g[3] ? 4 : level >= g[2] ? 3 : level >= g[1] ? 2 : level >= g[0] ? 1 : 0;
}
const price = (n) => G.items[n].g;
const OFFER = { offeringp: 1 }; // Primling grade 1 (Primordial Essence 27M and X 242M left out)

function newState() { return { ug: {}, og: 0 }; }

// Upgrade preview: copy { name, level, grace } with scroll grade sg and offering name or null.
function upChance(st, c, sg, off) {
    const n = c.level + 1, grade = gradeAt(c.name, c.level);
    if (sg < grade || grade === 4) return null;
    const o = (G.upgrades[gradeAt(c.name, 0)] || {})[n];
    if (!o) return null;
    const graw = Math.max(0, Math.min(n + 1, (c.grace || 0) + Math.min(3, (st.ug[n] || 0) / 4.5)) + st.og / 3.2);
    const grace = (o * graw) / n + graw / 1000;
    let p = o, high = false, inc = 0;
    if (sg > grade && n <= 10) { p = p * 1.2 + 0.01; high = true; inc += 0.4; }
    if (off) {
        const og = OFFER[off];
        if (og > grade + 1) { p = p * 1.7 + grace * 4; high = true; inc += 3; }
        else if (og > grade) { p = p * 1.5 + grace * 1.2; high = true; inc += 1; }
        else if (og === grade) { p = p * 1.4 + grace; inc += 0.4; }
        else if (og === grade - 1) { p = p * 1.15 + grace / 3.2; inc += 0.2; }
        else { p = p * 1.08 + grace / 4; inc += 0.1; }
    } else {
        p += Math.max(0, grace / 4.8 - 0.4 / ((n - 0.999) * (n - 0.999)));
    }
    p = high ? Math.min(p, o + 0.36, o * 3) : Math.min(p, o + 0.24, o * 2);
    return { p: Math.min(1, p), inc };
}
function upAttempt(st, c, sg, off) {
    const r = upChance(st, c, sg, off), n = c.level + 1;
    c.grace = (c.grace || 0) + r.inc + (rand() < 0.025 ? 1 : 0);
    if (rand() <= r.p) {
        st.ug[n] = 0;
        st.og *= off ? 0.25 : 1 - n * 0.005;
        c.level = n;
        return true;
    }
    const add = (l, v) => { st.ug[l] = (st.ug[l] || 0) + v; };
    add(n - 1, 1); add(n, 1);
    if (n >= 8 && n <= 15) { add(n - 1, 1); add(n - 2, 2 + (off ? 1 : 0)); add(n - 3, 2 + (off ? 2 : 0)); }
    if (off) st.og += 0.6;
    return false;
}

// Compound preview: three copies of name +level with their graces.
function cpChance(st, name, level, graces, sg, off) {
    const n = level + 1, grade = gradeAt(name, level);
    if (sg < grade || grade === 4) return null;
    const ig = level >= 3 ? gradeAt(name, level - 2) : gradeAt(name, 0);
    const o = (G.compounds[ig] || {})[n];
    if (!o) return null;
    let p = o, high = 0, bonus = 0;
    if (sg > grade) { p = p * 1.1 + 0.001; bonus += 0.4; high = sg - grade; }
    const sum = graces[0] + graces[1] + graces[2];
    let ng;
    if (off) {
        const og = OFFER[off];
        const grace = 0.027 * (sum + 0.5 + st.og);
        let inc = 0.5;
        if (og > grade + 1) { p = p * 1.64 + grace * 2; high = 1; inc = 3; }
        else if (og > grade) { p = p * 1.48 + grace; high = 1; inc = 1; }
        else if (og === grade) { p = p * 1.36 + Math.min(30 * 0.027, grace); }
        else if (og === grade - 1) { p = p * 1.15 + Math.min(25 * 0.019, grace) / Math.max(level - 2, 1); inc = 0.2; }
        else { p = p * 1.08 + Math.min(15 * 0.015, grace) / Math.max(level - 1, 1); inc = 0.1; }
        ng = sum / 6.4 + bonus + inc;
    } else {
        const grace = 0.007 * (sum + st.og);
        p += Math.min(25 * 0.007, grace) / Math.max(level - 1, 1);
        ng = Math.max(graces[0], graces[1], graces[2]) / 6.4 + bonus;
    }
    p = Math.min(p, o * (3 + high * 0.6), o + 0.2 + high * 0.05);
    return { p: Math.min(1, p), ng };
}
function cpAttempt(st, name, level, graces, sg, off) {
    const r = cpChance(st, name, level, graces, sg, off), n = level + 1;
    if (rand() <= r.p) { st.og = off ? 0 : st.og * (1 - n * 0.02); return { name, level: n, grace: r.ng }; }
    if (off) st.og += 0.4;
    return null;
}

// ---- replacement values: V[L] built up with the cheapest scroll and no grace (the workshop's copyValue) ------------
function valueTable(name, to, base) {
    const comp = !!G.items[name].compound, k = comp ? 3 : 1, pre = comp ? "cscroll" : "scroll";
    const V = [base];
    for (let L = 0; L < to; L++) {
        let best = Infinity;
        for (let sg = gradeAt(name, L); sg <= Math.min(2, gradeAt(name, L) + 1); sg++) {
            const r = comp ? cpChance(newState(), name, L, [0, 0, 0], sg, null) : upChance(newState(), { name, level: L, grace: 0 }, sg, null);
            if (r) best = Math.min(best, (k * V[L] + price(pre + sg)) / r.p);
        }
        V.push(best);
    }
    return V;
}
const VF = valueTable(FODDER, 10, price(FODDER));

// ---- the decision ---------------------------------------------------------------------------------------------------
function options(strategy) { return strategy === "A" ? [null] : [null, "offeringp"]; }
function choose(st, strategy, comp, name, level, graceOrCopy, V) {
    const k = comp ? 3 : 1, pre = comp ? "cscroll" : "scroll", grade = gradeAt(name, level);
    let best = null;
    for (let sg = grade; sg <= Math.min(2, grade + 1); sg++) {
        for (const off of options(strategy)) {
            const r = comp ? cpChance(st, name, level, graceOrCopy, sg, off) : upChance(st, graceOrCopy, sg, off);
            if (!r) continue;
            const E = (k * V[level] + price(pre + sg) + (off ? PRIMLING : 0)) / r.p;
            if (!best || E < best.E) best = { sg, off, E, p: r.p };
        }
    }
    return best;
}

// ---- one finished copy ----------------------------------------------------------------------------------------------
function makeCopy(st, it, strategy, V, acc) {
    const comp = !!G.items[it.name].compound, pre = comp ? "cscroll" : "scroll";
    function make(level) {
        if (level === 0) { acc.gold += it.base; acc.bases++; return { name: it.name, level: 0, grace: 0 }; }
        for (;;) {
            if (comp) {
                const cs = [make(level - 1), make(level - 1), make(level - 1)];
                const gr = cs.map((c) => c.grace);
                const b = choose(st, strategy, true, it.name, level - 1, gr, V);
                pay(b, level, acc, pre);
                const res = cpAttempt(st, it.name, level - 1, gr, b.sg, b.off);
                if (res) return res;
            } else {
                const c = make(level - 1);
                for (;;) { // the same copy until it breaks
                    if (strategy === "C") fodder(st, c, V, acc);
                    const b = choose(st, strategy, false, it.name, c.level, c, V);
                    pay(b, c.level + 1, acc, pre);
                    if (!upAttempt(st, c, b.sg, b.off)) break;
                    if (c.level === level) return c;
                }
            }
        }
    }
    return make(it.to);
}
function pay(b, level, acc, pre) {
    acc.gold += price(pre + b.sg) + (b.off ? PRIMLING : 0);
    if (b.off) acc.prim++;
    acc.attempts++;
    if (level === acc.to) { acc.last++; const key = "s" + b.sg + (b.off ? "+P" : ""); acc.lastPick[key] = (acc.lastPick[key] || 0) + 1; }
}
// Fodder: Helmet +(n-1) failed at n while that saves more on the main step than it costs (each fodder copy charged in full).
function fodder(st, c, V, acc) {
    const n = c.level + 1;
    if (n < 5) return;
    for (let guard = 0; guard < 40 && (st.ug[n] || 0) < 13.5; guard++) {
        const f = { name: FODDER, level: n - 1, grace: 0 }, fsg = gradeAt(FODDER, n - 1);
        const fp = upChance(st, f, fsg, null);
        if (!fp || fp.p > 0.5) return;
        const now = choose(st, "B", false, c.name, c.level, c, V).E;
        const full = choose({ ug: Object.assign({}, st.ug, { [n]: 13.5 }), og: st.og }, "B", false, c.name, c.level, c, V).E;
        const need = Math.ceil(13.5 - (st.ug[n] || 0));
        const cost = (need * (VF[n - 1] + price("scroll" + fsg))) / (1 - fp.p);
        if (now - full <= cost) return;
        acc.gold += VF[n - 1] + price("scroll" + fsg); acc.fodder++;
        upAttempt(st, f, fsg, null);
    }
}

// ---- run ----------------------------------------------------------------------------------------------------------
const fmt = (g) => (g >= 1e9 ? (g / 1e9).toFixed(2) + "B" : g >= 1e6 ? (g / 1e6).toFixed(1) + "M" : g >= 1e3 ? Math.round(g / 1e3) + "k" : String(Math.round(g)));
function run(it, strategy) {
    seed = SEED; // the same random numbers for every strategy: a difference is the strategy, not luck
    const V = valueTable(it.name, it.to, it.base);
    const acc = { gold: 0, bases: 0, prim: 0, attempts: 0, last: 0, fodder: 0, to: it.to, lastPick: {} };
    const costs = [];
    for (let t = 0; t < TARGETS; t += CAMPAIGN) {
        const st = newState();
        for (let k = 0; k < CAMPAIGN; k++) { const g0 = acc.gold; makeCopy(st, it, strategy, V, acc); costs.push(acc.gold - g0); }
    }
    costs.sort((a, b) => a - b);
    const N = costs.length;
    return { V, mean: acc.gold / N, p90: costs[Math.floor(N * 0.9)], bases: acc.bases / N, prim: acc.prim / N, last: acc.last / N, fodder: acc.fodder / N, pick: acc.lastPick };
}

// Check: the formulas against the live previews of 2026-11-25 (merchant, own grace 13 at +8, fire weapon +7 -> +8).
{
    const st = { ug: { 8: 13 }, og: 0 }, c = { name: "firestaff", level: 7, grace: 0 };
    const hi = upChance(st, c, 1, null).p, hiP = upChance(st, c, 1, "offeringp").p, raP = upChance(st, c, 2, "offeringp").p;
    console.log("check vs live preview: High " + (hi * 100).toFixed(1) + "% (14.3), High+Primling " + (hiP * 100).toFixed(1) + "% (24.9), Rare+Primling " + (raP * 100).toFixed(1) + "% (30.3)");
}
// ---- program mode (--program): a whole upgrade plan, a limited Primling stock, the bot decides each Primling ---------
// No Primling value is set. The bot's own demand list gives it one: every planned step's saving per Primling
// (live preview: (E without - E with, Primling free) x chance with), the stock plus the measured inflow over the plan's
// horizon (gold left / gear income per day) go to the best steps first; the last step that still gets one is the
// threshold. A step uses a Primling when its live saving is at least the threshold.
const PROGRAM = [["firestaff", 8], ["firestaff", 8], ["cave_loaded_die", 2], ["intring", 4], ["ololipop", 8], ["ololipop", 8], ["ololipop", 8]]
    .map(([name, to]) => ({ name, to, base: ITEMS.find((i) => i.name === name).base }));
const STOCK = opt("stock", 20), INFLOW = opt("inflow", 1), INCOME = opt("income", 72000000), PROGRAMS = opt("programs", 400);
// Wait rule (policy "wait"): a step that would get a Primling by the threshold but finds none waits for the next one
// (the merchant works other wishes meanwhile) - at most MAXWAIT days per job, then it goes on without.
const MAXWAIT = opt("maxwait", 7);

function bestOpt(st, comp, name, level, g, V, withP) {
    const k = comp ? 3 : 1, pre = comp ? "cscroll" : "scroll", grade = gradeAt(name, level);
    let best = null;
    for (let sg = grade; sg <= Math.min(2, grade + 1); sg++) {
        const r = comp ? cpChance(st, name, level, g, sg, withP ? "offeringp" : null) : upChance(st, g, sg, withP ? "offeringp" : null);
        if (!r) continue;
        const E = (k * V[level] + price(pre + sg)) / r.p; // the Primling itself costs no gold here
        if (!best || E < best.E) best = { sg, off: withP ? "offeringp" : null, E, p: r.p };
    }
    return best;
}
// Gold saved per Primling used on this step, now.
function savingPerPrim(st, comp, name, level, g, V) {
    const a = bestOpt(st, comp, name, level, g, V, false), b = bestOpt(st, comp, name, level, g, V, true);
    return !b || b.E >= a.E ? 0 : (a.E - b.E) * b.p;
}
// A job's demand (neutral state, fresh copies): per step the saving per Primling and how many it would use.
function jobDemand(job) {
    const comp = !!G.items[job.name].compound, k = comp ? 3 : 1, V = valueTable(job.name, job.to, job.base), out = [];
    let need = 1;
    for (let L = job.to - 1; L >= 0; L--) {
        const g = comp ? [0, 0, 0] : { name: job.name, level: L, grace: 0 };
        const s = savingPerPrim(newState(), comp, job.name, L, g, V);
        const p = (s > 0 ? bestOpt(newState(), comp, job.name, L, g, V, true) : bestOpt(newState(), comp, job.name, L, g, V, false)).p;
        const att = need / p;
        if (s > 0) out.push({ s, n: att, at: job.name + "+" + (L + 1) });
        need = k * att;
    }
    return { list: out, gold: V[job.to], V };
}
function threshold(jobsLeft, stock) {
    const list = [].concat(...jobsLeft.map((d) => d.list)).sort((a, b) => b.s - a.s);
    const days = jobsLeft.reduce((t, d) => t + d.gold, 0) / INCOME;
    const supply = stock + INFLOW * days;
    let cum = 0;
    for (const e of list) { cum += e.n; if (cum > supply) return e.s; }
    return 0;
}
function runPolicy(policy, stock0) {
    seed = SEED;
    const demands = PROGRAM.map(jobDemand);
    const res = { gold: [], days: [], used: [], left: [], waited: [], where: {} };
    for (let r = 0; r < PROGRAMS; r++) {
        const st = newState();
        let stock = policy === "unlimited" ? Infinity : stock0, frac = 0, gold = 0, used = 0, waited = 0, jobWait = 0;
        const spend = (g) => { gold += g; frac += (INFLOW * g) / INCOME; while (frac >= 1) { stock++; frac--; } };
        PROGRAM.forEach((job, j) => {
            const comp = !!G.items[job.name].compound, pre = comp ? "cscroll" : "scroll", V = demands[j].V;
            jobWait = 0;
            const decide = (L, g) => {
                const s = policy === "never" ? 0 : savingPerPrim(st, comp, job.name, L, g, V);
                let useP = s > 0 && stock >= 1;
                if (s > 0 && (policy === "shadow" || policy === "wait")) {
                    const want = s >= threshold(demands.slice(j), stock);
                    useP = want && stock >= 1;
                    if (want && stock < 1 && policy === "wait" && INFLOW > 0) {
                        const dt = (1 - frac) / INFLOW; // days until the next Primling arrives
                        if (jobWait + dt <= MAXWAIT) { jobWait += dt; waited += dt; frac = 0; stock++; useP = true; }
                    }
                }
                const b = bestOpt(st, comp, job.name, L, g, V, useP);
                spend(price(pre + b.sg));
                if (useP) { stock--; used++; const key = job.name + "+" + (L + 1); res.where[key] = (res.where[key] || 0) + 1; }
                return b;
            };
            const make = (level) => {
                if (level === 0) { spend(job.base); return { name: job.name, level: 0, grace: 0 }; }
                for (;;) {
                    if (comp) {
                        const cs = [make(level - 1), make(level - 1), make(level - 1)], gr = cs.map((c) => c.grace);
                        const b = decide(level - 1, gr);
                        const out = cpAttempt(st, job.name, level - 1, gr, b.sg, b.off);
                        if (out) return out;
                    } else {
                        const c = make(level - 1);
                        for (;;) {
                            const b = decide(c.level, c);
                            if (!upAttempt(st, c, b.sg, b.off)) break;
                            if (c.level === level) return c;
                        }
                    }
                }
            };
            make(job.to);
        });
        res.gold.push(gold); res.days.push(gold / INCOME + waited); res.used.push(used); res.left.push(stock); res.waited.push(waited);
    }
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const sorted = res.gold.slice().sort((a, b) => a - b);
    return { gold: mean(res.gold), p90: sorted[Math.floor(sorted.length * 0.9)], days: mean(res.days), used: mean(res.used), left: mean(res.left), waited: mean(res.waited), where: res.where };
}
function runProgram() {
    console.log("Program: " + PROGRAM.map((j) => G.items[j.name].name + " +" + j.to).join(", "));
    console.log("Primling stock " + STOCK + ", inflow " + INFLOW + "/day, gear income " + fmt(INCOME) + "/day, " + PROGRAMS + " runs; gold = scrolls + base copies (Primlings counted apart)\n");
    console.log("Demand list at the start (saving per Primling, Primlings that step would use):");
    PROGRAM.map(jobDemand).forEach((d, j) => console.log("  " + (j + 1) + ". " + d.list.map((e) => e.at + " " + fmt(e.s) + " x" + e.n.toFixed(1)).join(", ") + "  (job ~" + fmt(d.gold) + ")"));
    console.log("  threshold at the start: " + fmt(threshold(PROGRAM.map(jobDemand), STOCK)) + " per Primling\n");
    for (const pol of ["never", "always", "shadow", "wait", "unlimited"]) {
        const r = runPolicy(pol, STOCK);
        const where = Object.entries(r.where).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => k + " " + (v / PROGRAMS).toFixed(1)).join(", ");
        console.log("  " + pol.padEnd(9) + fmt(r.gold).padStart(7) + " (90%: " + fmt(r.p90).padStart(7) + ")  " + r.days.toFixed(1).padStart(5) + " days" + (r.waited ? " (" + r.waited.toFixed(1) + " waiting)" : "") + "  Primlings used " + r.used.toFixed(1).padStart(5) + ", left " + (isFinite(r.left) ? r.left.toFixed(1) : "-").padStart(5) + (where ? "  [" + where + "]" : ""));
    }
}
// ---- time mode (--time): copy values from replacement time + the delay penalty (design talk 2026-11-27) -------------
// A +0 copy is worth its gold part plus the hours a new one takes at base rates (no bonuses, stock not counted) x the
// base gold per hour. Per step every path also pays a delay penalty: (its copy-farm hours - the fastest path's) x the
// base gold per hour - the time without the upgrade. As the fastest path's hours are the same for every path of a step,
// the choice equals cost = (V + scroll + offering) / p + RATE x H / p, H = the copy-farm hours inside the risked copy.
// Three rules side by side: "gold" (hours ignored), "once" (hours in the copy value only), "twice" (+ delay penalty).
// Upgrades only. Run: node scripts/sim-upgrades.cjs <G.js> --time [--rate 3000000] [--primling 8000000] [--targets 1500]
const RATE = opt("rate", 3000000);
const TITEMS = [
    { name: "helmet", to: 8, gold: 3200, hrs: 0, why: "NPC" },
    { name: "firestaff", to: 8, gold: 12400 + 20000, hrs: 0.6, why: "staff + craft; essence ~0.6 h (Phoenix ~10 kills/h x 4 fire weapons x 1:25)" },
    { name: "ololipop", to: 8, gold: 0, hrs: 7.2, why: "Jr. respawn 7.2 h, 1 per kill" },
    { name: "vhammer", to: 6, gold: 0, hrs: 100, why: "ROUGH: Lestat 2 x 0.5 % per kill, ~1 h per crypt run incl. key" },
    { name: "gstaff", to: 5, gold: 180000, hrs: 800000000 / 3000000, why: "Essence of Greed ~800M own cost (player's estimate) as hours" },
];
const scrollsFor = (name, level) => { const g = gradeAt(name, level), out = []; for (let sg = g; sg <= Math.min(3, g + 1); sg++) if (G.items["scroll" + sg]) out.push(sg); return out; };
// The per-step choice. Vg = gold inside the copy, H = copy-farm hours inside it; rule gold / once / twice.
function tChoose(st, c, Vg, H, rule, withP) {
    let best = null;
    for (const sg of scrollsFor(c.name, c.level)) for (const off of withP ? [null, "offeringp"] : [null]) {
        const r = upChance(st, c, sg, off);
        if (!r) continue;
        const hv = rule === "gold" ? 0 : rule === "once" ? RATE * H : 2 * RATE * H;
        const E = (Vg + hv + price("scroll" + sg) + (off ? PRIMLING : 0)) / r.p;
        if (!best || E < best.E) best = { sg, off, E, p: r.p };
    }
    return best;
}
// Values per level built with the same rule, no grace, no Primling.
function tTable(it, rule) {
    const Vg = [it.gold], H = [it.hrs];
    for (let L = 0; L < it.to; L++) {
        const b = tChoose(newState(), { name: it.name, level: L, grace: 0 }, Vg[L], H[L], rule, false);
        Vg.push((Vg[L] + price("scroll" + b.sg)) / b.p); H.push(H[L] / b.p);
    }
    return { Vg, H };
}
function tRun(it, rule) {
    seed = SEED;
    const T = tTable(it, rule), acc = { gold: 0, bases: 0, prim: 0, pick: {}, last: 0 }, costs = [];
    for (let t = 0; t < TARGETS; t += CAMPAIGN) {
        const st = newState();
        for (let k = 0; k < CAMPAIGN; k++) {
            const g0 = acc.gold, b0 = acc.bases;
            const make = (level) => {
                if (level === 0) { acc.gold += it.gold; acc.bases++; return { name: it.name, level: 0, grace: 0 }; }
                for (;;) {
                    const c = make(level - 1);
                    for (;;) {
                        const b = tChoose(st, c, T.Vg[c.level], T.H[c.level], rule, true);
                        acc.gold += price("scroll" + b.sg); if (b.off) acc.prim++;
                        if (c.level + 1 === it.to) { acc.last++; const key = ["normal", "high", "rare", "legendary"][b.sg] + (b.off ? "+Primling" : ""); acc.pick[key] = (acc.pick[key] || 0) + 1; }
                        if (!upAttempt(st, c, b.sg, b.off)) break;
                        if (c.level === level) return c;
                    }
                }
            };
            make(it.to);
            costs.push(acc.gold - g0 + (acc.bases - b0) * it.hrs * RATE);
        }
    }
    const N = costs.length; costs.sort((a, b) => a - b);
    return { gold: acc.gold / N, bases: acc.bases / N, hrs: (acc.bases / N) * it.hrs, prim: acc.prim / N, p90: costs[Math.floor(N * 0.9)], pick: acc.pick, last: acc.last / N, T };
}
function runTime() {
    console.log("Time mode: base " + fmt(RATE) + "/h, Primling " + fmt(PRIMLING) + " (stand-in), " + TARGETS + " copies per item and rule, " + CAMPAIGN + " in a row share the grace");
    console.log("gold = scrolls + gold part of the copies (Primlings apart); hours = copy-farm hours; total = gold + hours x rate + Primlings x price\n");
    for (const it of TITEMS) {
        const d = G.items[it.name];
        console.log(d.name + " (" + it.name + ") +0 -> +" + it.to + "  grades " + JSON.stringify(d.grades) + "  copy: " + fmt(it.gold) + " gold + " + (+it.hrs.toFixed(1)) + " h  (" + it.why + ")");
        for (const rule of ["gold", "once", "twice"]) {
            const r = tRun(it, rule);
            const total = r.gold + r.hrs * RATE + r.prim * PRIMLING;
            const picks = Object.entries(r.pick).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + " " + Math.round((v / (r.last * TARGETS)) * 100) + "%").join(", ");
            console.log("  " + rule.padEnd(6) + "gold " + fmt(r.gold).padStart(7) + "  copies " + r.bases.toFixed(1).padStart(7) + "  hours " + r.hrs.toFixed(0).padStart(6) + "  Primlings " + r.prim.toFixed(1).padStart(5) + "  total " + fmt(total).padStart(7) + "  last step " + r.last.toFixed(1) + " tries (" + picks + ")");
        }
        const tw = tTable(it, "twice");
        console.log("  scroll per step (twice): " + tw.Vg.slice(0, -1).map((_, L) => "+" + (L + 1) + " " + ["n", "h", "r", "L"][tChoose(newState(), { name: it.name, level: L, grace: 0 }, tw.Vg[L], tw.H[L], "twice", false).sg]).join(" ") + "\n");
    }
}
if (args.includes("--time")) { runTime(); process.exit(0); }

// ---- R6 mode (--r6): Primlings by shadow price on top of the time rule (plan docs/architecture/upgrade-strategy.md) --
// Costs by R1-R3 (decision cost = (Vg + 2 x RATE x H + scroll) / p, the Primling itself costs no gold). The shadow price:
// every open step's saving per Primling ((cost without - cost with) x chance with) from a neutral state, the supply =
// stock + inflow (base, per day) over the remaining plan's days (gold / income + copy hours / 24); a step wants a
// Primling when its live saving is at least the last saving that still gets one.
// Policies: none (never a Primling) / shadow (uses one only when one is in stock, else goes without) /
// reserve (R4 + reservation: a step that wants one and has none waits for the next one, no maximum; once a step wanted
// one it keeps its claim for the rest of the job - a new demand does not take it away).
// Not modelled: the savings pot (Legendary scrolls are paid at once), other jobs going on while one waits (the clock
// just runs on), server grace. Run: node scripts/sim-upgrades.cjs <G.js> --r6 [--stock 20] [--inflow 1] [--programs 200]
const R6PLAN = [["firestaff", 8], ["firestaff", 8], ["ololipop", 8], ["ololipop", 8], ["ololipop", 8], ["helmet", 8], ["vhammer", 6], ["gstaff", 5]]
    .map(([name, to]) => Object.assign({}, TITEMS.find((i) => i.name === name), { to }));
function r6Best(st, c, Vg, H, withP) {
    let best = null;
    for (const sg of scrollsFor(c.name, c.level)) {
        const r = upChance(st, c, sg, withP ? "offeringp" : null);
        if (!r) continue;
        const E = (Vg + 2 * RATE * H + price("scroll" + sg)) / r.p;
        if (!best || E < best.E) best = { sg, off: withP ? "offeringp" : null, E, p: r.p };
    }
    return best;
}
function r6Saving(st, c, Vg, H) {
    const a = r6Best(st, c, Vg, H, false), b = r6Best(st, c, Vg, H, true);
    return !b || b.E >= a.E ? 0 : (a.E - b.E) * b.p;
}
function r6Demand(job) {
    const T = tTable(job, "twice"), out = [];
    let need = 1;
    for (let L = job.to - 1; L >= 0; L--) {
        const c = { name: job.name, level: L, grace: 0 };
        const s = r6Saving(newState(), c, T.Vg[L], T.H[L]);
        const p = r6Best(newState(), c, T.Vg[L], T.H[L], s > 0).p;
        const att = need / p;
        if (s > 0) out.push({ s, n: att, at: G.items[job.name].name + " +" + (L + 1) });
        need = att;
    }
    return { list: out, days: T.Vg[job.to] / INCOME + T.H[job.to] / 24, T };
}
function r6Threshold(left, stock) {
    const list = [].concat(...left.map((d) => d.list)).sort((a, b) => b.s - a.s);
    const supply = stock + INFLOW * left.reduce((t, d) => t + d.days, 0);
    let cum = 0;
    for (const e of list) { cum += e.n; if (cum > supply) return e.s; }
    return 0;
}
function r6Run(policy, stock0) {
    seed = SEED;
    const demands = R6PLAN.map(r6Demand);
    const sum = { gold: 0, days: 0, waited: 0, used: 0, left: 0, blocked: 0, where: {}, copies: {} };
    for (let r = 0; r < PROGRAMS; r++) {
        const st = newState();
        let stock = stock0, frac = 0, clock = 0, waited = 0;
        const pass = (days) => { clock += days; frac += INFLOW * days; while (frac >= 1) { stock++; frac--; } };
        const spend = (g, hrs) => { sum.gold += g; pass(g / INCOME + hrs / 24); };
        for (let j = 0; j < R6PLAN.length; j++) {
            const job = R6PLAN[j], T = demands[j].T, claim = new Set();
            let blocked = false;
            const decide = (c) => {
                const L = c.level;
                let want = false;
                if (policy !== "none") {
                    const s = r6Saving(st, c, T.Vg[L], T.H[L]);
                    if (s > 0 && policy === "reserve" && claim.has(L)) want = true; // a claim stays until the job is done
                    else if (s > 0) {
                        // The bot's demand list never runs empty (every open ladder rung, new ones keep coming): the rest
                        // of the plan plus the whole plan once more, so the threshold does not fall to 0 near the end.
                        want = s >= r6Threshold(demands.slice(j).concat(demands), stock);
                        // Strict R4 (player 2026-11-28): a step that wants a Primling claims it and waits when none is in
                        // stock - no delay price that could send it on without. With no inflow it cannot wait: it stays put.
                        if (want && policy === "reserve") claim.add(L);
                    }
                }
                if (want && stock < 1) {
                    if (policy === "shadow") want = false;          // goes without
                    else if (INFLOW > 0) { const dt = (1 - frac) / INFLOW; waited += dt; pass(dt); } // waits for the next one
                    else return null;                                // no stock, no inflow: the step stays put
                }
                if (want) { stock--; sum.used++; sum.where[G.items[job.name].name + " +" + (L + 1)] = (sum.where[G.items[job.name].name + " +" + (L + 1)] || 0) + 1; }
                const b = r6Best(st, c, T.Vg[L], T.H[L], want);
                spend(price("scroll" + b.sg), 0);
                return b;
            };
            const make = (level) => {
                if (blocked) return null;
                if (level === 0) { spend(job.gold, job.hrs); sum.copies[job.name] = (sum.copies[job.name] || 0) + 1; return { name: job.name, level: 0, grace: 0 }; }
                for (;;) {
                    const c = make(level - 1);
                    if (!c) return null;
                    for (;;) {
                        const b = decide(c);
                        if (!b) { blocked = true; return null; }
                        if (!upAttempt(st, c, b.sg, b.off)) break;
                        if (c.level === level) return c;
                    }
                }
            };
            make(job.to);
            if (blocked) sum.blocked++;
        }
        sum.days += clock; sum.waited += waited; sum.left += stock;
    }
    const N = PROGRAMS;
    return { gold: sum.gold / N, days: sum.days / N, waited: sum.waited / N, used: sum.used / N, left: sum.left / N, blocked: sum.blocked / N, where: sum.where, copies: sum.copies };
}
function runR6() {
    console.log("R6: plan " + R6PLAN.map((j) => G.items[j.name].name + " +" + j.to).join(", "));
    console.log("base " + fmt(RATE) + "/h, income " + fmt(INCOME) + "/day, Primling inflow " + INFLOW + "/day, " + PROGRAMS + " runs; gold = scrolls + gold part of the copies\n");
    const d = R6PLAN.map(r6Demand);
    for (const stock of [0, 20, 50]) {
        console.log("stock " + stock + ": threshold at the start " + fmt(r6Threshold(d, stock)) + " per Primling");
        for (const pol of ["none", "shadow", "reserve"]) {
            const r = r6Run(pol, stock);
            const cp = Object.entries(r.copies).map(([k, v]) => k + " " + (v / PROGRAMS).toFixed(1)).join(", ");
            const where = Object.entries(r.where).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, v]) => k + " " + (v / PROGRAMS).toFixed(1)).join(", ");
            console.log("  " + pol.padEnd(8) + "gold " + fmt(r.gold).padStart(7) + "  days " + r.days.toFixed(0).padStart(4) + (r.waited ? " (" + r.waited.toFixed(1) + " waiting)" : "") + "  Primlings " + r.used.toFixed(1) + ", left " + r.left.toFixed(1) + (r.blocked ? "  blocked jobs " + r.blocked.toFixed(2) : ""));
            console.log("           copies: " + cp);
            if (where) console.log("           Primlings on: " + where);
        }
        console.log("");
    }
}
if (args.includes("--r6")) { runR6(); process.exit(0); }

// ---- now mode (--now): the R1-R6 decision for today's next steps (bank + characters, snapshot 2026-11-28 03:02Z) ------
// Neutral grace (the bot would use the live preview). Demand list: each job's next step plus the replacements a failure
// costs (expected lower rungs), stock + base inflow over the plan's days.
// The workshop only works on its own copies - worn gear and the fighters' bags are never risked (workshop.js). So the
// jobs start from new +0 copies: fire weapons crafted from essence, Lolipop Maces from the bank; the one Blaster is the
// mage's and is not upgraded.
const NOW = [
    { name: "firestaff", from: 0, to: 8, who: "for VizMage (wears +7), crafted from essence" },
    { name: "fireblade", from: 0, to: 8, who: "for VizWar (wears 2 x +7), crafted from essence" },
    { name: "fireblade", from: 0, to: 8, who: "for VizWar, second one" },
    { name: "ololipop", from: 0, to: 8, who: "from the ~60 +0 in the bank" },
];
const NOWITEM = { fireblade: { gold: 12400 + 20000, hrs: 0.6 } }; // like the Fiery Staff: shop Blade + essence + craft
function nowDemand(job) {
    const base = Object.assign({}, TITEMS.find((i) => i.name === job.name) || {}, NOWITEM[job.name] || {}, { name: job.name, to: job.to });
    const T = tTable(base, "twice"), out = [];
    let need = 1; // copies of the next level we need
    for (let L = job.to - 1; L >= 0; L--) {
        const c = { name: job.name, level: L, grace: 0 };
        const s = r6Saving(newState(), c, T.Vg[L], T.H[L]);
        const p = r6Best(newState(), c, T.Vg[L], T.H[L], s > 0).p;
        const att = need / p;
        if (s > 0) out.push({ s, n: att, at: G.items[job.name].name + " +" + (L + 1) });
        need = L === job.from ? Math.max(0, att - 1) : att; // the copy we hold covers one at its level
    }
    return { list: out, days: (T.Vg[job.to] - T.Vg[job.from]) / INCOME + (T.H[job.to] - T.H[job.from]) / 24, T, base };
}
function runNow() {
    const demands = NOW.map(nowDemand);
    const thr = r6Threshold(demands, STOCK);
    console.log("Today: Primling stock " + STOCK + ", inflow " + INFLOW + "/day, base " + fmt(RATE) + "/h; threshold " + fmt(thr) + " per Primling (plan ~" + demands.reduce((t, d) => t + d.days, 0).toFixed(0) + " days)\n");
    NOW.forEach((job, j) => {
        const T = demands[j].T;
        for (let L = job.from; L < job.to; L++) {
            const c = { name: job.name, level: L, grace: 0 };
            const opts = [];
            for (const sg of scrollsFor(job.name, L)) for (const off of [null, "offeringp"]) {
                const r = upChance(newState(), c, sg, off);
                if (r) opts.push(["normal", "high", "rare", "legendary"][sg] + (off ? "+Primling" : "") + " " + (r.p * 100).toFixed(0) + "% " + fmt((T.Vg[L] + 2 * RATE * T.H[L] + price("scroll" + sg)) / r.p));
            }
            const a = r6Best(newState(), c, T.Vg[L], T.H[L], false), b = r6Best(newState(), c, T.Vg[L], T.H[L], true), s = r6Saving(newState(), c, T.Vg[L], T.H[L]);
            const useP = s > 0 && s >= thr, pick = useP ? b : a;
            console.log(G.items[job.name].name + " +" + L + " -> +" + (L + 1) + "  (" + job.who + ")  copy worth " + fmt(T.Vg[L] + RATE * T.H[L]) + " (" + T.H[L].toFixed(1) + " h inside)");
            console.log("   paths (chance, decision cost per success): " + opts.join(" | "));
            console.log("   saving per Primling " + fmt(s) + (useP ? " >= " : " < ") + "threshold -> " + ["normal", "high", "rare", "legendary"][pick.sg] + (useP ? " + Primling" : "") + ", " + (pick.p * 100).toFixed(0) + "%, scroll " + fmt(price("scroll" + pick.sg)) + " per try");
        }
    });
}
if (args.includes("--now")) { runNow(); process.exit(0); }
if (args.includes("--program")) { runProgram(); process.exit(0); }
console.log("Primling valued at " + fmt(PRIMLING) + "; " + TARGETS + " copies per item and strategy, " + CAMPAIGN + " in a row share the grace\n");
for (const it of ITEMS) {
    const d = G.items[it.name];
    console.log(d.name + " (" + it.name + ") +0 -> +" + it.to + (d.compound ? " [compound]" : "") + "  grades " + JSON.stringify(d.grades) + "  +0 = " + fmt(it.base) + " (" + it.why + ")");
    const res = {};
    for (const s of d.compound ? ["A", "B"] : ["A", "B", "C"]) {
        const r = (res[s] = run(it, s));
        const picks = Object.entries(r.pick).sort((a, b) => b[1] - a[1]).map(([k, v]) => k.replace("s0", "normal").replace("s1", "high").replace("s2", "rare").replace("+P", "+Primling") + " " + Math.round((v / (r.last * TARGETS)) * 100) + "%").join(", ");
        console.log("  " + s + "  " + fmt(r.mean).padStart(7) + " per copy (90%: " + fmt(r.p90).padStart(7) + ")  bases " + r.bases.toFixed(1).padStart(6) + "  Primlings " + r.prim.toFixed(1).padStart(5) + (s === "C" ? "  fodder " + r.fodder.toFixed(1).padStart(5) : "") + "  last step: " + r.last.toFixed(1) + " tries (" + picks + ")");
    }
    console.log("  replacement values (A, no grace): " + res.A.V.map((v, i) => "+" + i + " " + fmt(v)).join("  ") + "\n");
}

// What the Primling is worth to us decides how often B / C use it.
console.log("Primling value vs gold per copy (B / C, Primlings per copy in brackets):");
for (const P of [500000, 2000000, 4000000, 8000000, 15000000]) {
    PRIMLING = P;
    console.log("  Primling " + fmt(P).padStart(5) + ": " + ITEMS.map((it) => {
        const b = run(it, "B"), c = G.items[it.name].compound ? null : run(it, "C");
        return it.name + " " + fmt(b.mean) + " (" + b.prim.toFixed(1) + ")" + (c ? " / " + fmt(c.mean) + " (" + c.prim.toFixed(1) + ")" : "");
    }).join(" | "));
}
