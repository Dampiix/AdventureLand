// Tests for v1.240.96 (player decision 2026-12-03): in a party the healers' healing counts in the warrior's Agitate check
// - the real safety modules and the real Hawk and scorpion data, with the warrior's and the priest's live stats.
// Run: node scripts/test-agitate-healing.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
const g = globalThis;
new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();

let NOW = 1e12;
Date.now = () => NOW;
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
g.BOT_CONFIG = config;
g.get = () => null; g.set = () => {}; g.game_log = () => {}; g.set_message = () => {};
g.character = { name: "VizWar", ctype: "warrior", level: 75, hp: 12557, max_hp: 12557, mp: 1505, max_mp: 1505, attack: 1646, frequency: 1.128, armor: 396, resistance: 212,
    range: 38, speed: 75, courage: 16, mcourage: 2, pcourage: 2, lifesteal: 0, mp_cost: 0, mp_regen: 0, x: 1300, y: 250, real_x: 1300, real_y: 250, map: "main", s: {}, items: [], slots: {} };
let pri = null;
g.get_player = (n) => (n === "VizPri" ? pri : null);
g.parent = { entities: {}, distance: (a, b) => Math.hypot(a.real_x - b.real_x, a.real_y - b.real_y) };
const util = require(path.join(root, "bot", "lib", "util.js"));
const stats = [{ name: "VizWar", heal: 0 }, { name: "VizPri", heal: 2127, frequency: 1.116, range: 206 }, { name: "VizMage", heal: 0 }];
const party = { enabled: true, isMember: true, detached: () => false, memberNames: () => ["VizPri", "VizWar", "VizMage"], inParty: () => true, nearLeader: () => true };

const tgt = {};
const deps = { config, util, party, teamStats: { teamStats: () => stats }, events: {}, bus: { get() {}, provide() {} } };
["live-safety.js", "team-safety.js"].forEach((f) => require(path.join(root, "bot", "safety", f))(tgt, deps));
const priest = (extra) => Object.assign({ name: "VizPri", ctype: "priest", rip: false, range: 206, mp: 5000, max_mp: 5785, real_x: 1400, real_y: 250, x: 1400, y: 250 }, extra || {});

// the healing in reach
pri = priest();
const full = 2127 * 1.116;
check(Math.abs(tgt.healingOnMe(1, 0.25) - full) < 1, "priest in reach: " + Math.round(tgt.healingOnMe(1, 0.25)) + " healed/s");
check(Math.abs(tgt.healingOnMe(0.8) - full * 0.8) < 1, "the escape check's share (0.8) as before");
pri = priest({ rip: true });
check(tgt.healingOnMe(1, 0.25) === 0, "a dead priest: nothing");
pri = priest({ real_x: 1700, x: 1700 });
check(tgt.healingOnMe(1, 0.25) === 0, "out of her range: nothing");
pri = null;
check(tgt.healingOnMe(1, 0.25) === 0, "not in sight: nothing");
pri = priest({ mp: 1000 });
check(tgt.healingOnMe(1, 0.25) === 0 && tgt.healingOnMe(0.8) > 0, "below 25 % MP: nothing for Agitate, the escape check still counts her");
pri = priest({ mp: undefined });
check(tgt.healingOnMe(1, 0.25) > 0, "MP unknown: counted");

// the warrior's count
const game = { me: () => g.character, data: () => G, entities: () => g.parent.entities, storageGet: () => null, storageSet() {}, path: () => null };
const mk = (over) => {
    const w = { pack: {}, onMe: () => [] };
    const c = JSON.parse(JSON.stringify(config));
    Object.assign(c.classes.warrior.agitate, over || {});
    require(path.join(root, "bot", "classes", "warrior", "agitate-mode.js"))(w, { game, util, config: c, party, gear: {}, targeting: { packVerdict: tgt.packVerdict, healingOnMe: tgt.healingOnMe, currentFarm: () => ({ monster: "bigbird" }) } });
    return w;
};
pri = priest();
let w = mk({ healShare: 0 });
const alone = w.safeLimit("bigbird");
w = mk();
const withPri = w.safeLimit("bigbird");
check(alone <= 2 && withPri >= 4, "Hawks at once: " + alone + " with potions only, " + withPri + " with the priest");
pri = priest({ rip: true });
check(w.safeLimit("bigbird") === alone, "the priest dies: the old limit at once, not after the 10 s cache");
pri = priest();
check(w.safeLimit("bigbird") === withPri, "she is back: at once too");
party.enabled = false;
check(w.safeLimit("bigbird") === alone, "solo: potions only");
party.enabled = true;
// v1.240.97: other kinds only from the farm target's spot
w.auto.type = "bigbird";
check(!w.sharesSpot("scorpion") && !w.sharesSpot("spider") && !w.kindOk("scorpion"), "at the Hawks: scorpions and spiders have their own spot - not pulled along");
g.character.map = "halloween"; w.auto.type = "osnake";
check(w.sharesSpot("snake"), "the snakes among the O-Snakes still come along");
g.character.map = "main"; w.auto.type = "bigbird";
check(w.sharesSpot("goldenbat"), "a kind without a spawn on the map: as before");
const giant = Object.assign({}, G.monsters.bigbird, { attack: 4000 });
G.monsters.bigbird = giant;
w = mk();
check(w.safeLimit("bigbird") <= 1, "ten times the hit: still no pull, the healing does not cover the burst (" + w.safeLimit("bigbird") + ")");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
