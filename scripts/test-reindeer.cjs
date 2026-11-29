// Tests for v1.240.40 (player decision 2026-11-29): Reindeer Rescue - the frozen Reindeer (rudolph) is an "always" event
// boss; the boss check counts the HP still to heal (attacks heal it), not the HP left to kill.
// v1.240.41: the Grinch is fought while in sight only (events.engage + seenOnly) - never a live event to travel to.
// Run: node scripts/test-reindeer.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

// The live Reindeer (game data version 18327, update 2026-11-29).
globalThis.G = {
    monsters: { rudolph: { name: "Reindeer", hp: 4000000, xp: 4000000, attack: 80, damage_type: "magical", frequency: 1, range: 20, speed: 24,
        cooperative: true, passive: true, stationary: true, rescue: { start: 0.08, drain: 0.00025, floor: 0.03 } },
        snowman: { name: "Snowman", hp: 1200, attack: 100, damage_type: "physical", frequency: 1, range: 20 } },
    events: {},
};
globalThis.character = { name: "VizPri" };
globalThis.get_nearest_monster = () => null;
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
config.team = Object.assign({}, config.team, { fighters: ["VizPri", "VizWar", "VizMage"] }); // filled from lib/team.js at runtime
config.targeting = config.targeting || {};
const team = [
    { name: "VizPri", ctype: "priest", max_hp: 6870, attack: 900, heal: 900, frequency: 1, damage_type: "magical", speed: 55, range: 160 },
    { name: "VizWar", ctype: "warrior", max_hp: 11897, attack: 1400, frequency: 1.5, damage_type: "physical", speed: 55, range: 30 },
    { name: "VizMage", ctype: "mage", max_hp: 5028, attack: 1800, frequency: 1.2, damage_type: "magical", speed: 55, range: 120 },
];
const util = { log: () => {}, teamLevel: () => 72, hitMultiplier: () => 1, hitFactor: () => 1, defenseVs: () => 0, damageMultiplier: () => 1 };
const evs = { paused: {}, verdicts: {}, skippedForLevel: {}, soloSeen: {} };
require(path.join(root, "bot", "encounters", "boss-check.js"))(evs, {
    config, util, party: { inParty: () => true, isMember: false },
    teamStats: { teamStats: () => team, reports: {} },
});

check(config.events.policy.rudolph === "always", "config: the Reindeer is an \"always\" event");
const fresh = evs.assessBoss("rudolph", null, { hp: 120000, max_hp: 4000000 });
check(fresh.ok && /rescue/.test(fresh.why), "the frozen Reindeer at 3 % looks doable: " + fresh.why);
const almost = evs.assessBoss("rudolph", null, { hp: 3900000, max_hp: 4000000 });
check(almost.ok && almost.minutes < fresh.minutes / 10, "nearly rescued: a fraction of the time (" + almost.minutes.toFixed(1) + " vs " + fresh.minutes.toFixed(1) + " min)");
const unseen = evs.assessBoss("rudolph", null, null);
check(unseen.ok && Math.abs(unseen.minutes - fresh.minutes * (4000000 * 0.92) / 3880000) < 0.5, "not in sight: from its rescue start (8 %) - ~" + unseen.minutes.toFixed(1) + " min");
check(evs.policy("rudolph") === "always", "policy: always (team level 72)");
const snow = evs.assessBoss("snowman", null, { hp: 855, max_hp: 1200 });
check(snow.ok && !/rescue/.test(snow.why), "a normal boss keeps its kill time (" + snow.why + ")");

globalThis.server = { status: { rudolph: { live: true, map: "winterland", x: 1175, y: -1562, hp: 120000, max_hp: 4000000 }, snowman: { live: true, map: "winterland", x: 1211, y: -1180, hp: 855, max_hp: 1200 } } };
const order = evs.liveEntries().map(e => e.name);
check(order.join() === "snowman,rudolph", "both live: the Snowman first, the rescue behind it (" + order.join() + ")");
server.status.rudolph.live = false;
check(evs.liveEntries().map(e => e.name).join() === "snowman", "rescued (live false): not listed");

server.status.grinch = { live: true, map: "level2s", x: 30, y: 500, hp: 23550810, max_hp: 24000000, target: "homelander" };
G.monsters.grinch = { name: "Grinch", hp: 24000000, attack: 9, damage_type: "magical", frequency: 0.5, range: 120, cooperative: true, passive: true };
check(!evs.liveEntries().some(e => e.name === "grinch"), "Grinch live on level2s: no live event (no travel)");
check(config.events.engage.includes("grinch") && config.events.policy.grinch === "always", "Grinch: engaged when met (engage list, policy always)");
const gr = evs.assessBoss("grinch", null, { hp: 23550810, max_hp: 24000000 });
check(gr.ok, "Grinch looks doable (no time limit): " + gr.why);

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
