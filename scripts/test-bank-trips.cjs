// Tests for v1.240.111 (player report 2026-12-03): the merchant's full bank round (it takes sellables out of the bank)
// runs every 30 min - the store-only visit before a pickup no longer pushes it back.
// Run: node scripts/test-bank-trips.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

let NOW = 1e12;
Date.now = () => NOW;
const MIN = 60 * 1000;
globalThis.G = { items: {} };
globalThis.character = { name: "VizMerch", esize: 8, items: [], bank: { items0: [{ name: "wcap", level: 0 }] } };
const trips = [];
globalThis.bank_store = async () => {};
globalThis.bank_retrieve = async () => {};
const util = { status() {}, log() {}, errReason: String, findItemIndex: () => -1, walkToBank: async () => true };
const config = { merchantRole: { bank: { keep: [], whenFreeBelow: 6, stockFreeBelow: 0, beforePickupFree: 12 }, give: {} } };
const workshop = { isGoalFinished: () => false, isReserved: () => false, deliveryIndexes: () => new Set(), waitsForDismantle: () => false };
const mer = { isSellable: (it) => { if (it.name === "wcap") trips.push("full"); return false; }, teamElixirs: () => [], marketSurplus: () => 0, bagCount: () => 0, nextBankTripAt: 0, nextPrePickupBankAt: 0, lastBankVisit: 0 };
require(path.join(root, "bot", "roles", "merchant", "bank-trips.js"))(mer, { config, util, comms: { on() {} }, workshop });
util.log = (t, m) => { if (/^banked/.test(m)) trips.push("visit"); };
// a full round looks at the bank copy (takeSellablesFromBank asks isSellable), a store-only visit does not

(async () => {
    await mer.bankIfNeeded();
    check(trips.join() === "visit,full", "the first round after the start: a full one");
    for (let i = 0; i < 12; i++) { // a pickup every 3 min, each with a store-only visit first
        NOW += 3 * MIN; mer.nextPrePickupBankAt = 0; character.esize = 8;
        await mer.bankBeforePickup();
        character.esize = 20; mer.nextBankTripAt = 0;
        await mer.bankIfNeeded();
    }
    const full = trips.filter((t) => t === "full").length, store = trips.filter((t) => t === "visit").length - full;
    check(store === 12, "twelve store-only visits before the pickups (" + store + ")");
    check(full === 2, "36 min of pickups: the full round still came after 30 min (" + trips.join(" ") + ")");
    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
