// Tests for v1.240.44 (player decision 2026-11-29): a boss on events.firstWhenSeen (the Grinch) goes before every live
// event (the Reindeer) while one of us sees it; out of sight the live event is back (encounters/encounters.js decide).
// Run: node scripts/test-grinch-first.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.character = { name: "VizPri", map: "winterland" };
globalThis.G = { monsters: { grinch: {}, rudolph: {} }, maps: {} };
let inSight = null, told = null;
globalThis.get_nearest_monster = (o) => (inSight && o && o.type === inSight.mtype ? inSight : null);
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
const evs = {
    liveEntries: () => [{ name: "rudolph", boss: true, map: "winterland", x: 1175, y: -1562 }],
    observe: () => {}, policy: (n) => (config.events.policy[n] || "never"), cipherActive: () => false,
    memberSighting: (n) => (told && told.name === n ? told : null), killedAt: () => 0, watched: () => config.events.search.concat(config.events.engage),
    searchLater: () => {}, bossInfo: () => null, infoText: () => "", outcome: () => {}, respawnLater: () => {},
};
require(path.join(root, "bot", "encounters", "encounters.js"))(evs, {
    config, util: { log: () => {} }, party: { memberNames: () => ["VizWar", "VizMage"], isMember: false, isLeader: true },
    comms: { on: () => {}, send: () => {} }, bus: { provide: () => {}, get: () => null }, teamStats: { teamStats: () => [], reports: {} },
});

check(config.events.firstWhenSeen.includes("grinch"), "config: the Grinch goes first when seen");
let d = evs.decide();
check(d && d.name === "rudolph", "no Grinch in sight: the Reindeer (" + (d && d.name) + ")");
inSight = { mtype: "grinch", id: "g1", dead: false, x: 1100, y: -1500 };
d = evs.decide();
check(d && d.name === "grinch" && d.monster === "grinch", "the Grinch in sight: the Grinch first (" + (d && d.name) + ")");
inSight = null; told = { name: "grinch", id: "g1", map: "winterland", x: 900, y: -1400, at: Date.now() };
d = evs.decide();
check(d && d.name === "grinch", "a fighter reports the Grinch: still the Grinch (" + (d && d.name) + ")");
told = null;
d = evs.decide();
check(d && d.name === "rudolph", "the Grinch gone: back to the Reindeer (" + (d && d.name) + ")");
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
