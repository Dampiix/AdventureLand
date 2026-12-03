// Tests for v1.240.106 (player decision 2026-12-03): lowest HP first, for every fighter - after Absorb Sins the nearly
// dead monster on the priest lived on while the others hit fresh ones. The attacker with the fewest HP (one in range
// first), the current target left for one with clearly fewer HP (switchShare), free ones by HP then distance.
// Run: node scripts/test-lowest-hp.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const g = globalThis;
g.character = { name: "VizWar", ctype: "warrior", real_x: 0, real_y: 0, x: 0, y: 0, map: "main" };
const CONFIG = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
CONFIG.targeting.lowestHp = { switchShare: 0.1 };
g.get = () => null; g.set = () => {};
g.G = { monsters: { bigbird: { hp: 32000 }, grinch: { cooperative: true } } };
let world = { all: {}, current: null, range: {} };
g.parent = { get entities() { return world.all; } };
g.get_targeted_monster = () => world.current;
g.get_nearest_monster = () => null;
g.get_monster = (id) => world.all[id] || null;
g.is_in_range = (m) => world.range[m.id] !== false;
const dist = (m) => Math.hypot(m.real_x, m.real_y);
const util = { log: () => {}, errReason: String, tooSpiky: () => false, foreignOnlyBlocks: () => false, distanceTo: (m) => dist(m), wouldScare: () => false, status: () => {}, xy: (m) => ({ x: m.real_x, y: m.real_y }) };
const tgt = { skipDoomed: (m) => !!m.doomed, checkOccupied: () => {}, isCoop: () => false, aggressive: () => false, mobGuard: () => false, holdBoss: () => false,
    spotGate: () => false, liveSafe: () => true, inOccupied: () => false, rageBlocks: () => false, zoneAt: () => null };
require(path.join(root, "bot", "farming", "target-pick.js"))(tgt, { config: CONFIG, util, cave: { mayFight: () => true },
    party: { isMember: false, enabled: true, memberNames: () => ["VizPri", "VizMage"], inParty: () => true, leaderInfo: () => null, detached: () => false, nearLeader: () => true } });
tgt.rareTarget = () => null;
const hawk = (id, hp, target, x) => ({ id, type: "monster", mtype: "bigbird", visible: true, dead: false, hp, max_hp: 32000, target: target || null, real_x: x || 50, real_y: 0 });
const farm = { monster: "bigbird", kind: "config", source: "config" };
const set = (list, current, range) => { world = { all: {}, current: current || null, range: range || {} }; list.forEach((m) => { world.all[m.id] = m; }); };

// after Absorb Sins: three on the priest, one nearly dead
const a = hawk("a", 30000, "VizPri", 40), b = hawk("b", 2000, "VizPri", 90), c = hawk("c", 25000, "VizPri", 30);
set([a, b, c], a);
check(tgt.pickInner(farm) === b, "the nearly dead one on the priest is taken over our current full one");
set([a, b, c], b);
check(tgt.pickInner(farm) === b, "and kept");
// nearly equal: no switching back and forth
const d = hawk("d", 28000, "VizPri", 60);
set([a, d], a);
check(tgt.pickInner(farm) === a, "28k vs 30k: less than 10 % - the current one stays");
// out of range: one in range first
set([a, b], a, { b: false });
check(tgt.pickInner(farm) === a, "the low one is out of our range, the current one in it: no walk off");
set([b, c], null, { b: false });
check(tgt.nearestPartyAttacker() === c, "no current target: the lowest in range before a lower one out of range");
set([b, c], null, { b: false, c: false });
check(tgt.nearestPartyAttacker() === b, "none in range: the lowest of all");
// the one the damage in the air kills is left
const e = hawk("e", 500, "VizPri", 20); e.doomed = true;
set([a, b, e], a);
check(tgt.pickInner(farm) === b, "the one already dying to damage in the air is left, the next lowest taken");
// free ones: fewest HP, then the nearest
const f1 = hawk("f1", 32000, null, 30), f2 = hawk("f2", 12000, null, 200), f3 = hawk("f3", 32000, null, 20);
set([f1, f2, f3]);
check(tgt.nearestSafe("bigbird") === f2, "free ones: the damaged one before the nearest full one");
set([f1, f3]);
check(tgt.nearestSafe("bigbird") === f3, "all full: the nearest");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
