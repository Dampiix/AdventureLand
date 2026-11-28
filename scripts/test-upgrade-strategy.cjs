// Tests for the upgrade strategy (docs/architecture/upgrade-strategy.md), built step by step on the upgrade-strategy
// branch. Step 1 (R2): copy values from replacement time - roles/workshop/scrolls.js copyValue / copyHours / baseWay
// with a fake workshop state (drop hours, drop costs, the leader's gold basis) and the real game data and config.
// Run: node scripts/test-upgrade-strategy.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1);

new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
// The game's calculate_item_grade (common_functions.js) as item_grade.
globalThis.item_grade = function (item) {
    const def = G.items[item.name];
    if (!(def.upgrade || def.compound)) return 0;
    const g = def.grades || [9, 10, 11, 12], l = item.level || 0;
    return l >= g[3] ? 4 : l >= g[2] ? 3 : l >= g[1] ? 2 : l >= g[0] ? 1 : 0;
};
globalThis.character = { name: "VizMerch" };
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));

function workshop(state) {
    const wks = Object.assign({
        dropTimes: {}, dropCosts: {}, costAsk: {}, dropBasis: null,
        sellerOf: function (n) { return ["helmet", "staff", "blade"].includes(n) ? "basics" : null; },
        farmable: function (n) { return !!this.dropTimes[n]; },
        goalBudget: function () { return { hours: 0, fighters: 0 }; },
    }, state || {});
    require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(wks, { config: config, util: {}, comms: {} });
    return wks;
}

// 1. shop items: the NPC price, no hours
let w = workshop();
check(w.copyValue("helmet", 0) === G.items.helmet.g && w.copyHours("helmet", 0) === 0, "Helmet +0: NPC price, 0 h");
check(w.copyHours("helmet", 8) === 0, "Helmet +8: still 0 h (shop copies cost no time)");

// 2. Fiery Staff crafted from Essence of Fire (0.6 h per essence at 2M/h given up): staff + craft + the essence's lost farming
w = workshop({ dropTimes: { essenceoffire: 2160 }, dropCosts: { essenceoffire: 2000000 }, dropBasis: { goldH: 3000000 } });
const way = w.baseWay("firestaff");
check(way && way.how === "craft" && near(way.hours, 0.6, 1e-9) && near(way.gold, 20000 + G.items.staff.g + 0.6 * 2000000), "Fiery Staff +0: crafted - " + JSON.stringify(way));
check(near(w.copyValue("firestaff", 0), way.gold), "Fiery Staff +0 value = its craft way (above the resale floor " + G.items.firestaff.g * 3 + ")");
check(w.copyHours("firestaff", 7) > w.copyHours("firestaff", 0) * 2, "Fiery Staff +7 carries the hours of the copies its steps burn (" + w.copyHours("firestaff", 7).toFixed(1) + " h)");

// 3. no drop hours known: the resale floor, the essence is asked for
w = workshop();
check(w.copyValue("firestaff", 0) === G.items.firestaff.g * 3 && w.copyHours("firestaff", 0) === 0, "Fiery Staff without drop hours: game value x3, 0 h");
check(w.costAsk.essenceoffire === true, "the missing drop hours (Essence of Fire) are asked from the leader");

// 4. a timer-boss drop from config.workshop.replaceHours (Jr.: 7.2 h)
w = workshop({ dropBasis: { goldH: 3000000 } });
check(w.copyHours("ololipop", 0) === 7.2 && w.copyValue("ololipop", 0) === G.items.ololipop.g * 3, "Lolipop Mace +0: 7.2 h (config), gold = resale floor");
check(w.copyHours("ololipop", 8) > 7.2 * 5, "Lolipop Mace +8 carries many Jr. hours (" + w.copyHours("ololipop", 8).toFixed(0) + " h)");

// 5. a recipe with an ingredient that has no way back (Blaster: Essence of Greed): no craft way, the resale floor
w = workshop();
check(w.baseWay("gstaff") === null && w.copyValue("gstaff", 0) === G.items.gstaff.g * 3, "Blaster: no way back for Essence of Greed - resale floor, no craft way");

// 6. the price of an hour: the leader's basis, else the fighters' handovers
w = workshop({ dropBasis: { goldH: 2500000 } });
check(w.teamGoldPerHour() === 2500000, "gold per hour from the leader's basis");
w = workshop({ goalBudget: function () { return { hours: 10, fighters: 15000000 }; } });
check(w.teamGoldPerHour() === 1500000, "without a basis: the fighters' handovers per hour");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
