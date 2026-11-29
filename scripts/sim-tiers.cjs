// Compare the computed upgrade strategy (copy values, scroll choice, Primling threshold - the bot's own code) with a
// fixed plan per rarity tier (scroll grade and Primlings by level only, no live numbers). Player question 2026-11-29:
// "did we build this far too complicated - would a rarity list alone have solved it?"
// Monte Carlo with the server's formulas (scrolls.js chanceWith, primlings.js chance), no grace (same for both).
// Run: node scripts/sim-tiers.cjs <G.js> [--runs 4000] [--threshold 33000000]
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf("--" + n); return i >= 0 ? Number(args[i + 1]) : d; };
new Function(fs.readFileSync(args[0], "utf8") + "\nglobalThis.G = G;")();
globalThis.item_grade = function (item) { const def = G.items[item.name]; if (!(def.upgrade || def.compound)) return 0; const g = def.grades || [9, 10, 11, 12], l = item.level || 0; return l >= g[3] ? 4 : l >= g[2] ? 3 : l >= g[1] ? 2 : l >= g[0] ? 1 : 0; };
globalThis.character = { name: "VizMerch", gold: 1e9, items: [] };
const store = {}; globalThis.get = (k) => store[k] || null; globalThis.set = (k, v) => { store[k] = v; };
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
const RUNS = opt("runs", 4000), THR = opt("threshold", 33000000), GOLDH = 2393874;

// The live-like numbers the bot works with today (2026-11-29): boss routes for fire weapons, Jr. hours for Lolipops,
// measured drop costs, feathers on the scorpion basis.
const wks = {
    dropTimes: { fireblade: 6543, firestaff: 5580, feather0: 327, intring: 8310, intearring: 2778, helmet1: 7942, essenceoffire: 17035052024 },
    dropCosts: { fireblade: 0, firestaff: 0, feather0: GOLDH, intring: 810820, intearring: 0, helmet1: 810820 },
    costAsk: {}, noRoute: {}, dropBasis: { goldH: GOLDH }, DAY: 86400000, bankSnapshot: { items: [] },
    sellerOf: (n) => (["helmet", "staff", "blade", "shoes", "gloves", "bow", "coat", "pants"].includes(n) ? "basics" : null),
    farmable: function (n) { return !!this.dropTimes[n] && this.dropTimes[n] <= 1000 * 3600; },
    goalBudget: () => ({ hours: 24, fighters: 0 }), fighters: () => [], wishList: () => [], unlockedCopies: () => [],
    savingsDayCapacity: () => 5000000,
};
require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(wks, { config, util: { log() {} }, comms: {} });
require(path.join(root, "bot", "roles", "workshop", "primlings.js"))(wks, { config, util: { log() {}, findItemIndex: () => -1 }, comms: {} });

// Fixed plan per tier: the scroll grade from a level on, Primlings from the tier frame's level (config.gearPlan.rarity).
const FIXED = {
    common: { upgrade: [], compound: [] },
    farm: { upgrade: [[5, 1], [7, 2]], compound: [[2, 1]] },
    rare: { upgrade: [[0, 1], [4, 2]], compound: [[1, 1], [2, 2]] },
};
function fixedScroll(name, level, compound) {
    const t = wks.rarityOf(name) || "common";
    const g = wks.gradeAt(name, level);
    let want = g;
    ((FIXED[t] || FIXED.common)[compound ? "compound" : "upgrade"]).forEach(([from, sg]) => { if (level >= from) want = Math.max(want, sg); });
    return Math.min(want, wks.scrollCap(name, level));
}

// One step's choice: { sg, prim }.
function choose(strategy, name, level, compound) {
    const allowed = wks.primlingAllowed(name, level, compound);
    if (strategy === "computed") {
        const s = wks.bestScroll(name, level, compound, null);
        const prim = allowed && wks.primlingSaving(name, level, compound) >= THR;
        const p = prim ? wks.primlingBestPath(name, level, compound, true) : null;
        return { sg: p ? p.grade : s.grade, prim: prim };
    }
    if (strategy === "fixed") return { sg: fixedScroll(name, level, compound), prim: allowed };
    // "sparse": Primlings only for the top steps (selten +6 -> +7 and +7 -> +8, farmbar the last upgrade step +7 -> +8,
    // compounds the last step), still inside the tier frame.
    const t = wks.rarityOf(name) || "common";
    const top = compound ? (t === "rare" ? 2 : 3) : (t === "rare" ? 6 : 7);
    return { sg: fixedScroll(name, level, compound), prim: allowed && level >= top };
}
function chance(name, level, compound, c) { return wks.primlingChance(name, level, compound, c.sg, c.prim); }

// Build one +to copy. Upgrade: a failure loses the copy, start again from +0. Compound: three copies, all lost on a failure.
function build(strategy, name, to, compound, acc) {
    if (!compound) {
        for (;;) {
            acc.copies++;
            let level = 0, ok = true;
            while (level < to) {
                const c = choose(strategy, name, level, false);
                acc.gold += wks.scrollPrice("scroll", c.sg); if (c.prim) acc.prims++;
                if (Math.random() < chance(name, level, false, c)) level++; else { ok = false; break; }
            }
            if (ok) return;
        }
    }
    const one = (L) => {
        if (L === 0) { acc.copies++; return; }
        for (;;) {
            one(L - 1); one(L - 1); one(L - 1);
            const c = choose(strategy, name, L - 1, true);
            acc.gold += wks.scrollPrice("cscroll", c.sg); if (c.prim) acc.prims++;
            if (Math.random() < chance(name, L - 1, true, c)) return;
        }
    };
    one(to);
}

const ITEMS = [
    ["fireblade", 8], ["firestaff", 8], ["ololipop", 8], ["helmet", 8], ["helmet1", 8], ["wingedboots", 7],
    ["intring", 4], ["intearring", 4], ["cave_loaded_die", 3],
];
const rows = [];
for (const [name, to] of ITEMS) {
    const compound = !!G.items[name].compound;
    const v0 = wks.copyValue(name, 0), h0 = wks.copyHours(name, 0);
    const res = {};
    for (const strategy of ["computed", "fixed", "sparse"]) {
        const acc = { copies: 0, gold: 0, prims: 0 };
        for (let r = 0; r < RUNS; r++) build(strategy, name, to, compound, acc);
        res[strategy] = { copies: acc.copies / RUNS, gold: acc.gold / RUNS, prims: acc.prims / RUNS };
    }
    const total = (x) => x.gold + x.copies * v0 + x.copies * h0 * GOLDH + x.prims * THR; // gold + copy gold + copy hours + Primlings
    rows.push({ name, to, tier: wks.rarityOf(name) || "-", v0, h0, c: res.computed, f: res.fixed, s: res.sparse, tc: total(res.computed), tf: total(res.fixed), ts: total(res.sparse) });
}
const M = (x) => (x / 1e6).toFixed(1) + "M";
console.log("item +to | tier | copy +0 (gold / h) || C computed | F fixed, Primlings on every allowed step | S fixed, Primlings only on the top steps  (copies, scroll gold, Primlings, total)");
rows.forEach((r) => console.log([r.name + " +" + r.to, r.tier, M(r.v0) + " / " + r.h0.toFixed(1) + " h",
    "C " + r.c.copies.toFixed(1) + " cp, " + M(r.c.gold) + ", " + r.c.prims.toFixed(2) + " P, " + M(r.tc),
    "F " + r.f.copies.toFixed(1) + " cp, " + M(r.f.gold) + ", " + r.f.prims.toFixed(2) + " P, " + M(r.tf),
    "S " + r.s.copies.toFixed(1) + " cp, " + M(r.s.gold) + ", " + r.s.prims.toFixed(2) + " P, " + M(r.ts) + " (" + (r.ts / r.tc * 100 - 100 >= 0 ? "+" : "") + (r.ts / r.tc * 100 - 100).toFixed(0) + " %)"].join(" | ")));

// ---- tuning (--tune): the best fixed plan per tier, by exact expected values (no Monte Carlo) ------------------------
// A copy at level L+1 costs (A_L + step) / p for an upgrade (a failure loses the copy) and (3 A_L + step) / p for a
// compound; A_0 = one copy. Each cost is a vector { copies, gold, prims }. The objective is the same "total" as above
// (scroll gold + copy gold + copy hours x gold/h + Primlings x threshold), averaged over the tier's items relative to
// the computed strategy.
if (args.includes("--tune")) {
    const expect = (name, to, compound, pick) => {
        let A = { copies: 1, gold: 0, prims: 0 };
        for (let L = 0; L < to; L++) {
            const c = pick(L);
            const p = wks.primlingChance(name, L, compound, c.sg, c.prim);
            const k = compound ? 3 : 1;
            const step = { gold: wks.scrollPrice(compound ? "cscroll" : "scroll", c.sg), prims: c.prim ? 1 : 0 };
            A = { copies: k * A.copies / p, gold: (k * A.gold + step.gold) / p, prims: (k * A.prims + step.prims) / p };
        }
        return A;
    };
    const totalOf = (name, A) => A.gold + A.copies * (wks.copyValue(name, 0) + wks.copyHours(name, 0) * GOLDH) + A.prims * THR;
    const TIERS = {
        rare: [["fireblade", 8], ["firestaff", 8], ["ololipop", 8], ["cave_loaded_die", 3]],
        farm: [["wingedboots", 7], ["intring", 4], ["intearring", 4]],
        common: [["helmet", 8], ["helmet1", 8]],
    };
    const NEVER = 99;
    const plan = { };
    for (const tier of Object.keys(TIERS)) {
        for (const kind of ["upgrade", "compound"]) {
            const items = TIERS[tier].filter(([n]) => !!G.items[n].compound === (kind === "compound"));
            if (!items.length) continue;
            const maxL = Math.max.apply(null, items.map(([, to]) => to));
            const comp = kind === "compound";
            const computed = items.map(([n, to]) => totalOf(n, expect(n, to, comp, (L) => choose("computed", n, L, comp))));
            let best = null;
            const levels = []; for (let l = 0; l < maxL; l++) levels.push(l); levels.push(NEVER);
            for (const H of levels) for (const R of levels) for (const P of levels) {
                if (R !== NEVER && H !== NEVER && R < H) continue;
                const score = items.reduce((s, [n, to], i) => {
                    const pick = (L) => {
                        const g = wks.gradeAt(n, L);
                        let sg = g; if (L >= H) sg = Math.max(sg, 1); if (L >= R) sg = Math.max(sg, 2);
                        sg = Math.min(sg, wks.scrollCap(n, L));
                        return { sg: sg, prim: L >= P && wks.primlingAllowed(n, L, comp) };
                    };
                    return s + totalOf(n, expect(n, to, comp, pick)) / computed[i];
                }, 0) / items.length;
                if (!best || score < best.score) best = { H, R, P, score };
            }
            plan[tier + " " + kind] = best;
            const f = (x) => (x === NEVER ? "nie" : "+" + x);
            console.log(tier + " " + kind + ": High ab " + f(best.H) + ", Rare ab " + f(best.R) + ", Primling ab " + f(best.P) + " -> " + (best.score * 100 - 100 >= 0 ? "+" : "") + (best.score * 100 - 100).toFixed(1) + " % vs computed");
            items.forEach(([n, to], i) => {
                const pick = (L) => { const g = wks.gradeAt(n, L); let sg = g; if (L >= best.H) sg = Math.max(sg, 1); if (L >= best.R) sg = Math.max(sg, 2); sg = Math.min(sg, wks.scrollCap(n, L)); return { sg: sg, prim: L >= best.P && wks.primlingAllowed(n, L, comp) }; };
                const a = expect(n, to, comp, pick), c = expect(n, to, comp, (L) => choose("computed", n, L, comp));
                console.log("   " + n + " +" + to + ": fixed " + a.copies.toFixed(1) + " cp, " + M(a.gold) + ", " + a.prims.toFixed(2) + " P | computed " + c.copies.toFixed(1) + " cp, " + M(c.gold) + ", " + c.prims.toFixed(2) + " P | " + ((totalOf(n, a) / computed[i] - 1) * 100).toFixed(1) + " %");
            });
        }
    }
}
