// Test for v1.240.59 (player decision 2026-11-30): between two drop spots the leader keeps the current one unless another
// is worth drops.dropSwitch (1.1) x as much - the team walked between the Hawks (Magical Feather) and the Pom Poms
// (Essence of Frost) every few seconds at nearly equal values.
// Run: node scripts/test-drop-switch.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
const store = {};
globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
globalThis.character = { name: "VizPri", luckm: 1, ctype: "priest" };
globalThis.parent = {};
const realInterval = setInterval;
globalThis.setInterval = () => 0;

const ROUTES = { feather0: { monster: "bigbird", map: "main", cycle: 45 }, essenceoffrost: { monster: "bbpompom", map: "winter_cave", cycle: 12 } };
const RATES = { feather0: 0.05, essenceoffrost: 0.004 };
globalThis.get_progression = (q) => {
    if (q && q.goal) {
        const r = ROUTES[q.goal.name];
        return r ? { rows: [{ action: { kind: "farm", name: q.goal.name, route: r, rate: RATES[q.goal.name] } }] } : { rows: [] };
    }
    return { rows: [], routes: [{ monster: "gscorpion", map: "desertland", cycle: 45 }] };
};

const raw = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
const defs = require(path.join(root, "bot", "farming", "defaults.js"));
const config = Object.assign({}, raw, { drops: Object.assign({}, defs.drops, raw.drops, { want: [] }) });
config.leader = "VizPri"; config.merchant = "VizMerch";

const handlers = {};
const comms = { on: (t, f) => { handlers[t] = f; }, send: () => {} };
const util = { log: () => {}, status: () => {}, teamCycle: (r) => r.cycle, errReason: (e) => String(e) };
const drops = require(path.join(root, "bot", "farming", "drops.js"))({ config, util, comms, party: null, events: { bossFightMinutes: () => null }, targeting: null });

// gear value of a spot = gain / (goldH + copies x seconds per copy / 3600); values(vHawk, vPomPom) sets the spot values
// (seconds per copy at luck 1: Hawk 45 s / 5 % = 900 s, Pom Pom 12 s / 0.4 % = 3000 s)
function values(vFeather, vFrost) {
    handlers.values({ xpTeam: 0.000001, items: {
        feather0: [{ gain: vFeather * (1 + 900 / 3600), goldH: 1, copies: 1 }],
        essenceoffrost: [{ gain: vFrost * (1 + 3000 / 3600), goldH: 1, copies: 1 }],
    } }, "VizMerch");
}
const pick = () => { const t = drops.target(() => false); return t ? t.monster : null; };

check(config.drops.dropSwitch === 1.1, "config: dropSwitch 1.1 between drop spots (valueSwitch " + config.drops.valueSwitch + " stays against the XP spot)");
values(1.0, 0.1);
const first = pick();
check(first === "bigbird", "Hawk clearly worth more: the team goes to the Hawks (" + first + ")");
// Pom Pom 5 % above the Hawk: stay
values(1.0, 1.05); // re-sent value report, Pom Pom now a little higher
check(pick() === "bigbird", "Pom Pom only ~5 % better: the team stays at the Hawks (no walking back and forth)");
// flip-flop: alternate small advantages - the pick never changes
let changes = 0, last = pick();
for (let i = 0; i < 10; i++) { values(i % 2 ? 1.05 : 1.0, i % 2 ? 1.0 : 1.05); const p = pick(); if (p !== last) changes++; last = p; }
check(changes === 0, "values swapping by ~5 % ten times: no change of spot (" + changes + " changes)");
// clearly better: switch
values(1.0, 1.5);
check(pick() === "bbpompom", "Pom Pom 50 % better: the team switches");

globalThis.setInterval = realInterval;
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
