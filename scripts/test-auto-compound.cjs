// Tests for v1.238.17 (player decision 2026-11-26): auto compounding of jewelry up to +5 (compound.autoUpToByType),
// Vitality earrings held for the buyer only up to holdMax, three kept at +2, copies a fighter wishes at exactly that
// level held back. roles/workshop/material-goals.js: heldForBuyers, autoCompound.
// Run: node scripts/test-auto-compound.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const g = globalThis;
new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
g.character = { name: "VizMerch", ctype: "merchant", items: [] };
g.parent = {};
const CONFIG = require(path.join(root, "bot", "config.js"));
let demand = {};
g.get = k => (k === "bot_sell_demand" ? demand : null);
g.set = () => {};

function make(bank, wishes) {
    const steps = [];
    const wks = {
        MG: { materials: {} }, blockedUntil: {},
        bankSnapshot: { items: bank },
        allFighters: () => Object.keys(wishes || {}),
        wishList: f => (wishes || {})[f] || [],
        compoundStep: async (k, name, level) => { steps.push(name + "+" + level); },
    };
    require(path.join(root, "bot", "roles", "workshop", "material-goals.js"))(wks, {
        config: CONFIG, util: { status: () => {}, log: () => {}, errReason: e => String(e) }, comms: { send: () => {} },
    });
    return { wks, steps };
}
const copies = (name, level, n) => Array.from({ length: n }, () => ({ name, level, q: 1 }));

(async function () {
    // VIT +0: 24 in the bank, a buyer seen just now - 6 held, the rest compounds
    demand = { "vitearring:0": Date.now() };
    let w = make(copies("vitearring", 0, 24));
    check(w.wks.heldForBuyers("vitearring", 0) === 6, "VIT +0 with a buyer: 6 held");
    await w.wks.autoCompound();
    check(w.steps.join() === "vitearring+0", "VIT +0: the other 18 are compounded");
    w = make(copies("vitearring", 0, 7));
    await w.wks.autoCompound();
    check(w.steps.length === 0, "7 VIT +0: 6 held, 1 left - no compound");
    // VIT +2: three kept, the rest goes on (before: nothing went past +2)
    w = make(copies("vitearring", 2, 5));
    check(w.wks.heldForBuyers("vitearring", 2) === 3, "VIT +2: 3 kept for the Clover Studs");
    await w.wks.autoCompound();
    check(w.steps.length === 0, "5 VIT +2: 3 kept, 2 left - no compound");
    w = make(copies("vitearring", 2, 6));
    await w.wks.autoCompound();
    check(w.steps.join() === "vitearring+2", "6 VIT +2: three go on towards +3");
    // jewelry up to +5, other compounds up to +3
    w = make(copies("intearring", 4, 3));
    await w.wks.autoCompound();
    check(w.steps.join() === "intearring+4", "3 INT earrings +4: compounded towards +5");
    w = make(copies("intearring", 5, 3));
    await w.wks.autoCompound();
    check(w.steps.length === 0, "INT earrings +5: the top, not compounded");
    w = make(copies("wbook0", 3, 3));
    await w.wks.autoCompound();
    check(w.steps.length === 0, "books stay at autoUpTo +3");
    // a wish at exactly that level holds its copies
    w = make(copies("intearring", 4, 3), { VizPri: [{ name: "intearring", level: 4 }] });
    await w.wks.autoCompound();
    check(w.steps.length === 0, "3 INT earrings +4 and the priest wishes a +4: one held, no compound");
    w = make(copies("intearring", 4, 4), { VizPri: [{ name: "intearring", level: 4 }] });
    await w.wks.autoCompound();
    check(w.steps.join() === "intearring+4", "4 INT earrings +4 and one wished: the other three go on");

    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
