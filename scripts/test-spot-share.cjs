// Tests for v1.240.73 (player report 2026-12-01): a spot another player farms. A free spot of the same monster left ->
// we go there at once (rule A); on the last spot we stay only while our kills reach stayIfKills of what the team kills
// alone (rule B), not because a bat or two stayed in reach.
// Run: node scripts/test-spot-share.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

let NOW = 1e12;
Date.now = () => NOW;
globalThis.get = () => null;
globalThis.set = () => true;
globalThis.character = { name: "VizPri", map: "cave", real_x: 1202, real_y: -782, attack: 1000, frequency: 1 };
globalThis.parent = { entities: {}, __botKills: [] };
globalThis.G = {
    monsters: { bat: { hp: 9600, respawn: 12 }, gscorpion: { hp: 36000, respawn: 12 }, rudolph: { hp: 4000000, respawn: 3600, cooperative: true },
        slowboss: { hp: 500000, respawn: 1200 } },
    maps: {
        cave: { monsters: [
            { type: "bat", count: 8, boundary: [1018, -940, 1385, -624] }, // the spot we stand on: 1202,-782
            { type: "bat", count: 7, boundary: [182, -1282, 465, -932] },
        ] },
        desertland: { monsters: [{ type: "gscorpion", count: 5, boundary: [300, -1500, 500, -1300] }] },
        winterland: { monsters: [{ type: "rudolph", count: 1, boundary: [1175, -1562, 1175, -1562] }, { type: "slowboss", count: 1, boundary: [100, 100, 100, 100] }] },
    },
};
function fresh(rel) {
    Object.keys(require.cache).filter(k => /[\\/]bot[\\/]/.test(k)).forEach(k => delete require.cache[k]);
    return require(path.join(root, "bot", rel));
}
const logs = [];
const util = { xy: p => ({ x: p.real_x !== undefined ? p.real_x : p.x, y: p.real_y !== undefined ? p.real_y : p.y }), log: (t, m) => logs.push(m) };
const cfg = { occupiedBy: 1, occupiedRadius: 300, occupiedAfterMs: 20000, occupiedForMs: 3600000, occupiedFreeMs: 30000,
    stayIfKills: 0.5, shareWindowMs: 180000, shareMinMs: 120000 };
const ours = { VizPri: {}, VizWar: {}, VizMage: {} };
function setup() {
    const tgt = { occupiedUntil: {}, strongSpotUntil: {}, crowdedUntil: {}, strongSpots: {}, crowdHistory: {}, emptySince: {}, strangerSince: {},
        sharedLogged: "", busyLog: [], cavPlan: null, noneSeen: {} };
    // the team: 3 x 1000 dps -> a bat (9600 HP) in 3.2 s + 1.5 s = 766/h, below the 8-bat respawn cap (2400/h)
    fresh("farming/spots-taken.js")(tgt, { config: { targeting: cfg, cavalry: {}, characters: ours }, util,
        teamStats: { teamStats: () => [{ attack: 1000, frequency: 1 }, { attack: 1000, frequency: 1 }, { attack: 1000, frequency: 1 }] } });
    return tgt;
}
function rogue(x, y) { parent.entities = { k: { type: "character", name: "KiroDagger", ctype: "rogue", real_x: x, real_y: y } }; }
// stand on the spot for ms, a search sample every second; kills: how many of them were ours (every second one is the rogue's)
function farm(tgt, ms, ourKills) {
    const start = NOW, every = ourKills ? ms / ourKills : Infinity;
    let next = start + every / 2;
    for (let t = 0; t < ms; t += 1000) {
        NOW = start + t;
        tgt.reportSearch(true);
        if (NOW >= next) { parent.__botKills.push({ t: NOW, target: "VizWar", mtype: "bat" }); next += every; }
        parent.__botKills.push({ t: NOW, target: "KiroDagger", mtype: "bat" });
    }
    NOW = start + ms;
}

// A: KiroDagger on the 8-bat spot, the 7-bat spot is free -> taken after 20 s, no sharing test, the free one next
let tgt = setup();
tgt.farm = { monster: "bat", map: "cave", source: "drop bwing" };
check(tgt.spotFor("bat", "cave").x === 1202, "the 8-bat spot first");
rogue(1150, -790);
tgt.checkOccupied();
NOW += 21000;
tgt.checkOccupied();
check(tgt.occupiedUntil["cave:1202:-782"] > NOW, "rule A: taken after 20 s although we have targets - a free bat spot is left");
check(/a free bat spot is left \(cave 324,-1107, 7\)/.test(logs[logs.length - 1]), "the log names the free spot (" + logs[logs.length - 1] + ")");
check(tgt.spotFor("bat", "cave").x === 324, "the next walk goes to the 7-bat spot");

// B: the rogue on the last free spot (the 8-bat one taken) - we stay only with enough kills
tgt = setup();
tgt.farm = { monster: "bat", map: "cave", source: "drop bwing" };
tgt.occupiedUntil["cave:324:-1107"] = NOW + 3600000; // another player on the 7-bat spot
tgt.spotFor("bat", "cave");
parent.__botKills = [];
rogue(1150, -790);
tgt.checkOccupied();
farm(tgt, 60000, 5);
tgt.checkOccupied();
check(!(tgt.occupiedUntil["cave:1202:-782"] > NOW), "rule B: under shareMinMs (2 min) on the spot nothing is judged yet");
farm(tgt, 90000, 8); // 150 s, 13 kills = 312/h vs 766/h alone = 41 %
tgt.checkOccupied();
check(tgt.occupiedUntil["cave:1202:-782"] > NOW, "rule B: our kills 41 % of what we make alone (need 50 %) - taken, though we always had a target");
check(/our kills 312\/h over 150 s, 41% of the 766\/h we make alone, need 50%/.test(logs[logs.length - 2]), "the log says why (" + logs[logs.length - 2] + ")");
check(logs[logs.length - 1] === "every bat spot is taken - another farm target" && tgt.crowdedUntil.bat > NOW, "every bat spot taken now: bats skipped, another farm target");

// B: enough kills -> we stay (the 2026-11-21 case: a lone bot on the giant scorpions left plenty for us)
tgt = setup();
tgt.farm = { monster: "bat", map: "cave", source: "drop bwing" };
tgt.occupiedUntil["cave:324:-1107"] = NOW + 3600000;
tgt.spotFor("bat", "cave");
parent.__botKills = [];
rogue(1150, -790);
tgt.checkOccupied();
farm(tgt, 150000, 24); // 576/h = 75 %
tgt.checkOccupied();
check(!(tgt.occupiedUntil["cave:1202:-782"] > NOW), "rule B: our kills 75 % - we stay");
check(/shared with KiroDagger - staying, our kills 576\/h are 75% of the 766\/h we make alone/.test(logs[logs.length - 1]), "the stay log (" + logs[logs.length - 1] + ")");

// the expected rate is capped by the spot's respawns: 5 giant scorpions x 3600 / 12 s = 1500/h; a strong team (90k dps) is not 2000+/h
parent.__botKills = [{ t: NOW - 70000, target: "VizWar", mtype: "bat" }, { t: NOW - 1000, target: "VizWar", mtype: "bat" }, { t: NOW - 500, target: "VizWar", mtype: "bee" },
    { t: NOW - 400, target: "KiroDagger", mtype: "bat" }];
const strong = fresh("farming/spots-taken.js");
const t2 = { occupiedUntil: {}, strongSpotUntil: {}, busyLog: [[NOW - 60000, true]] };
strong(t2, { config: { targeting: cfg, cavalry: {}, characters: ours }, util, teamStats: { teamStats: () => [{ attack: 90000, frequency: 1 }] } });
check(t2.killRate({ map: "desertland", x: 400, y: -1400, type: "gscorpion", count: 5 }).expected === 1500, "expected kills capped by respawns: 5 x 3600 / 12 s = 1500/h");
check(t2.killRate({ map: "cave", x: 1202, y: -782, type: "bat", count: 8 }).kills === 1, "our kills only: the spot's monster, since we arrived, not the other player's");

// v1.240.79 (player report 2026-12-02): the Reindeer event - cooperative, 8 players on it, our kills 0/h - is never judged
function strangers(x, y) {
    parent.entities = {};
    ["PriSos", "Pri2Sos", "RogSos", "Beglitank", "earthMag", "Begliado", "BegHeal", "Inlee"].forEach((n, i) => { parent.entities[n] = { type: "character", name: n, ctype: "priest", real_x: x + i, real_y: y }; });
}
parent.__botKills = [];
character.map = "winterland"; character.real_x = 1175; character.real_y = -1562;
tgt = setup();
tgt.farm = { monster: "rudolph", dest: "rudolph", source: "event rudolph" };
tgt.spotFor("rudolph", "winterland");
strangers(1150, -1560);
tgt.checkOccupied(); farm(tgt, 150000, 0); tgt.checkOccupied();
check(!(tgt.occupiedUntil["winterland:1175:-1562"] > NOW) && !(tgt.crowdedUntil.rudolph > NOW), "the Reindeer event with 8 players on it: never marked taken (event, cooperative)");
tgt = setup();
tgt.farm = { monster: "rudolph", source: "guide" };
tgt.spotFor("rudolph", "winterland");
tgt.checkOccupied(); farm(tgt, 150000, 0); tgt.checkOccupied();
check(!(tgt.occupiedUntil["winterland:1175:-1562"] > NOW), "the Reindeer as a farm target (no event): cooperative - others help, never taken");
tgt = setup();
tgt.farm = { monster: "slowboss", source: "guide" };
tgt.spotFor("slowboss", "winterland");
strangers(100, 100);
character.real_x = 100; character.real_y = 100;
tgt.checkOccupied(); farm(tgt, 150000, 0); tgt.checkOccupied();
check(!(tgt.occupiedUntil["winterland:100:100"] > NOW), "one spawn every 20 min: less than one kill in the 3-min window - no rate to judge, not taken");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
