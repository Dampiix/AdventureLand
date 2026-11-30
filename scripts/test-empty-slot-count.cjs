// Test for v1.240.53 (2026-11-30): a piece for a team fighter's EMPTY slot is protected only up to the number of empty
// slots - VizRng's empty cape slot kept all 12 Grinch's Capes from the keep-1 sale overnight.
// Run: node scripts/test-empty-slot-count.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.G = {
    items: { gcape: { type: "cape" }, iceskates: { type: "shoes" }, strring: { type: "ring", str: 1 } },
    classes: { ranger: { main_stat: "dex" }, warrior: { main_stat: "str" }, priest: { main_stat: "int" } },
};
globalThis.character = { name: "VizMerch", items: [] };
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
config.team.fighters = ["VizWar", "VizRng"];
let owned = {};
const full = { cape: { name: "cape" }, shoes: { name: "shoes" }, ring1: { name: "strring" }, ring2: { name: "strring" } };
const wks = {
    SLOTS_BY_TYPE: { cape: ["cape"], shoes: ["shoes"], ring: ["ring1", "ring2"] },
    NO_EQUIP: new Set(), MAIN_STATS: ["str", "dex", "int"],
    classes: { VizWar: "warrior", VizRng: "ranger" },
    fighterClass: (f) => wks.classes[f],
    worn: { VizWar: Object.assign({}, full), VizRng: { shoes: { name: "shoes" }, ring1: { name: "strring" }, ring2: { name: "strring" } } },
    ownedCount: (n) => owned[n] || 0,
};
require(path.join(root, "bot", "roles", "workshop", "gear-goals.js"))(wks, { config, util: { log: () => {} } });
const it = (name) => ({ name, level: 0 });

owned = { gcape: 1 };
check(wks.fillsEmptySlot(it("gcape")), "one Grinch's Cape, the ranger's cape slot empty: protected");
owned = { gcape: 12 };
check(!wks.fillsEmptySlot(it("gcape")), "twelve Grinch's Capes, one empty slot: not protected (keep rule sells down)");
owned = { iceskates: 3 };
check(!wks.fillsEmptySlot(it("iceskates")), "shoes: no empty slot, not protected");
wks.worn.VizWar = { cape: { name: "cape" } }; wks.worn.VizRng = Object.assign({}, full);
owned = { strring: 2 };
check(wks.fillsEmptySlot(it("strring")), "warrior with both ring slots empty, 2 rings held: protected");
owned = { strring: 3 };
check(!wks.fillsEmptySlot(it("strring")), "3 rings held for 2 empty slots: not protected");
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
