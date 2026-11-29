// Tests for v1.240.36 (player report 2026-11-29, Boo Boos in Spooky Town): mage and warrior waited at the map entrance
// in front of the rage zone for the priest; the priest waited for the mage before every map change on the way, and the
// mage never pulled it ("not at the booboo spot yet").
//   A: team/formation.js waitForTeam - the leader does not wait for a member already on the spot's map.
//   B: classes/mage/team-port.js - a stop in front of the goal's rage zone (rage-walls rageHold) counts as there.
// Run: node scripts/test-rage-edge-port.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

// ---- A: the leader's wait ----------------------------------------------------------------------------------------------
function leader(partyPos, me) {
    globalThis.character = Object.assign({ name: "VizPri", map: "halloween", real_x: -1050, real_y: -1475 }, me || {});
    globalThis.parent = { entities: {} };
    globalThis.get_party = () => partyPos;
    globalThis.get_player = () => null;
    globalThis.is_moving = () => false;
    globalThis.stop = () => {};
    globalThis.smart = { moving: false };
    globalThis.G = { monsters: { booboo: { attack: 300, hp: 6000 } } };
    const logs = [];
    const ftr = { lastFarm: { monster: "booboo", map: "spookytown" }, walks: { stopOnPurpose() {} },
        viaFor: () => ({ map: "halloween", x: -1000, y: -1500 }), goalFor: () => null };
    const config = { party: { waitForTeam: true, waitDistance: 500, waitMaxMs: 45000, spread: { enabled: false } }, team: { fighters: ["VizPri", "VizWar", "VizMage"] } };
    const util = { quiet: (x) => x, log: (t, m) => logs.push(m), status: () => {}, distanceTo: () => 9999, tooSpiky: () => false };
    const party = { enabled: true, isLeader: true, memberNames: () => Object.keys(partyPos) };
    const targeting = { spotFor: () => ({ map: "spookytown", x: 415, y: -700 }) };
    require(path.join(root, "bot", "team", "formation.js"))(ftr, { config, util, party, targeting, events: null, teamStats: null });
    return { ftr, logs };
}
{
    const { ftr, logs } = leader({ VizPri: { map: "halloween", x: -1050, y: -1475 }, VizMage: { map: "spookytown", x: 87, y: -209 }, VizWar: { map: "spookytown", x: 102, y: -209 } });
    check(ftr.waitForTeam() === false && !logs.some(l => /waiting for/.test(l)), "mage and warrior at the Spooky Town entrance (spot's map), the priest in Halloween: no waiting");
}
{
    const { ftr, logs } = leader({ VizPri: { map: "halloween", x: -1050, y: -1475 }, VizMage: { map: "level1", x: 0, y: 0 }, VizWar: { map: "spookytown", x: 102, y: -209 } });
    check(ftr.waitForTeam() === true && logs.some(l => /waiting for VizMage/.test(l)), "the mage behind us (level1): still waited for");
}
{
    // on the spot's map ourselves: the old rules (a member far from us on the same map is waited for)
    const { ftr } = leader({ VizPri: { map: "spookytown", x: 87, y: -209 }, VizMage: { map: "spookytown", x: -700, y: 300 } }, { map: "spookytown", real_x: 87, real_y: -209 });
    check(ftr.waitForTeam() === true, "both on the spot's map, the mage far from us and the spot: waited for as before");
}

// ---- B: the mage's team port at the rage edge -------------------------------------------------------------------------
function mage(opt) {
    const used = [], logs = [];
    const me = { name: "VizMage", map: "spookytown", real_x: 87, real_y: -209, mp: 3000, max_mp: 3000, rip: false };
    const game = {
        me: () => me, data: () => ({ skills: { magiport: { mp: 900 } } }), partyInfo: () => ({ VizMage: { map: "spookytown" }, VizWar: { map: "spookytown", x: 102, y: -209, type: "warrior" }, VizPri: { map: "halloween", x: -1050, y: -1475, type: "priest" } }),
        player: (n) => (n === "VizWar" ? { name: n, real_x: 102, real_y: -209 } : null), nearestMonster: () => null, onCooldown: () => false,
        useSkill: (s, who) => { used.push(who); return Promise.resolve(); },
    };
    const port = require(path.join(root, "bot", "classes", "mage", "team-port.js"))({
        game, log: (t, m) => logs.push(m), errReason: String, distanceTo: (p) => Math.hypot(p.real_x - me.real_x, p.real_y - me.real_y),
        partyEnabled: () => true, members: () => ["VizPri", "VizWar", "VizMage"], teamGoal: () => ({ id: "spot:booboo@1", kind: "spot", name: "booboo", map: "spookytown" }),
        atGoal: () => false, goalLabel: () => "the booboo spot", manual: () => false, searchActive: () => false,
        fighters: () => ["VizPri", "VizWar", "VizMage"], tankClasses: () => ["warrior"], rageHold: opt.hold === undefined ? undefined : () => opt.hold,
    }, {});
    port.tick();
    return { used, logs };
}
{
    const r = mage({ hold: { at: Date.now() - 5000, map: "spookytown", x: 90, y: -205 } });
    check(r.used.join() === "VizPri" && r.logs.some(l => /rage edge/.test(l)), "waiting in front of the rage zone: the priest is pulled (" + r.logs.join(" | ") + ")");
}
{
    const r = mage({ hold: { at: Date.now() - 120000, map: "spookytown", x: 90, y: -205 } });
    check(!r.used.length && r.logs.some(l => /not at the booboo spot yet/.test(l)), "the stop is 2 min old: no pull");
}
{
    const r = mage({ hold: { at: Date.now() - 5000, map: "spookytown", x: 600, y: -205 } });
    check(!r.used.length, "we walked away from where we stopped (500 px): no pull");
}
{
    const r = mage({ hold: null });
    check(!r.used.length && r.logs.some(l => /not at the booboo spot yet/.test(l)), "no stop at a rage edge: waits as before");
}
{
    const r = mage({});
    check(!r.used.length, "a class module without rageHold: as before");
}

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
