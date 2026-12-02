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
// v1.240.66: the Holiday exchange rewards (player decision 2026-11-30)
owned = {};
["warmscarf", "xmashat", "xmasshoes", "xmassweater", "xmaspants", "mittens"].forEach((n) => { G.items[n] = { type: "x" }; check(mer.isSellable(it(n)), n + " +0: sold"); });
["rednose", "santasbelt", "hotchocolate", "eggnog"].forEach((n) => { G.items[n] = { type: "x" }; });
owned = { rednose: 3, santasbelt: 4 };
check(mer.isSellable(it("rednose")) && mer.isSellable(it("santasbelt")), "3 Red Noses, 4 Santa's Belts: sold down");
owned = { rednose: 1, santasbelt: 1 };
check(!mer.isSellable(it("rednose")) && !mer.isSellable(it("santasbelt")), "the last Red Nose and the last Santa's Belt: kept");
check(!mer.isSellable(it("rednose", 1)), "a Red Nose +1: not sold (+0 only)");
// v1.240.89 (player decision 2026-12-02): Angel Wings - one kept, the rest sold
G.items.angelwings = { type: "cape" };
owned = { angelwings: 2 };
check(mer.isSellable(it("angelwings")), "2 Angel Wings: one sold");
owned = { angelwings: 1 };
check(!mer.isSellable(it("angelwings")), "the last Angel Wings: kept");
const ladder = workshop.isLadderStock;
workshop.isLadderStock = (item) => item.name === "mittens";
check(!mer.isSellable(it("mittens")), "Mittens the gloves ladders keep: not sold");
workshop.isLadderStock = ladder;
check(!mer.isSellable(it("mittens", 4)), "Mittens +4: not sold (+0 only)");
// Hot Chocolate and Eggnog are never sold (player 2026-11-30: they stack, keeping all costs one slot each)
const stack = (name, q) => ({ name, level: 0, q });
owned = { hotchocolate: 500, eggnog: 40 };
check(!mer.isSellable(stack("hotchocolate", 500)) && !mer.isSellable(stack("eggnog", 40)), "500 Hot Chocolate, 40 Eggnog: all kept");
// keep on a stack (a test entry): only the surplus goes - the whole stack went before
config.merchantRole.sellList.push({ name: "teststack", keep: 20 });
G.items.teststack = { type: "x" };
owned = { teststack: 24 };
check(mer.isSellable(stack("teststack", 24)) && mer.sellQuantity(stack("teststack", 24)) === 4, "a stack of 24 under keep 20: 4 sold, 20 kept");
owned = { teststack: 20 };
check(!mer.isSellable(stack("teststack", 20)), "20 under keep 20: kept");
owned = { teststack: 30 };
check(mer.sellQuantity(stack("teststack", 10)) === 10, "10 in the bag, 20 in the bank: the bag's 10 go");
owned = { teststack: 25 };
check(mer.sellQuantity(stack("teststack", 10)) === 5, "10 in the bag, 15 in the bank: 5 go");
check(mer.sellQuantity(stack("candycanesword", 1)) === 1 && mer.sellQuantity(stack("snowball", 50)) === 50, "without keep: the whole stack as before");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
