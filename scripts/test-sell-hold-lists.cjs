// Tests for v1.240.90 (player request 2026-12-03): the merchant's sell list and the exchange hold list in the web app -
// live entries per item over config.js, every item allowed, a changed sell entry waits 10 minutes, "never sell" stops
// every sell rule; the green Lolipop Mace is off config.js's list. v1.240.94: no craft uses an item on the hold list.
// Run: node scripts/test-sell-hold-lists.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

let NOW = 1e12;
Date.now = () => NOW;
const MIN = 60 * 1000;
const store = {};
globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
globalThis.parent = {};
globalThis.character = { name: "VizMerch", esize: 30, items: [] };
const items = {};
["snowball", "ololipop", "glolipop", "cclaw", "angelwings", "armorpiece", "cave_reedscythe"].forEach((n) => { items[n] = { name: n, type: "x" }; });
["gem0", "candycane", "armorbox", "witchparcel", "seashell"].forEach((n) => { items[n] = { name: n, type: "x", e: 1, s: 9999 }; });
items.lostearring = { name: "lostearring", type: "x", e: 1 };
globalThis.G = { items, monsters: {}, npcs: {}, drops: {} };
const live = require(path.join(root, "bot", "caracal", "live-settings.js"));
const util = { log() {}, status() {}, errReason: String, findItemIndex: (fn) => character.items.findIndex((i) => i && fn(i)) };
const fresh = () => JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));

const config = fresh(), other = fresh();
const ls = live(config, util), lsOther = live(other, util); // the merchant, and the process that takes the command
let owned = {}, ladderSpare = false;
const workshop = { isReserved: () => false, isLadderStock: () => false, isLadderSpare: () => ladderSpare, fillsEmptySlot: () => false,
    isSpareJoyRing: () => false, isGoalStock: () => false, isOutgrownGoalCopy: () => false, ownedCount: (n) => owned[n] || 0 };
const mer = { npcSold: new Set(), stocked: new Map(), users: new Map(), startedAt: NOW };
require(path.join(root, "bot", "roles", "merchant", "selling.js"))(mer, { config, util, comms: { on() {} }, workshop });
const it = (name, level, extra) => Object.assign({ name, level: level || 0 }, extra || {});
const S = "merchantRole.sellLive.", H = "workshop.exchange.holdLive.";

check(!mer.isSellable(it("glolipop")) && !mer.isSellable(it("ololipop")) && mer.isSellable(it("cclaw")), "config.js: no Lolipop Mace is sold, the Crab Claw still is");

// a new entry: any item, from 10 minutes after the change on
owned = { ololipop: 5 };
check(lsOther.set(S + "ololipop", { keep: 2, maxLevel: 1 }) === null, "any item can be entered, a Lolipop Mace too");
ls.apply();
check(!mer.isSellable(it("ololipop")), "just entered: not sold yet");
NOW += 9 * MIN; ls.apply();
check(!mer.isSellable(it("ololipop")), "after 9 minutes: still not");
NOW += 2 * MIN; ls.apply();
check(mer.isSellable(it("ololipop")) && mer.isSellable(it("ololipop", 1)) && !mer.isSellable(it("ololipop", 2)), "after 11 minutes: sold up to its level");
owned = { ololipop: 2 };
check(!mer.isSellable(it("ololipop")), "never below keep");
owned = { ololipop: 5 };
check(!mer.isSellable(it("ololipop", 0, { l: "l" })) && !mer.isSellable(it("ololipop", 0, { p: "shiny" })), "locked and shiny copies stay");
check(lsOther.set(S + "ololipop", { keep: 2, maxLevel: 1 }) === null && (ls.apply(), mer.isSellable(it("ololipop"))), "the same entry saved again: no new wait");
lsOther.set(S + "ololipop", { keep: 0, maxLevel: 1 }); ls.apply();
check(!mer.isSellable(it("ololipop")), "a changed entry waits again");

// a wait that only exists in the store (the merchant restarted) counts as well
const c2 = fresh(), mer2 = Object.assign({}, mer);
live(c2, util).apply();
require(path.join(root, "bot", "roles", "merchant", "selling.js"))(mer2, { config: c2, util, comms: { on() {} }, workshop });
check(!mer2.isSellable(it("ololipop")), "a restart keeps the wait");
lsOther.clear(S + "ololipop"); NOW += 11 * MIN; ls.apply();
check(!mer.isSellable(it("ololipop")), "removed: not sold any more");

// never sell: at once, over config.js's entry and the other rules; back to config.js waits too
owned = { snowball: 9 };
check(mer.isSellable(it("snowball")), "config.js sells the Snowball");
lsOther.set(S + "snowball", false); ls.apply();
check(!mer.isSellable(it("snowball")), "never sell: stops at once");
NOW += 11 * MIN; ls.apply();
check(!mer.isSellable(it("snowball")), "and stays");
lsOther.clear(S + "snowball"); ls.apply();
check(!mer.isSellable(it("snowball")), "back to config.js: waits 10 minutes too");
NOW += 11 * MIN; ls.apply();
check(mer.isSellable(it("snowball")), "then config.js's entry counts again");
ladderSpare = true;
check(mer.isSellable(it("armorpiece")), "spare ladder armor is sold without an entry");
lsOther.set(S + "armorpiece", false); ls.apply();
check(!mer.isSellable(it("armorpiece")), "never sell stops that rule too");
lsOther.clear(S + "armorpiece"); NOW += 11 * MIN;
// v1.240.95: a config.js entry removed - no entry, the other rules still count
check(lsOther.set(S + "cclaw", "off") === null && lsOther.set(S + "armorpiece", "off") === null, "an entry can be removed");
ladderSpare = false; ls.apply();
check(!mer.isSellable(it("cclaw")), "removed: not sold");
NOW += 11 * MIN; ls.apply();
check(!mer.isSellable(it("cclaw")) && live.sellRuleOf(config.merchantRole, "cclaw") === null, "and it stays off the list");
ladderSpare = true;
check(mer.isSellable(it("armorpiece")), "another sell rule (spare ladder armor) still counts");
ladderSpare = false;
lsOther.clear(S + "cclaw"); lsOther.clear(S + "armorpiece"); NOW += 11 * MIN; ls.apply();
check(mer.isSellable(it("cclaw")), "restored: config.js's entry again");
lsOther.set(S + "cave_reedscythe", { keep: 1, maxLevel: 0 }); NOW += 11 * MIN; ls.apply(); owned = { cave_reedscythe: 3 };
check(mer.isSellable(it("cave_reedscythe", 0, { p: "cavefound" })), "a live entry keeps the titles of config.js's entry");

// v1.240.102 (repo review): keep is a floor for every rule; the empty slot before the spare armor; one guard for all paths
ladderSpare = true; owned = { armorpiece: 2 };
lsOther.set(S + "armorpiece", { keep: 2, maxLevel: 0 }); NOW += 11 * MIN; ls.apply();
check(!mer.isSellable(it("armorpiece")), "spare ladder armor at its keep: kept");
owned = { armorpiece: 3 };
check(mer.isSellable(it("armorpiece")), "above keep: sold");
workshop.fillsEmptySlot = (i) => i.name === "armorpiece";
check(!mer.isSellable(it("armorpiece")), "a fighter with that slot empty: kept, also as spare armor");
workshop.fillsEmptySlot = () => false;
ladderSpare = false; lsOther.clear(S + "armorpiece"); NOW += 11 * MIN; ls.apply();
lsOther.set(S + "cclaw", false); ls.apply();
check(!mer.mayLeave(it("cclaw")) && mer.nameBlocked("cclaw"), "never sell: no other path sells it either (stand, buy orders)");
lsOther.clear(S + "cclaw"); NOW += 11 * MIN; ls.apply();
check(mer.mayLeave(it("cclaw")) && !mer.mayLeave(it("cclaw", 0, { l: "l" })) && !mer.mayLeave(it("cclaw", 0, { p: "shiny" })), "otherwise it may leave - not locked or shiny ones");
workshop.isReserved = (i) => i.name === "cclaw";
check(!mer.mayLeave(it("cclaw")), "a wished copy stays on every path");
workshop.isReserved = () => false;

// refused
check(/not a live setting/.test(ls.set(S + "nosuchitem", false)) && /not a live setting/.test(ls.set(S + "constructor", false)) && /not a live setting/.test(ls.set("merchantRole.sellLive", {})),
    "an unknown item, a prototype name, the whole object: refused");
check([true, null, {}, { keep: -1, maxLevel: 0 }, { keep: 0.5, maxLevel: 0 }, { keep: 0, maxLevel: 99 }, { keep: 0, maxLevel: 0, x: 1 }, "0"].every((v) => /not allowed/.test(ls.set(S + "snowball", v))), "bad sell values: refused");
check(/not allowed/.test(ls.set(H + "gem0", "yes")), "a hold switch takes true / false only");

// hold
const ex = config.workshop.exchange;
check(live.isHeld(ex, "gem0") && !live.isHeld(ex, "candycane"), "config.js: gems held, Candy Canes exchanged");
lsOther.set(H + "gem0", false); lsOther.set(H + "candycane", true); lsOther.set(H + "armorbox", false); lsOther.set(H + "witchparcel", false); lsOther.set(H + "lostearring", false);
ls.apply();
check(!live.isHeld(ex, "gem0") && live.isHeld(ex, "candycane"), "the web app's switches count");
const names = live.exchangeNames(ex, G);
check(names.includes("witchparcel") && !names.includes("armorbox") && !names.includes("lostearring"), "an item outside config.js's list is exchanged when switched on; an on-demand box stays on demand, unstackable ones are left alone");
lsOther.clear(H + "gem0"); lsOther.clear(H + "witchparcel"); ls.apply();
check(live.isHeld(ex, "gem0") && !live.exchangeNames(ex, G).includes("witchparcel"), "cleared: config.js again");

// the workshop itself
(async () => {
    const exchanged = [];
    globalThis.exchange = async (i) => { exchanged.push(character.items[i].name); character.items[i].q--; if (!character.items[i].q) character.items[i] = null; return { reward: "x" }; };
    const wks = { blockedUntil: {}, goTo: async () => {}, boost: async () => {}, ownedCount: () => 0, classes: {}, npcPos: () => true, bankSnapshot: { free: 20, items: [] } };
    const cfgW = fresh();
    Object.assign(cfgW.workshop.exchange, { enabled: true, batch: 2, keepFree: 8 });
    const lsW = live(cfgW, util); lsW.apply();
    require(path.join(root, "bot", "roles", "workshop", "exchange.js"))(wks, { config: cfgW, util, comms: { on() {}, send() {} } });
    character.items = [{ name: "candycane", q: 3 }, { name: "gem0", q: 3 }];
    check(await wks.autoExchange() === false && !exchanged.length, "both held (Candy Cane in the web app, gem in config.js): nothing is exchanged");
    lsOther.clear(H + "candycane"); lsW.apply();
    check(await wks.autoExchange() === true && exchanged.join() === "candycane,candycane", "back to config.js: the Candy Canes go, the gems stay (" + exchanged.join() + ")");

    // v1.240.94 (player request 2026-12-03): what is held is not crafted with either
    ["feather0", "gloves", "fierygloves", "xbox", "x0"].forEach((n) => { items[n] = { name: n, type: "x", g: 10, s: n === "feather0" || n === "x0" ? 9999 : undefined }; });
    G.craft = { fierygloves: { items: [[20, "feather0"], [1, "gloves", 6]], cost: 1000 }, xbox: { items: [[1, "x0"]], cost: 0 } };
    G.npcs.craftsman = { role: "craftsman", name: "Leo" };
    const crafted = [];
    globalThis.auto_craft = async (n) => { crafted.push(n); };
    character.items = [{ name: "feather0", q: 25 }, { name: "gloves", level: 6 }, { name: "x0", q: 1 }];
    character.esize = 20;
    const wc = { bankSnapshot: { items: [] }, npcPos: () => true, sellerOf: () => null, fighters: () => [], wishList: () => [], allMaterials: () => [],
        bagIndex: (n) => character.items.findIndex((i) => i && i.name === n), canSpend: () => true, pay() {}, goTo: async () => {} };
    require(path.join(root, "bot", "roles", "workshop", "crafting.js"))(wc, { config: cfgW, util, comms: {} });
    check((await wc.craftItem("k", "fierygloves")).ok && crafted.join() === "fierygloves", "Magical Feather not held: crafted");
    check(lsOther.set(H + "feather0", true) === null, "an item that can't be exchanged can be held");
    lsW.apply();
    let why = null;
    try { await wc.craftItem("k", "fierygloves"); } catch (e) { why = e.reason; }
    check(why === "feather0 is on the hold list" && crafted.length === 1 && wc.heldIngredient("fierygloves") === "feather0", "held: not crafted (" + why + ")");
    check(live.isHeld(cfgW.workshop.exchange, "xbox") && (await wc.craftItem("k", "xbox")).ok, "a held result (Xmas Box) is still crafted");
    lsOther.clear(H + "feather0"); lsOther.set(H + "gloves", true); lsW.apply();
    check(wc.heldIngredient("fierygloves") === "gloves", "a leveled ingredient counts too");
    lsOther.clear(H + "gloves"); lsW.apply();
    check((await wc.craftItem("k", "fierygloves")).ok && crafted.length === 3, "taken off the list: crafted again");
    // v1.240.110: "/why <item>" - the same decision with the rule that made it, per copy in the bag and the bank
const logs110 = []; util.log = (t, m) => logs110.push(m);
character.items = [it("cclaw"), it("cclaw"), it("cclaw", 3), null];
workshop.bankSnapshot = () => ({ items: [it("cclaw", 0, { q: 1 }), it("cclaw", 0, { p: "shiny" })] });
const w = mer.sellWhy("cclaw");
check(w.includes("2x +0 (bag): SOLD - sell list") && w.includes("1x +3 (bag): kept - above the sell list") && w.includes("1x +0 (bank): SOLD") && w.includes("1x +0 shiny (bank): kept - titled"), "why: per copy group the verdict and the rule: " + w);
workshop.isReserved = (i) => i.name === "cclaw";
check(/kept - a fighter wishes for it/.test(mer.sellWhy("cclaw")) && !mer.isSellable(it("cclaw")), "the verdict is the sell decision itself (a wish keeps every copy)");
workshop.isReserved = () => false;
check(mer.sellWhy("nothing") === "none held" && /why nothing: none held/.test(logs110[logs110.length - 1]), "an item we hold none of: says so in the log");

console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
