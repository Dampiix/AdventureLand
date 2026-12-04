// Tests for v1.240.67 (docs/headless/WEBAPP.md phase B): bot/caracal/live.js - the state file for the web app under caracAL.
// XP per hour across a level-up, the time to the next level, drops with the monster they came from, chests per hour,
// gear without the stand's trade slots, and the file written to <cwd>/live/<name>.json.
// Run: node scripts/test-live.cjs
const path = require("path");
const fs = require("fs");
const os = require("os");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

let NOW = 1e12;
const store = { "bot_journal:VizWar": [[1, "[target] farm target: gscorpion"], [2, "[party] joined VizPri's party"]] };
globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
globalThis.character = {
    name: "VizWar", ctype: "warrior", map: "desertland", x: 391.4, y: -1422.2, level: 75, xp: 700000000, max_xp: 750000000, gold: 12345,
    hp: 9000, max_hp: 12292, mp: 500, max_mp: 1000, rip: false, party: "VizPri", isize: 42, esize: 30,
    slots: { mainhand: { name: "fireblade", level: 7 }, ring1: { name: "emberseal", level: 1 }, trade1: { name: "mittens", level: 0, price: 1 }, helmet: null },
    items: [{ name: "hpot1", q: 200 }, null, { name: "mittens", level: 4, l: "l" }],
};
globalThis.parent = { server_region: "EU", server_identifier: "IV", entities: {}, __botLastTarget: {} };
const logs = [];
const util = { log: (t, m) => logs.push(m), errReason: (e) => String(e && e.message || e) };
const createLive = require(path.join(root, "bot", "caracal", "live.js"));
const entry = { role: "member", bot: { status: () => "fighting gscorpion", farm: () => ({ monster: "gscorpion" }), goal: () => null, event: () => null, manual: () => false } };
const live = createLive({ version: "1.240.67-pilot" }, util, { now: () => NOW, entry: () => entry });

// XP per hour: none before 5 min of samples, then over the window; a level-up adds the rest of the old level
live.sampleXp();
NOW += 60000; character.xp += 1000000; live.sampleXp();
check(live.xpPerHour() === null, "under 5 min of samples: no XP/h yet");
for (let i = 0; i < 9; i++) { NOW += 60000; character.xp += 1000000; live.sampleXp(); } // 10 min, +10M
check(Math.round(live.xpPerHour()) === 60000000, "10 min, +10M XP: 60M per hour (" + Math.round(live.xpPerHour()) + ")");
// a level-up: 750M max, at 710M -> the next sample at level 76 with 5M XP = 40M + 5M gained
NOW += 60000; character.level = 76; character.xp = 5000000; character.max_xp = 830000000; live.sampleXp();
check(Math.round(live.xpPerHour()) === Math.round((10e6 + 45e6) * 60 / 11), "a level-up counts the rest of the old level (" + Math.round(live.xpPerHour()) + ")");

// drops: the monster from the fighter's target notes, the chest a second later, our items and the gold we opened
parent.__botLastTarget.m1 = { target: "VizWar", mtype: "gscorpion" };
live.onDeath({ id: "m1" });
NOW += 400;
live.onDrop({ id: "c1", x: 390, y: -1420 });
live.onOpened({ id: "c1", opener: "VizWar", gold: 1234.6, items: [{ name: "gem0", level: 0, q: 1, looter: "VizWar" }, { name: "seashell", q: 1, looter: "VizMage" }] });
// a chest without a death before it (unknown monster), items only for another one of us: no drop line, but counted as opened
NOW += 5000;
live.onDrop({ id: "c2", x: 0, y: 0 });
live.onOpened({ id: "c2", opener: "VizWar", gold: 0, items: [{ name: "seashell", looter: "VizMage" }] });
// a chest another one of us opened, with an item for us
live.onDeath({ id: "m3" }); // unknown monster (no notes, no entity): ignored
live.onDrop({ id: "c3", x: 1, y: 1 });
live.onOpened({ id: "c3", opener: "VizPri", gold: 500, items: [{ name: "mittens", level: 0, q: 1, looter: "VizWar" }] });

const s = live.snapshot();
check(s.drops.length === 2 && s.drops[0].items[0].name === "mittens" && s.drops[0].gold === 500 && s.drops[0].opener === "VizPri" && s.drops[0].from === null,
    "newest first: Mittens from VizPri's chest, with OUR gold from it (v1.240.72: every member gets its own amount), monster unknown");
check(s.drops[1].from === "gscorpion" && s.drops[1].gold === 1235 && s.drops[1].items.length === 1 && s.drops[1].items[0].name === "gem0", "the gscorpion chest: our Raw Emerald and the gold we opened (not VizMage's seashell)");
check(s.chests.count === 2 && s.chests.gold === 1235 + 500, "chests we opened this hour: 2; our own gold from every chest: 1235 + 500 from VizPri's");
check(JSON.stringify(s.loot.items) === JSON.stringify({ gem0: 1, mittens: 1 }) && s.loot.since === s.startedAt && store["bot_loot:VizWar"].items.gem0 === 1,
    "v1.240.112: the items we looted since the start, stored (not VizMage's seashells)");
check(s.name === "VizWar" && s.role === "member" && s.server === "EU IV" && s.level === 76 && s.version === "1.240.67-pilot", "basics: name, role, server, level, version");
check(s.levelUpInMs > 0 && Math.abs(s.levelUpInMs - (830000000 - 5000000) / s.xpPerHour * 3600000) < 2, "time to the next level from XP/h");
const slow = createLive({ version: "x" }, util, { now: () => NOW, entry: () => entry });
slow.sampleXp(); NOW += 6 * 60000; character.xp += 1000; slow.sampleXp();
check(slow.snapshot().levelUpInMs === null, "a nearly idle hour (+1000 XP): no level-up time instead of thousands of hours");
check(s.status === "fighting gscorpion" && s.farm.monster === "gscorpion" && s.manual === false, "what the bot does: status, farm target, manual");
check(s.slots.mainhand.name === "fireblade" && s.slots.mainhand.level === 7 && !s.slots.trade1 && !("helmet" in s.slots), "gear: worn slots, not the stand's trade slots or empty ones");
check(s.items.length === 3 && s.items[1] === null && s.items[0].q === 200 && s.items[2].l === 1, "bag: every slot, empty ones as null, locked marked");
check(s.journal.length === 2 && s.journal[1][1] === "[party] joined VizPri's party", "the last journal lines");

// the chest before the death (the server's order varies): the death that follows names it; one chest per death
NOW += 2000;
live.onDrop({ id: "c4", x: 10, y: 10 });
NOW += 300;
parent.__botLastTarget.m4 = { mtype: "bscorpion" };
live.onDeath({ id: "m4" });
live.onOpened({ id: "c4", opener: "VizWar", gold: 77, items: [] });
NOW += 2000;
parent.__botLastTarget.m5 = { mtype: "arcticbee" };
live.onDeath({ id: "m5" });
NOW += 100;
live.onDrop({ id: "c5" });
live.onDrop({ id: "c6" }); // a second chest right after: the death is used up
live.onOpened({ id: "c5", opener: "VizWar", gold: 5, items: [] });
live.onOpened({ id: "c6", opener: "VizWar", gold: 6, items: [] });
const order = live.snapshot().drops;
check(order[2].from === "bscorpion" && order[2].gold === 77, "a chest before its death: the death that follows names it");
check(order[1].from === "arcticbee" && order[0].from === null, "one chest per death: the second chest stays without a monster");
// the file: <cwd>/live/VizWar.json, valid JSON, no temp file left
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "live-"));
const cwd = process.cwd();
process.chdir(tmp);
try { live.tick(); } finally { process.chdir(cwd); }
const file = path.join(tmp, "live", "VizWar.json");
let parsed = null;
try { parsed = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { /* checked */ }
check(parsed && parsed.name === "VizWar" && parsed.drops.length === 5, "tick() writes live/VizWar.json");
check(!fs.existsSync(file + ".tmp"), "no temp file left behind");
fs.rmSync(tmp, { recursive: true, force: true });

// v1.240.72: a chest the priest opened, only gold for us - kept as a drop line and counted in our gold, not as opened by us
const before = live.snapshot().chests;
live.onOpened({ id: "c9", opener: "VizPri", gold: 300, items: [] });
const after = live.snapshot();
check(after.drops[0].gold === 300 && after.drops[0].items.length === 0 && after.drops[0].opener === "VizPri", "another one's chest with only gold for us: a drop line with our 300 gold");
check(after.chests.gold === before.gold + 300 && after.chests.count === before.count, "our gold counts it, the chests we opened don't");
live.onOpened({ id: "c10", gone: true });
check(live.snapshot().drops.length === after.drops.length, "a 'gone' chest (no gold, no items): nothing recorded");
NOW += 61 * 60 * 1000; live.onOpened({ id: "c11", opener: "VizWar", gold: 0, items: [{ name: "gem0", q: 2, looter: "VizWar" }] });
check(JSON.stringify(live.snapshot().loot.items) === JSON.stringify({ gem0: 3, mittens: 1 }), "an hour later: still counted - since the start, not the last hour (stacks by q)");

// v1.240.108: the web app's Reset - every window empties, the rates measure from the reset on
const before108 = live.snapshot();
check(before108.loot.items.gem0 === 3 && before108.ratesSince === before108.startedAt, "before a reset: the windows run since the start");
NOW += 60000; store.bot_rates_reset = { at: NOW - 1000, by: "web app" };
const r108 = live.snapshot();
check(r108.ratesSince === NOW - 1000 && r108.chests.count === 0 && r108.chests.gold === 0 && JSON.stringify(r108.loot.items) === "{}" && r108.loot.since === NOW - 1000 && r108.chests.spanMs === 1000 && r108.xpPerHour === null,
    "after a reset: chests, gold, items empty, the span from the reset, no XP/h yet");
check(r108.drops.length === before108.drops.length, "the latest drops list stays");
live.onOpened({ id: "c12", opener: "VizWar", gold: 70, items: [{ name: "gemfragment", q: 1, looter: "VizWar" }] });
const r2 = live.snapshot();
check(r2.chests.count === 1 && r2.chests.gold === 70 && r2.loot.items.gemfragment === 1 && r2.ratesSince === NOW - 1000, "new loot counts from the reset on; the same reset again changes nothing");
for (let i = 0; i < 6; i++) { NOW += 60000; character.xp += 1000000; live.sampleXp(); }
check(Math.round(live.xpPerHour()) === 60000000, "XP/h again after 5 min, only the XP since the reset (" + Math.round(live.xpPerHour()) + ")");
const fresh = createLive({ version: "x" }, util, { now: () => NOW, entry: () => entry });
const fs1 = fresh.snapshot();
check(fs1.ratesSince === NOW, "a restart after a reset: the hour windows from its own start (the older reset is ignored)");
check(fs1.loot.items.gemfragment === 1 && fs1.loot.since === store.bot_rates_reset.at, "v1.240.112: the loot since the reset survives the restart");
NOW += 60000; store.bot_rates_reset = { at: NOW - 30000, by: "web app" }; NOW += 60000;
const down = createLive({ version: "x" }, util, { now: () => NOW, entry: () => entry }).snapshot();
check(JSON.stringify(down.loot.items) === "{}" && down.loot.since === NOW, "a reset while we were down: the loot starts over at our start (nothing counted in between)");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
