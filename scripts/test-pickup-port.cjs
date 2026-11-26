// Tests for the pickup port (v1.238.16, 2026-11-26): the merchant asks a fighter with Magiport to pull it when a pickup
// trip to it starts (roles/merchant/pickup-port.js) and accepts only that port; the mage casts it
// (classes/mage/pickup-port.js) - not in a boss fight, not below keepMp, not under the manual rules.
// Run: node scripts/test-pickup-port.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

let NOW = 1e12;
Date.now = () => NOW;
const g = globalThis;
g.G = { skills: { magiport: { mp: 900, class: ["mage"] } } };

// ---- mage side ----
const calls = [];
const st = { boss: false, manual: false, cd: false };
g.character = { name: "VizMage", mp: 3000, max_mp: 3000, x: 0, y: 0, rip: false };
const players = {};
const game = {
    data: () => G, me: () => character, player: n => players[n] || null, onCooldown: () => st.cd, canCast: () => true,
    useSkill: (name, target) => { calls.push([name, target]); return Promise.resolve(); },
};
const pp = require(path.join(root, "bot", "classes", "mage", "pickup-port.js"))({
    game, log: () => {}, errReason: e => String(e), manual: () => st.manual, bossFight: () => st.boss,
}, { enabled: true, keepMp: 0.3, waitMs: 60000 });

pp.ask("VizMerch"); pp.tick();
check(JSON.stringify(calls) === JSON.stringify([["magiport", "VizMerch"]]), "asked: magiport the merchant to us");
pp.tick();
check(calls.length === 1, "one cast per request");
calls.length = 0; st.boss = true; pp.ask("VizMerch"); pp.tick();
check(calls.length === 0, "in a boss fight: not yet");
st.boss = false; NOW += 5000; pp.tick();
check(calls.length === 1, "after the fight: the port");
calls.length = 0; character.mp = 1500; pp.ask("VizMerch"); pp.tick();
check(calls.length === 0, "1,500 MP: 900 would leave less than 30 % - waits");
character.mp = 3000; NOW += 61000; pp.tick();
check(calls.length === 0, "the request is dropped after waitMs (the merchant walked on)");
st.manual = true; pp.ask("VizMerch"); pp.tick(); st.manual = false; pp.tick();
check(calls.length === 0, "manual rules (cave): the request is dropped");
players.VizMerch = { x: 100, y: 50 }; pp.ask("VizMerch"); pp.tick();
check(calls.length === 0, "the merchant already next to us: no port");
delete players.VizMerch;

// ---- merchant side ----
const sent = [], logs = [];
let accepted = null;
g.character = { name: "VizMerch", rip: false };
g.stop = () => {};
g.accept_magiport = (n) => { accepted = n; return Promise.resolve(); };
const mer = {};
const config = { merchantRole: { pickupPort: { enabled: true, waitMs: 60000 } }, team: { fighters: ["VizPri", "VizWar", "VizMage"] } };
require(path.join(root, "bot", "roles", "merchant", "pickup-port.js"))(mer, {
    config, util: { log: (t, x) => logs.push(x), errReason: e => String(e) },
    comms: { send: (to, type) => sent.push([to, type]) },
    workshop: { classOf: n => ({ VizPri: "priest", VizWar: "warrior", VizMage: "mage" })[n] },
});
mer.askPort("VizWar");
check(sent.length === 0 && mer.portTrip === null, "a pickup for the warrior: no port asked (no Magiport)");
mer.askPort("VizMage");
check(JSON.stringify(sent) === JSON.stringify([["VizMage", "portme"]]) && mer.portTrip && mer.portTrip.name === "VizMage", "a pickup for the mage: \"portme\" sent");
mer.acceptMagiport("VizPri");
check(accepted === null, "a port from another fighter during the trip: declined");
mer.acceptMagiport("VizMage");
check(accepted === "VizMage", "the mage's port during its trip: accepted");
accepted = null; mer.portDone(); mer.acceptMagiport("VizMage");
check(accepted === null, "after the trip: declined");
mer.askPort("VizMage"); NOW += 61000; accepted = null; mer.acceptMagiport("VizMage");
check(accepted === null, "too late (after waitMs): declined");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
