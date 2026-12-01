// Fixed plan per rarity tier, expressed RELATIVE to each item's normal scroll (player question 2026-11-29: "Rare ab +5"
// meant different things per item, since the game's grades differ). Tuned per tier over every item of the tier
// (config.gearPlan.rarity, target level from the gear plan) against the computed strategy (the bot's own code with the
// live drop times and costs). Items far from their tier's plan get a row of their own.
// Exact expected values: a copy at L+1 costs (k A_L + step) / p (k = 1 upgrade, 3 compound), A_0 = one copy.
// Run: node scripts/sim-tiers-relative.cjs <G.js> <live-drops.json> [--threshold 33000000] [--own 5]
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf("--" + n); return i >= 0 ? Number(args[i + 1]) : d; };
new Function(fs.readFileSync(args[0], "utf8") + "\nglobalThis.G = G;")();
const live = JSON.parse(fs.readFileSync(args[1], "utf8"));
globalThis.item_grade = function (item) { const def = G.items[item.name]; if (!(def.upgrade || def.compound)) return 0; const g = def.grades || [9, 10, 11, 12], l = item.level || 0; return l >= g[3] ? 4 : l >= g[2] ? 3 : l >= g[1] ? 2 : l >= g[0] ? 1 : 0; };
globalThis.character = { name: "VizMerch", gold: 1e9, items: [] };
const store = {}; globalThis.get = (k) => store[k] || null; globalThis.set = (k, v) => { store[k] = v; };
const CONFIG = require(path.join(root, "bot", "config.js"));
const config = JSON.parse(JSON.stringify(CONFIG));
const THR = opt("threshold", 33000000), GOLDH = live.goldH, OWN = opt("own", 5);

const shop = new Set(); Object.values(G.npcs).forEach((n) => (n.items || []).forEach((i) => i && shop.add(i)));
const wks = {
    dropTimes: live.times, dropCosts: live.costs, costAsk: {}, noRoute: {}, dropBasis: { goldH: GOLDH }, DAY: 86400000, bankSnapshot: { items: [] },
    sellerOf: (n) => (shop.has(n) ? "npc" : null), farmable: function (n) { return !!this.dropTimes[n] && this.dropTimes[n] <= 1000 * 3600; },
    goalBudget: () => ({ hours: 24, fighters: 0 }), fighters: () => [], wishList: () => [], unlockedCopies: () => [], savingsDayCapacity: () => 5000000,
};
require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(wks, { config, util: { log() {} }, comms: {} });
require(path.join(root, "bot", "roles", "workshop", "primlings.js"))(wks, { config, util: { log() {}, findItemIndex: () => -1 }, comms: {} });

// Every gear-plan item with its highest level (ladders, wishes, weapons, class modes; "{stat}" expanded).
const top = {};
const add = (n, l) => { if (!n) return; if (n.indexOf("{stat}") !== -1) { ["str", "int", "dex"].forEach((s) => add(n.replace("{stat}", s), l)); return; } if (G.items[n] && typeof l === "number") top[n] = Math.max(top[n] || 0, l); };
const gp = config.gearPlan;
Object.values(gp.ladders.slots).forEach((arr) => arr.forEach((e) => (e.ladder || []).forEach((r) => add(r[0], r[1]))));
require(path.join(root, "bot", "gear", "swap-sets.js")).allEntries(gp).forEach((w) => add(w.item, w.to)); // swap sets (v1.240.75)
Object.values(gp.weapons).forEach((arr) => arr.forEach((n) => add(n, gp.weaponCaps[n] || gp.weaponCaps.default)));
Object.values(gp.classes).forEach((v) => Object.values(v.modes || {}).forEach((m) => ["mainhand", "offhand"].forEach((s) => (m[s] || []).forEach((e) => add(e[0], e[1])))));

const normal = (n, L, comp) => (comp ? wks.tableGrade(n, L, true) : wks.gradeAt(n, L));
function expect(n, to, comp, pick) {
    let A = { copies: 1, gold: 0, prims: 0 };
    for (let L = 0; L < to; L++) {
        const c = pick(L), p = wks.primlingChance(n, L, comp, c.sg, c.prim);
        if (!(p > 0)) return null;
        const k = comp ? 3 : 1;
        A = { copies: k * A.copies / p, gold: (k * A.gold + wks.scrollPrice(comp ? "cscroll" : "scroll", c.sg)) / p, prims: (k * A.prims + (c.prim ? 1 : 0)) / p };
    }
    return A;
}
const total = (n, A) => A.gold + A.copies * (wks.copyValue(n, 0) + wks.copyHours(n, 0) * GOLDH) + A.prims * THR;
function computedPick(n, comp) {
    return (L) => {
        const s = wks.bestScroll(n, L, comp, null);
        const prim = wks.primlingAllowed(n, L, comp) && wks.primlingSaving(n, L, comp) >= THR;
        const pp = prim ? wks.primlingBestPath(n, L, comp, true) : null;
        return { sg: pp ? pp.grade : s.grade, prim: prim };
    };
}
function planPick(n, comp, plan) {
    return (L) => {
        let sg = normal(n, L, comp) + (L >= plan.A ? 1 : 0) + (L >= plan.B ? 1 : 0);
        sg = Math.max(normal(n, L, comp), Math.min(sg, wks.scrollCap(n, L)));
        return { sg: sg, prim: L >= plan.P && wks.primlingAllowed(n, L, comp) };
    };
}
const NEVER = 99;
const f = (x) => (x === NEVER ? "nie" : "+" + x);
const M = (x) => (x / 1e6).toFixed(1) + "M";
const showPlan = (p) => "1 über normal ab " + f(p.A) + ", 2 über ab " + f(p.B) + ", Primling ab " + f(p.P);

function tune(items, comp) {
    const maxL = Math.max.apply(null, items.map((x) => x.to));
    const levels = []; for (let l = 0; l < maxL; l++) levels.push(l); levels.push(NEVER);
    let best = null;
    for (const A of levels) for (const B of levels) for (const P of levels) {
        if (B !== NEVER && (A === NEVER || B < A)) continue;
        let s = 0, ok = true;
        for (const x of items) { const e = expect(x.n, x.to, comp, planPick(x.n, comp, { A, B, P })); if (!e) { ok = false; break; } s += total(x.n, e) / x.ct; }
        if (!ok) continue;
        s /= items.length;
        if (!best || s < best.score) best = { A, B, P, score: s };
    }
    return best;
}

const tiers = config.gearPlan.rarity.items;
for (const tier of ["common", "farm", "rare"]) {
    for (const comp of [false, true]) {
        const items = (tiers[tier] || []).filter((n) => top[n] > 0 && G.items[n] && (comp ? G.items[n].compound : G.items[n].upgrade))
            .map((n) => ({ n, to: top[n] })).map((x) => { const e = expect(x.n, x.to, comp, computedPick(x.n, comp)); return e ? Object.assign(x, { ce: e, ct: total(x.n, e) }) : null; }).filter((x) => x && x.ct > 0);
        if (!items.length) continue;
        const best = tune(items, comp);
        console.log("\n== " + tier + " " + (comp ? "compound" : "upgrade") + " (" + items.length + " items): " + showPlan(best) + "  -> " + (best.score * 100 - 100).toFixed(1) + " % vs computed");
        items.forEach((x) => {
            const e = expect(x.n, x.to, comp, planPick(x.n, comp, best));
            const d = total(x.n, e) / x.ct * 100 - 100;
            let line = "   " + (G.items[x.n].name + " (" + x.n + ") +" + x.to).padEnd(42) + " plan " + e.copies.toFixed(1) + " cp, " + M(e.gold) + ", " + e.prims.toFixed(1) + " P | computed " + x.ce.copies.toFixed(1) + " cp, " + M(x.ce.gold) + ", " + x.ce.prims.toFixed(1) + " P | " + (d >= 0 ? "+" : "") + d.toFixed(1) + " %";
            if (d > OWN) { const own = tune([x], comp); line += "   -> own row: " + showPlan(own) + " (" + (own.score * 100 - 100).toFixed(1) + " %)"; }
            console.log(line);
        });
    }
}

// ---- groups (--groups out.md): one plan per group of like items, tuned the same way, written as a draft for review ----
if (args.includes("--groups")) {
    const out = args[args.indexOf("--groups") + 1];
    const GROUPS = [
        ["Shop-Waffen", "common", ["blade", "bow", "mace", "staff"]],
        ["Shop-Rüstung", "common", ["helmet", "coat", "pants", "gloves", "shoes", "wshield"]],
        ["Rugged", "common", ["helmet1", "coat1", "pants1", "gloves1", "shoes1"]],
        ["Wanderer's", "common", ["wcap", "wattire", "wbreeches", "wgloves", "wshoes"]],
        ["Ranger/Rogue-Crafts", "common", ["quiver", "stinger", "pouchbow"]],
        ["Stat-Ringe", "farm", ["strring", "intring", "dexring"]],
        ["Stat-Amulette", "farm", ["stramulet", "intamulet", "dexamulet"]],
        ["Stat-Gürtel", "farm", ["strbelt", "intbelt", "dexbelt"]],
        ["Stat-Earrings", "farm", ["strearring", "intearring", "dexearring"]],
        ["Buch", "farm", ["wbook0"]],
        ["Seals", "farm", ["emberseal", "glacierseal"]],
        ["Feder-Crafts", "farm", ["wingedboots", "fierygloves"]],
        ["Dead-Waffen", "farm", ["swordofthedead", "staffofthedead", "maceofthedead", "daggerofthedead"]],
        ["Token-Waffen", "farm", ["mmhat", "concordmace", "hbow"]],
        ["Feuerwaffen", "rare", ["fireblade", "firestaff", "firebow"]],
        ["Lolipops", "rare", ["ololipop", "glolipop"]],
        ["Boss-/Crypt-Rüstung", "rare", ["mcape", "vattire", "cyber"]],
        ["Ether-Crafts", "rare", ["moonshardearring", "scribeorb", "windbelt", "thundergrips"]],
        ["Cave", "rare", ["cave_loaded_die", "cave_counterweight"]],
        ["Shield M (Fun Tokens)", "rare", ["mshield"]],
        ["Rabbit's Foot (Fun Tokens)", "rare", ["rabbitsfoot"]],
        ["Orbs", "rare", ["orbofint", "orbofstr", "orbofdex"]],
        ["Seltene Funde", "rare", ["t2quiver", "crossbow", "alloyquiver", "sparkstaff", "lmace", "suckerpunch", "vdagger", "vhammer"]],
    ];
    const tierName = { common: "gewöhnlich", farm: "farmbar", rare: "selten" };
    const fmt = (x) => (x === NEVER ? "–" : "+" + x);
    let md = "# Upgrade-Plan nach Gruppen - Entwurf (2026-11-29)\n\nStatus: **Entwurf zur Durchsicht**, noch nicht im Code. Startwerte aus dem Simulator (`scripts/sim-tiers-relative.cjs`, exakte Erwartungswerte, Server-Formeln), abgestimmt pro Gruppe gegen die berechnete Strategie mit den Live-Werten vom 2026-11-29.\n\n" +
        "Jede Zeile sagt für ihre Gegenstände, **relativ zur normalen Scroll** der jeweiligen Stufe (die das Spiel über die Grade-Stufen festlegt):\n\n" +
        "- **+1 ab**: ab dieser Stufe eine Scroll über der normalen (z. B. High statt der einfachen)\n- **+2 ab**: ab dieser Stufe zwei über der normalen\n- **Primling ab**: ab dieser Stufe ein Primling (nur wenn einer da ist, sonst ohne)\n\n" +
        "Die Raritätsstufe bleibt der Rahmen (höchste Scroll, frühester Primling). Gegenstände ohne Zeile nehmen den Standard ihrer Stufe. **Abweichung** = wie viel teurer der Gruppenplan für diesen Gegenstand ist als die berechnete Strategie (nach deren eigener Rechnung, also nur so gut wie ihre Eingabewerte). Kopienwert +0 = was der Bot heute für eine Kopie ansetzt (Gold / Farmstunden).\n\n";
    md += "## Die Gruppen\n\n| Gruppe | Stufe | +1 ab | +2 ab | Primling ab | Abweichung (Schnitt) |\n|---|---|---|---|---|---|\n";
    const details = [];
    for (const [gname, tier, names] of GROUPS) {
        const comp = names.some((n) => G.items[n] && G.items[n].compound);
        const items = names.filter((n) => top[n] > 0 && G.items[n] && (comp ? G.items[n].compound : G.items[n].upgrade)).map((n) => ({ n, to: top[n] }))
            .map((x) => { const e = expect(x.n, x.to, comp, computedPick(x.n, comp)); return e ? Object.assign(x, { ce: e, ct: total(x.n, e) }) : null; }).filter((x) => x && x.ct > 0);
        if (!items.length) { md += "| " + gname + " | " + tierName[tier] + " | – | – | – | nur +0, kein Upgrade |\n"; continue; }
        const best = tune(items, comp);
        // What the plan really does after the tier frame (caps, Primling levels): the first level with a scroll one / two
        // above the normal, and with a Primling, over the group's items.
        const eff = { A: NEVER, B: NEVER, P: NEVER };
        items.forEach((x) => { const pk = planPick(x.n, comp, best); for (let L = 0; L < x.to; L++) { const c = pk(L), n0 = normal(x.n, L, comp);
            if (c.sg >= n0 + 1) eff.A = Math.min(eff.A, L); if (c.sg >= n0 + 2) eff.B = Math.min(eff.B, L); if (c.prim) eff.P = Math.min(eff.P, L); } });
        Object.assign(best, eff);
        md += "| " + gname + " | " + tierName[tier] + " | " + fmt(best.A) + " | " + fmt(best.B) + " | " + fmt(best.P) + " | " + (best.score * 100 - 100 >= 0 ? "+" : "") + (best.score * 100 - 100).toFixed(1) + " % |\n";
        details.push("### " + gname + " (" + tierName[tier] + ", " + (comp ? "Compound" : "Upgrade") + ")\n\n| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |\n|---|---|---|---|---|---|---|\n" +
            items.map((x) => {
                const e = expect(x.n, x.to, comp, planPick(x.n, comp, best)), d = total(x.n, e) / x.ct * 100 - 100;
                const v0 = wks.copyValue(x.n, 0), h0 = wks.copyHours(x.n, 0);
                const notes = [];
                if (x.ce.prims > 20) notes.push("berechnet: sehr viele Primlings");
                if (h0 > 0 && h0 < 0.1) notes.push("Ersatzzeit fraglich kurz");
                if (wks.dropTimes[x.n] > 1000 * 3600) notes.push("Drop-Zeit \"nie\"");
                if (d > 10) { const own = tune([x], comp); notes.push("eigene Zeile wäre: +1 ab " + fmt(own.A) + ", +2 ab " + fmt(own.B) + ", Primling ab " + fmt(own.P)); }
                return "| " + G.items[x.n].name + " (`" + x.n + "`) | +" + x.to + " | " + M(v0) + " / " + h0.toFixed(1) + " h | " + e.copies.toFixed(1) + " / " + M(e.gold) + " / " + e.prims.toFixed(1) + " | " + x.ce.copies.toFixed(1) + " / " + M(x.ce.gold) + " / " + x.ce.prims.toFixed(1) + " | " + (d >= 0 ? "+" : "") + d.toFixed(1) + " % | " + notes.join("; ") + " |";
            }).join("\n") + "\n");
    }
    md += "\n## Einzelheiten\n\n" + details.join("\n");
    fs.writeFileSync(out, md);
    console.log("written " + out);
}
