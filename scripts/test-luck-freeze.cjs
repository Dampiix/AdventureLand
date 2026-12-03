// Tests for v1.240.82 (player report 2026-12-02, the walking measurement): the farm target flipped Scorpions <-> Squigtoads
// and Scorpions <-> Bats every few minutes - the leader judged the spots while the priest wore its luck swap gear (ATK 256
// instead of 895), and the guide rated everything with those stats. While the luck gear is on (gear/luck-swap.js sets
// parent.__botLuckUntil) the farm choice keeps its target; a change says why.
// Run: node scripts/test-luck-freeze.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

let NOW = 1e12;
Date.now = () => NOW;
globalThis.character = { name: "VizPri" };
globalThis.parent = {};
globalThis.G = { monsters: { gscorpion: { xp: 48000 }, squigtoad: { xp: 32000 } }, maps: { desertland: { monsters: [{ type: "gscorpion", count: 6 }] }, main: { monsters: [{ type: "squigtoad", count: 2 }] } } };
// the guide's routes: the Scorpions' cycle depends on our stats now
let scorpCycle = 41.6;
globalThis.get_progression = () => ({ routes: [
    { monster: "gscorpion", map: "desertland", cycle: scorpCycle, safe: false },
    { monster: "squigtoad", map: "main", cycle: 60, safe: true },
] });
const logs = [];
const tgt = {
    crowdedUntil: {}, reports: {}, objectedSince: {}, walkableSeen: {}, nextPickAt: 0,
    shareSafe() {}, clock() {}, recentDeath: () => false, allSpotsTaken: () => false, soloRouteSafe: () => false, harmless: () => false,
    provenByUs: () => true, rageSpawnObjection: () => null, teamModelOn: () => true, teamVerdict: () => ({ ok: true }),
    ownSafe: () => ({ listed: new Set(["gscorpion", "squigtoad"]), safe: new Set(["squigtoad"]), sure: new Set() }), cavalryPlan: () => null,
};
const config = { targeting: { refreshMs: 300000, fallback: "goo", objectionGraceMs: 300000 }, characters: {}, events: {} };
require(path.join(root, "bot", "farming", "farm-choice.js"))(tgt, {
    config, util: { log: (t, m) => logs.push(m), errReason: (e) => String(e && e.stack || e), tooSpiky: () => false },
    party: { leaderInfo: () => null, enabled: false, isMember: false, detached: () => false, inParty: () => true },
    cave: { active: () => false }, events: { current: () => null }, hunts: null, drops: null,
});

let f = tgt.currentFarm();
check(f.monster === "gscorpion", "normal stats: the Scorpions (48000 / 41.6 s = 1154 XP/s beat 533)");
// the priest's luck swap: the guide now rates the Scorpions with luck-gear stats
scorpCycle = 140;
tgt.nextPickAt = 0;
parent.__botLuckUntil = NOW + 8000;
f = tgt.currentFarm();
check(f.monster === "gscorpion" && tgt.nextPickAt === 0, "luck gear on: no new choice - the Scorpions stay (the guide would say 343 XP/s now)");
check(tgt.luckGearOn(), "luckGearOn while parent.__botLuckUntil is ahead");
NOW += 9000;
f = tgt.currentFarm();
check(f.monster === "squigtoad", "without the freeze (the stats really are that bad): the guide's choice changes");
check(/farm target: squigtoad \(guide, team model\) - was gscorpion; guide XP\/s squigtoad 533, gscorpion 343/.test(logs[logs.length - 1]), "the change says why (" + logs[logs.length - 1] + ")");
check(f.why === "guide XP/s 533", "v1.240.86: the target carries its standing reason for the web app (" + f.why + ")");
// events are never held
tgt.farm = { monster: "phoenix", kind: "event", source: "event phoenix" };
parent.__botLuckUntil = NOW + 8000;
check(!tgt.luckGearOn() || tgt.currentFarm().source === "event phoenix", "an event target is not held by the freeze (events come from bot_events)");

// v1.240.83: a drop target's change says why too (the drop value against the XP spot)
{
    const t2 = Object.assign({}, tgt, { farm: { monster: "gscorpion", kind: "guide", source: "guide, team model" }, nextPickAt: 0, crowdedUntil: {} });
    parent.__botLuckUntil = 0;
    require(path.join(root, "bot", "farming", "farm-choice.js"))(t2, {
        config, util: { log: (t, m) => logs.push(m), errReason: String, tooSpiky: () => false },
        party: { leaderInfo: () => null, enabled: false, isMember: false, detached: () => false, inParty: () => true },
        cave: { active: () => false }, events: { current: () => null }, hunts: null,
        drops: { target: () => ({ monster: "bat", kind: "drop", source: "drop bwing", why: "value bat 3.1%/h vs XP spot 2.4%/h (needs x1.2)" }) },
    });
    t2.currentFarm();
    check(String(logs[logs.length - 1]).includes("farm target: bat (drop bwing) - was gscorpion; value bat 3.1%/h vs XP spot 2.4%/h (needs x1.2)"), "a drop target names the old one and the values (" + logs[logs.length - 1] + ")");
}

// v1.240.86: a config list names the entries it skipped and why
{
    const t3 = Object.assign({}, tgt, { farm: null, nextPickAt: 0, crowdedUntil: { gscorpion: NOW + 60000 } });
    parent.__botLuckUntil = 0;
    require(path.join(root, "bot", "farming", "farm-choice.js"))(t3, {
        config: Object.assign({}, config, { targeting: Object.assign({}, config.targeting, { farm: ["gscorpion", "squigtoad"] }) }),
        util: { log: (t, m) => logs.push(m), errReason: String, tooSpiky: () => false },
        party: { leaderInfo: () => null, enabled: false, isMember: false, detached: () => false, inParty: () => true },
        cave: { active: () => false }, events: { current: () => null }, hunts: null, drops: null,
    });
    const f3 = t3.currentFarm();
    check(f3.monster === "squigtoad" && f3.why === "skipped gscorpion (crowded)", "a config list's pick says what it skipped (" + JSON.stringify(f3) + ")");
}

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
