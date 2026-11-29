// Tests for v1.240.39 (player decisions 2026-11-29):
//   - fire weapons: +7 -> +8 waits for a Primling (plan row waitPrimling) instead of going without; meanwhile other
//     copies are built up to +7, at most parkMax (2) parked there, then the job waits;
//   - essence of fire: recipes that are no weapon (Ember Seal, Fiery Gloves) may take essence while the fire weapon
//     goals are open, as long as holdReserve (300) stays.
// Run: node scripts/test-primling-park.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
globalThis.item_grade = function (item) {
    const def = G.items[item.name];
    const g = def.grades || [9, 10, 11, 12], l = item.level || 0;
    return l >= g[3] ? 4 : l >= g[2] ? 3 : l >= g[1] ? 2 : l >= g[0] ? 1 : 0;
};
const store = {};
globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
const util = { log: () => {}, findItemIndex: () => -1, errReason: (e) => (e && e.reason) || String(e) };

function wksWith(stock, bag, bank) {
    globalThis.character = { name: "VizMerch", items: bag || [], esize: 20, gold: 1e9 };
    const wks = { DAY: 86400000, bankSnapshot: { items: (bank || []).concat(stock ? [{ name: "offeringp", q: stock, level: 0 }] : []) },
        dropTimes: {}, dropCosts: {}, costAsk: {}, sellerOf: () => null, farmable: () => false, goalBudget: () => ({ hours: 0, fighters: 0 }),
        key: (f, w) => f + ":" + w.name + ":" + w.level, blockedUntil: {} };
    require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(wks, { config, util, comms: {} });
    require(path.join(root, "bot", "roles", "workshop", "primlings.js"))(wks, { config, util, comms: {} });
    require(path.join(root, "bot", "roles", "workshop", "grace.js"))(wks, { config, util, comms: {} });
    wks.bankFind = (name, filter) => wks.bankSnapshot.items.filter((b) => b.name === name && filter(b.level)).sort((x, y) => y.level - x.level)[0] || null;
    return wks;
}

(async () => {
    // ---- the plan row ----
    let w = wksWith(0);
    check(w.planWaitLevel("fireblade") === 7 && w.planWaitLevel("firestaff") === 7 && w.planWaitLevel("ololipop") === null, "plan: fire weapons wait from +7, Lolipops don't");
    check(w.planGrade("fireblade", 4, false) === w.gradeAt("fireblade", 4) && w.planGrade("fireblade", 5, false) === w.gradeAt("fireblade", 5) + 1, "fire weapons: Rare from +5 (v1.240.38)");

    // ---- the step: no Primling, no step ----
    const cur = { scroll: "scroll2", chance: 0.178 };
    let why = null;
    try { await w.primlingForStep("_essence:fireblade:8", { name: "fireblade", level: 8 }, 7, false, cur, async () => 0.25); } catch (e) { why = e.reason; }
    check(why === "waits for a Primling", "Fiery Blade +7 -> +8 without a Primling: waits (" + why + ")");
    const lol = await w.primlingForStep("VizWar:ololipop:8", { name: "ololipop", level: 8 }, 7, false, cur, async () => 0.25);
    check(lol === cur, "Lolipop Mace +7 -> +8 without a Primling: goes on without (no waitPrimling)");
    const six = await w.primlingForStep("_essence:fireblade:8", { name: "fireblade", level: 8 }, 6, false, cur, async () => 0.25);
    check(six === cur, "Fiery Blade +6 -> +7: no Primling in the plan, no wait");

    // ---- parking ----
    check(w.primlingParkLevel("fireblade") === 7 && wksWith(3).primlingParkLevel("fireblade") === null, "park level: +7 while none is held, none with Primlings in stock");
    w = wksWith(0, [], [{ name: "fireblade", level: 7 }, { name: "fireblade", level: 7 }]);
    why = null;
    try { await w.develop("_essence", { name: "fireblade", level: 8 }, { budgetKey: "ladder", noCraft: true }); } catch (e) { why = e.reason; }
    check(/waits for a Primling \(2x \+7 parked\)/.test(String(why)), "two +7 parked: the job waits (" + why + ")");
    w = wksWith(0, [], [{ name: "fireblade", level: 7 }, { name: "fireblade", level: 3 }]);
    let fetched = null;
    w.retrieve = async (e) => { fetched = e; throw { reason: "stop (retrieve)" }; };
    why = null;
    try { await w.develop("_essence", { name: "fireblade", level: 8 }, { budgetKey: "ladder", noCraft: true }); } catch (e) { why = e.reason; }
    check(fetched && fetched.level === 3, "one +7 parked: the +3 is the next base, not the +7 (" + (fetched && "+" + fetched.level) + ", " + why + ")");
    w = wksWith(2, [], [{ name: "fireblade", level: 7 }, { name: "fireblade", level: 3 }]);
    fetched = null;
    w.retrieve = async (e) => { fetched = e; throw { reason: "stop (retrieve)" }; };
    try { await w.develop("_essence", { name: "fireblade", level: 8 }, { budgetKey: "ladder", noCraft: true }); } catch (e) { /* stop */ }
    check(fetched && fetched.level === 7, "Primlings in stock: the +7 goes on first (" + (fetched && "+" + fetched.level) + ")");

    // ---- the essence hold ----
    function holdWks(essence, goalsOpen) {
        globalThis.character = { name: "VizMerch", items: [], esize: 20 };
        const wks = { bankSnapshot: { items: [{ name: "essenceoffire", q: essence, level: 0 }] }, fighters: () => [], wishList: () => [],
            allMaterials: () => [{ mat: "essenceoffire", holdReserve: 300, goalState: () => ({ all: goalsOpen ? [{ name: "fireblade", level: 8 }] : [] }) }] };
        require(path.join(root, "bot", "roles", "workshop", "crafting.js"))(wks, { config, util, comms: {} });
        return wks;
    }
    const seal = G.craft.emberseal;
    check(holdWks(591, true).materialHold("emberseal", seal) === null, "591 essences, fire goals open: the Ember Seal may take 6 (585 stay above 300)");
    check(/weapon goals first \(keeping 300\)/.test(holdWks(305, true).materialHold("emberseal", seal) || ""), "305 essences: 6 would leave 299 - held for the weapons");
    check(holdWks(100, false).materialHold("emberseal", seal) === null, "no fire goal open: no hold at all");
    check(holdWks(591, true).materialHold("fireblade", G.craft.fireblade) === null, "a fire weapon itself is never held");

    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
