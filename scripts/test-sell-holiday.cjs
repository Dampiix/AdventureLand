// Test for v1.240.48 (player decision 2026-11-29): the Holiday weapons go on the merchant's sell list; one Ornament Staff
// is kept (sellList entry { name, keep }).
// Run: node scripts/test-sell-holiday.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.G = { items: { ornamentstaff: { type: "weapon" }, candycanesword: { type: "weapon" }, xmace: { type: "weapon" }, merry: { type: "weapon" }, snowflakes: { type: "weapon" }, starlightmace: { type: "weapon" }, iceskates: { type: "shoes" }, gcape: { type: "cape" }, cave_reedscythe: { type: "weapon" }, cave_locktooth: { type: "weapon" } } };
globalThis.character = { name: "VizMerch", items: [] };
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
let owned = {};
const workshop = { isReserved: () => false, isLadderStock: () => false, isLadderSpare: () => false, fillsEmptySlot: () => false,
    isSpareJoyRing: () => false, isGoalStock: () => false, isOutgrownGoalCopy: () => false, ownedCount: (n) => owned[n] || 0 };
const mer = { npcSold: new Set(), stocked: new Map(), users: new Map(), startedAt: Date.now() };
require(path.join(root, "bot", "roles", "merchant", "selling.js"))(mer, { config, util: { log: () => {} }, comms: { on: () => {} }, workshop });
const it = (name, level) => ({ name, level: level || 0 });

["candycanesword", "xmace", "merry", "snowflakes"].forEach((n) => check(mer.isSellable(it(n)), n + " +0: sold"));
owned = { ornamentstaff: 1 };
check(!mer.isSellable(it("ornamentstaff")), "the only Ornament Staff: kept");
owned = { ornamentstaff: 3 };
check(mer.isSellable(it("ornamentstaff")), "three Ornament Staffs: one sold (the rest follow until one is left)");
check(!mer.isSellable(it("candycanesword", 3)), "a Candy Cane Sword +3 (upgraded by hand): not sold");
check(!mer.isSellable(it("starlightmace")), "the Starlight Scepter: never on the list");
// v1.240.50: Grinch drops, one each kept
owned = { iceskates: 7, gcape: 12 };
check(mer.isSellable(it("iceskates")) && mer.isSellable(it("gcape")), "7 Ice Skates, 12 Grinch's Capes: sold down");
owned = { iceskates: 1, gcape: 1 };
check(!mer.isSellable(it("iceskates")) && !mer.isSellable(it("gcape")), "the last pair of Ice Skates and the last Grinch's Cape: kept");
// v1.240.54: the cave weapons are sold with the "cavefound" title too; other titles (shiny) stay
const titled = (name, p, level) => ({ name, level: level || 0, p });
check(mer.isSellable(titled("cave_reedscythe", "cavefound")) && mer.isSellable(titled("cave_locktooth", "cavefound")), "Reed Scythe and Locktooth with the Cave title: sold");
check(mer.isSellable(it("cave_reedscythe")) && mer.isSellable(it("cave_locktooth")), "untitled copies: sold");
check(!mer.isSellable(titled("cave_locktooth", "shiny")) && !mer.isSellable(titled("gcape", "cavefound")), "a shiny Locktooth, a titled item without the title in its entry: kept");
check(!mer.isSellable(Object.assign(titled("cave_reedscythe", "cavefound"), { l: "l" })), "a locked one: kept");
check(!mer.isSellable(titled("cave_locktooth", "cavefound", 3)), "a Locktooth +3: kept (+0 only)");
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
