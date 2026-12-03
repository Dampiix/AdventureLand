// Test for v1.240.45 (player report 2026-11-29): the team kept healing the Reindeer while the Grinch (the event) stood
// next to it - the current target is kept until it dies, and the Reindeer never dies. Now the event's boss in sight goes
// before a current target of another kind that attacks nobody; a current target on one of us stays.
// Run: node scripts/test-event-switch.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const g = globalThis;
g.character = { name: "VizWar", ctype: "warrior", target: null, real_x: 1175, real_y: -1500 };
const CONFIG = require(path.join(root, "bot", "config.js"));
g.get = () => null; g.set = () => {};
g.parent = { entities: {} };
g.G = { monsters: { rudolph: { cooperative: true, passive: true }, grinch: { cooperative: true, passive: true }, bat: {}, mvampire: { cooperative: false } } };
const util = { log: () => {}, errReason: (e) => String(e), tooSpiky: () => false, foreignOnlyBlocks: () => false, distanceTo: () => 100, wouldScare: () => false, status: () => {} };
const mon = (id, mtype, target) => ({ id, type: "monster", mtype, visible: true, dead: false, hp: 1000, target: target || null });
let world = {};
g.get_targeted_monster = () => world.current || null;
g.get_nearest_monster = (o) => Object.values(world.all || {}).find((m) => m.mtype === o.type) || null;
g.get_monster = (id) => (world.all || {})[id] || null;
g.is_in_range = () => true;
const tgt = { skipDoomed: () => false, checkOccupied: () => {}, isCoop: (t) => !!(G.monsters[t.mtype] || {}).cooperative, aggressive: () => false,
    mobGuard: () => false, holdBoss: () => false, spotGate: () => false };
require(path.join(root, "bot", "farming", "target-pick.js"))(tgt, { config: CONFIG, util, cave: { mayFight: () => true },
    party: { isMember: false, enabled: true, memberNames: () => ["VizPri", "VizMage"], inParty: (n) => ["VizPri", "VizMage"].includes(n), leaderInfo: () => null, detached: () => false } });
tgt.rareTarget = () => null;

const rudolph = mon("r1", "rudolph"), grinch = mon("g1", "grinch", "HolyStone");
const grinchEvent = { monster: "grinch", kind: "event", source: "event grinch" };
world = { current: rudolph, all: { r1: rudolph } };
check(tgt.pickInner(grinchEvent) === rudolph, "event Grinch, Grinch not in sight: stays on the Reindeer");
world = { current: rudolph, all: { r1: rudolph, g1: grinch } };
check(tgt.pickInner(grinchEvent) === grinch, "the Grinch in sight: switches from the Reindeer to the Grinch");
check(tgt.pickInner({ monster: "rudolph", kind: "event", source: "event rudolph" }) === rudolph, "event Reindeer: the Reindeer stays");
const bat = mon("b1", "bat", "VizPri"), drac = mon("d1", "mvampire", "VizWar");
world = { current: bat, all: { b1: bat, d1: drac } };
check(tgt.pickInner({ monster: "mvampire", kind: "event", source: "event mvampire" }) === bat, "a bat on the priest during Dracul: stays the target (adds first, as before)");
world = { current: rudolph, all: { r1: rudolph, g1: grinch } };
check(tgt.pickInner({ monster: "booboo", kind: "guide", source: "guide" }) === rudolph, "no event farm: the current target stays");
// ---- v1.240.46: the Grinch (events.targetFirst) before everything while in sight ----
const booboo = mon("bb1", "booboo", "VizPri");
G.monsters.booboo = {};
g.parent.entities = {};
world = { current: booboo, all: { bb1: booboo, g1: grinch } };
check(CONFIG.events.targetFirst.includes("grinch"), "config: the Grinch is targeted first");
check(tgt.pick({ monster: "booboo", kind: "guide", source: "guide" }) === grinch, "farming Boo Boos, one on the priest, the Grinch in sight: the Grinch");
world = { current: drac, all: { d1: drac, b1: bat, g1: grinch } };
check(tgt.pick({ monster: "mvampire", kind: "event", source: "event mvampire" }) === grinch, "fighting Dracul (and a bat on the priest): the Grinch first");
world = { current: booboo, all: { bb1: booboo } };
check(tgt.pick({ monster: "booboo", kind: "guide", source: "guide" }) === booboo, "the Grinch gone: back to the Boo Boo");
world = { current: booboo, all: { bb1: booboo, g1: grinch } };
check(tgt.pick({ monster: null, any: true, cave: true, kind: "manual", source: "cave" }) !== grinch, "manual rules (cave): no Grinch rule");
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
