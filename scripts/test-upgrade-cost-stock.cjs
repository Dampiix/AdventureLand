// Test for v1.240.115 (player report 2026-12-05): roles/workshop/scrolls.js upgradeCost counts the copies we hold below
// the wished level as the bases of its restarts. With 90+ Ornament Staffs in the bank it still counted ~10 bases to craft,
// whose Xmas Ornament is on the hold list - "unknown", so the wish sorted behind every job we could do now and never came.
// Run: node scripts/test-upgrade-cost-stock.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
globalThis.item_grade = function (item) {
    const def = G.items[item.name];
    if (!(def.upgrade || def.compound)) return 0;
    const g = def.grades || [9, 10, 11, 12], l = item.level || 0;
    return l >= g[3] ? 4 : l >= g[2] ? 3 : l >= g[1] ? 2 : l >= g[0] ? 1 : 0;
};
globalThis.character = { name: "VizMerch" };
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));

function workshop(stock) {
    const wks = {
        dropTimes: {}, dropCosts: {}, costAsk: {}, dropBasis: null, shortages: {},
        sellerOf: function (n) { return ["pants", "helmet", "staff"].includes(n) ? "basics" : null; },
        farmable: function () { return false; },
        goalBudget: function () { return { hours: 0, fighters: 0 }; },
        unlockedCopies: function (n) { return (stock[n] || []).slice(); },
        farmCount: function () { return 0; },
        // the live hold list (2026-12-05): Xmas Ornaments are held, so no Ornament Staff is crafted
        heldIngredient: function (n) { return n === "ornamentstaff" ? "ornament" : null; },
    };
    require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(wks, { config: config, util: { log: function () {} }, comms: {} });
    return wks;
}
const many = function (n, level) { return Array.from({ length: n }, function () { return level || 0; }); };
// The Ornament Staff is a craft (Staff + Xmas Ornament + 20 Pack of Confetti, 120k): its bases count as crafts.
const bases = function (c) { return c.copies + c.crafts; };

// 1. no copy held: every base has to come from somewhere (as before)
let w = workshop({});
const none = w.upgradeCost("ornamentstaff", 8);
check(bases(none) > 1, "Ornament Staff +8 with no copy: " + bases(none).toFixed(1) + " bases to craft");

// 2. 90 copies at +0: one is the start, 89 cover restarts - only the rest is crafted (a +8 takes ~175-220 bases)
w = workshop({ ornamentstaff: many(90) });
const stocked = w.upgradeCost("ornamentstaff", 8);
check(Math.abs(bases(stocked) - (bases(none) - 90)) < 1e-9, "Ornament Staff +8 with 90 copies: " + bases(stocked).toFixed(1) + " bases still to get");
check(Math.abs(stocked.gold - (none.gold - 90 * G.craft.ornamentstaff.cost)) < 1,
    "90 crafts fewer in the gold (" + Math.round(stocked.gold / 1000) + "k, was " + Math.round(none.gold / 1000) + "k)");
// 2b. enough copies for the whole way: nothing to get, the gold is the scrolls only
w = workshop({ ornamentstaff: many(400) });
const full = w.upgradeCost("ornamentstaff", 8);
check(bases(full) === 0 && Math.abs(full.gold - (none.gold - bases(none) * G.craft.ornamentstaff.cost)) < 1,
    "400 copies: 0 bases to get, scrolls only (" + Math.round(full.gold / 1000) + "k)");

// 3. one copy held: it is the start, the restarts still need bases (as before)
w = workshop({ ornamentstaff: [0] });
const one = w.upgradeCost("ornamentstaff", 8);
check(Math.abs(bases(one) - (bases(none) - 1)) < 1e-9, "one copy held: one base fewer (" + bases(one).toFixed(1) + ")");

// 4. a few copies: only the part they don't cover
w = workshop({ ornamentstaff: many(3) });
const three = w.upgradeCost("ornamentstaff", 8);
check(Math.abs(bases(three) - Math.max(0, bases(none) - 3)) < 1e-9, "three copies held: " + bases(three).toFixed(1) + " still to get");

// 5. the wish value: nothing to craft -> nothing unknown, a value (the wish sorts with the jobs we can do now)
w = workshop({ ornamentstaff: many(400) });
const v = w.wishValue("VizPri", { name: "ornamentstaff", level: 8, gain: 1.32 }, 1000000);
check(v && v.unknown.length === 0 && v.farmH === 0 && v.value > 0, "wish value with 400 copies: nothing unknown, value " + (v && v.value) + " %/h");
w = workshop({});
const v0 = w.wishValue("VizPri", { name: "ornamentstaff", level: 8, gain: 1.32 }, 1000000);
check(v0 && v0.unknown.indexOf("ornament") !== -1 && v0.value === null, "wish value with no copy: unknown - the Xmas Ornament is held (as before, " + JSON.stringify(v0 && v0.unknown) + ")");

// 6. shop items: held spare copies are not bought again
w = workshop({});
const pantsNone = w.upgradeCost("pants", 9);
w = workshop({ pants: many(5) });
const pantsFive = w.upgradeCost("pants", 9);
check(pantsFive.copies === 0 && pantsFive.gold < pantsNone.gold, "Pants +9: five held copies lower the gold (" + Math.round(pantsNone.gold / 1000) + "k -> " + Math.round(pantsFive.gold / 1000) + "k)");

console.log(failed ? failed + " FAILED" : "all ok");
process.exit(failed ? 1 : 0);
