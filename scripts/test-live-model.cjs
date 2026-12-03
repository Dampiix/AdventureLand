// Tests for v1.240.71 (docs/headless/WEBAPP.md phase E): bot/caracal/live-model.js - the leader's team view of every
// reachable monster for the web app: the bot's own safety check, kills / XP / gold per hour from the checked model.
// Run: node scripts/test-live-model.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.character = { name: "VizPri", goldm: 1.5, attack: 100, frequency: 1 };
globalThis.G = {
    monsters: {
        gscorpion: { hp: 32000, xp: 48000 },
        dryad: { hp: 80000, xp: 60000, abilities: { mtangle: {} } },
        goo: { hp: 100, xp: 100 },
        cryptbat: { hp: 500, xp: 500 },
        phoenix: { hp: 160000, xp: 180000 },
        squigtoad: { hp: 9600, xp: 32000, respawn: 120 },
    },
    maps: {
        desertland: { monsters: [{ type: "gscorpion", count: 6 }] },
        mforest: { monsters: [{ type: "dryad", count: 6 }] },
        main: { monsters: [{ type: "goo", count: 9 }, { type: "squigtoad", count: 2 }] },
        old_main: { ignore: true, monsters: [{ type: "goo", count: 10 }] },
        crypt: { instance: true, monsters: [{ type: "cryptbat", count: 4 }] },
    },
    base_gold: { gscorpion: { desertland: 1661 }, goo: { main: 2, old_main: 500 } },
};
const store = { "bot_farm_experience:VizPri": { gscorpion: { ms: 3600000, at: 1 } } };
globalThis.get = (k) => (k in store ? store[k] : null);
const util = { log: () => {}, errReason: (e) => String(e && e.message || e), combatStats: () => ({ attack: 100, frequency: 1 }) };
const targeting = {
    teamVerdict: (m) => (G.monsters[m].abilities ? { ok: false, why: "abilities: mtangle" } : { ok: true }),
    whyUnsafe: (m) => (m === "goo" ? "every goo spot taken or too strong" : null),
};
const teamStats = { teamStats: () => [{ attack: 1500, frequency: 1.2 }, { attack: 1400, frequency: 1.1 }, { attack: 900, frequency: 1.1 }] }; // 1800 + 1540 + 990 = 4330
const createLiveModel = require(path.join(root, "bot", "caracal", "live-model.js"));
const out = createLiveModel({}, util, { targeting: () => targeting, teamStats: () => teamStats }).build();
const g = out.monsters.gscorpion;

check(out.leader === "VizPri" && out.teamDps === 4330 && out.goldm === 1.5 && out.baseGoldKnown, "team dps from the team's stats (attack x frequency), the leader's gold bonus");
check(!out.monsters.phoenix && !out.monsters.cryptbat, "monsters without a reachable spawn (instance, none) are left out");
const sq = out.monsters.squigtoad;
check(sq.killsPerHour === 60 && sq.respawnLimited && sq.xpPerHour === 60 * 32000, "v1.240.81: 2 Squigtoads, 120 s respawn - at most 60 kills/h, marked respawn-limited (" + sq.killsPerHour + ")");
check(!out.monsters.gscorpion.respawnLimited, "a spot with respawns left over (no respawn in the data): not respawn-limited");
const kills = 3600 / (32000 / 4330 + 1.5);
check(Math.abs(g.killsPerHour - Math.round(kills)) <= 1 && g.killsPerHour > 400 && g.killsPerHour < 420, "kills/h = 3600 / (HP / team dps + 1.5 s) (" + g.killsPerHour + ")");
check(g.goldPerKill === Math.round((1 + 1.04 * 1661) * 1.412 * 1.5 * 0.9), "gold per kill: (1 + 1.04 x base gold) x 1.412 x gold bonus x 0.9 (" + g.goldPerKill + ")");
check(g.goldPerHour === Math.round(kills * (1 + 1.04 * 1661) * 1.412 * 1.5 * 0.9) && g.xpPerHour === Math.round(kills * 48000), "gold/h and XP/h from it");
check(g.ok === true && g.why === null && g.map === "desertland" && g.baseGold === 1661 && g.farmedMs === 3600000, "a safe spot: its map, base gold, the hour the team farmed it");
check(out.monsters.dryad.ok === false && out.monsters.dryad.why === "abilities: mtangle" && out.monsters.dryad.abilities.join() === "mtangle" && out.monsters.dryad.goldPerHour === null,
    "the bot's own check says no (abilities); no base gold known: no gold/h");
check(out.monsters.goo.ok === false && /spot taken/.test(out.monsters.goo.why) && out.monsters.goo.map === "main" && out.monsters.goo.baseGold === 2,
    "an objection (spots taken) counts too; the hidden map's base gold is not used");
check(out.monsters.goo.walkLimited === true && g.walkLimited === false, "a monster killed faster than the walk to the next one (goo): walking-limited; gscorpion: damage-limited");
const noTeam = createLiveModel({}, util, { targeting: () => targeting, teamStats: () => null }).build();
check(noTeam.teamDps === 100, "no team stats yet: the leader's own");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
