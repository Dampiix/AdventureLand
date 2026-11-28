// Test for v1.239.8 (player report 2026-11-27): a cave NPC nobody can attack (the Cave Traveler, cave_npc) kept mage
// and warrior "fighting" forever. (1) In the cave only side "enemy" may be fought; (2) a target whose attacks the
// server refuses 5x in a row (HP unchanged, not cooldown or distance) is left for 5 min.
// Run: node scripts/test-refused-targets.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const g = globalThis;
g.character = { name: "VizWar", ctype: "warrior", target: null };
const CONFIG = require(path.join(root, "bot", "config.js"));
const store = {};
g.get = (k) => (k in store ? store[k] : null);
g.set = (k, v) => { store[k] = v; };
g.parent = { entities: {} };
const realSetInterval = g.setInterval;
g.setInterval = () => 0; // cave.js polls the cave state - not here
const logs = [];
const util = { log: (k, m) => logs.push(m), errReason: (e) => (e && e.reason) || String(e), tooSpiky: () => false, foreignOnlyBlocks: () => false };

// (1) cave.mayFight
const cave = require(path.join(root, "bot", "cave", "cave.js"))({ config: JSON.parse(JSON.stringify(CONFIG)), util, comms: { on: () => {} }, bus: null, party: null });
const m = (mtype, caveInfo) => ({ id: mtype + "1", type: "monster", mtype, dead: false, visible: true, hp: 1200, cave: caveInfo });
check(cave.mayFight(m("cave_npc", { room: "1", side: "neutral", citizen: false })) === false, "Cave Traveler on the neutral side: never a target");
check(cave.mayFight(m("cave_npc", { room: "1", side: "enemy", citizen: false })) === true, "the same NPC turned enemy by an encounter's fight: a target");
check(cave.mayFight(m("cave_bat", { room: "2", side: "enemy", citizen: false })) === true, "a cave bat (enemy): a target");
check(cave.mayFight(m("cave_npc", { room: "1", side: "enemy", citizen: true })) === false, "a citizen: never a target");
check(cave.mayFight(m("bee", undefined)) === true, "outside the cave (no cave field): as before");
check(cave.mayFight(m("cave_darkmage", { side: "enemy" })) === false, "the Dark Mage stays excluded");

// (2) refused attacks
let NOW = 1795770000000;
Date.now = () => NOW;
const tgt = { skipDoomed: () => false };
g.change_target = (t) => { g.character.target = t; };
require(path.join(root, "bot", "farming", "target-pick.js"))(tgt, { config: CONFIG, util, party: { isMember: true, memberNames: () => [], enabled: true } });
const npc = { id: "n1", type: "monster", mtype: "cave_npc", name: "Cave Traveler", visible: true, dead: false, hp: 1200, target: null };
g.character.target = "n1";
for (let i = 0; i < 4; i++) tgt.noteRefused(npc, { reason: "invalid_target" });
check(tgt.isValid(npc) === true, "4 refusals: still a target");
tgt.noteRefused(npc, { reason: "cooldown" });
tgt.noteRefused(npc, { reason: "too_far" });
check(tgt.isValid(npc) === true, "cooldown and distance refusals don't count");
tgt.noteRefused(npc, { reason: "invalid_target" });
check(tgt.isValid(npc) === false && g.character.target === null, "5th refusal: left for now, our target dropped");
check(logs.some((l) => /refused 5x \(invalid_target\) - leaving it for 5 min/.test(l)), "journal line with the reason");
NOW += 5 * 60 * 1000 + 1;
check(tgt.isValid(npc) === true, "after 5 min: a target again");

const mob = { id: "b1", type: "monster", mtype: "bee", visible: true, dead: false, hp: 500, target: null };
for (let i = 0; i < 4; i++) tgt.noteRefused(mob, { reason: "x" });
tgt.noteLanded(mob);
tgt.noteRefused(mob, { reason: "x" });
check(tgt.isValid(mob) === true, "a hit that lands resets the count");
for (let i = 0; i < 4; i++) tgt.noteRefused(mob, { reason: "x" });
mob.hp = 400; // took damage meanwhile (another one's hit): not an unattackable target
tgt.noteRefused(mob, { reason: "x" });
check(tgt.isValid(mob) === true, "HP changed between refusals: the count starts over");

g.setInterval = realSetInterval;
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
