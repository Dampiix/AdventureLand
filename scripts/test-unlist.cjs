// Tests for v1.240.114 (player decision 2026-12-04): "/unlist <item>" takes the merchant's stand sell listings of an item
// down (the stand leaves listings of items off config.market.sell alone); buy orders and other items stay. With the stand
// closed (its trade slots aren't there) the item waits in storage until the stand is open.
// Run: node scripts/test-unlist.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

let NOW = 1e12;
Date.now = () => NOW;
const store = {};
globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
const emitted = [], logs = [];
globalThis.G = { items: {} };
globalThis.parent = { socket: { emit: (e, d) => emitted.push([e, d.slot]) } };
const listings = () => ({ trade1: { name: "wbookhs", level: 1, price: 50000000 }, trade2: { name: "wbookhs", level: 2, price: 120000000 },
    trade3: { name: "wbookhs", b: true, price: 5000000 }, trade4: { name: "beewings", price: 75 }, mainhand: { name: "wbookhs" } });
globalThis.character = { items: [], stand: false, slots: { mainhand: { name: "wbookhs" } } };
const mer = { watched: { trade1: {}, trade2: {}, trade4: {} }, standSince: 0 };
const config = { merchantRole: { stand: {} }, market: {} };
require(path.join(root, "bot", "roles", "merchant", "stand.js"))(mer, { config, util: { log: (t, m) => logs.push(m), findItemIndex: () => -1 }, workshop: {} });

// the stand closed (on the way, exchanging): queued, nothing sent
check(mer.unlist("wbookhs") === -1 && emitted.length === 0 && store.bot_unlist && store.bot_unlist.wbookhs, "stand closed: the item waits in storage");
check(/once it is open/.test(logs[0]), "logged: " + logs[0]);
// the stand opens: the trade slots come back after a few seconds
character.stand = true; character.slots = listings(); mer.standSince = NOW;
mer.runUnlistQueue();
check(emitted.length === 0, "just opened (trade slots still coming back): not yet");
NOW += 6000;
mer.runUnlistQueue();
check(JSON.stringify(emitted) === JSON.stringify([["unequip", "trade1"], ["unequip", "trade2"]]), "open: only the two sell listings - not the buy order, not another item, not a worn slot");
check(!mer.watched.trade1 && !mer.watched.trade2 && mer.watched.trade4, "no longer watched as open listings (not counted as sold)");
check(JSON.stringify(store.bot_unlist) === "{}", "the queue is empty afterwards");
// with the stand open: at once
emitted.length = 0; character.slots = listings();
check(mer.unlist("wbookhs") === 2 && emitted.length === 2, "stand open: taken down at once");
check(mer.unlist("nothing") === 0 && /0 sell listings/.test(logs[logs.length - 1]), "an item not listed: says so");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
