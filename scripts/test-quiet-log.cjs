// Tests for the quiet log (v1.240.30, player request 2026-11-28): routine lines go to the quiet journal
// ("bot_quiet:<name>"), not the game log; upgrades, events, warnings and errors stay visible.
// Run: node scripts/test-quiet-log.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.character = { name: "VizPri" };
const store = {};
globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
const shown = [];
globalThis.game_log = (t) => shown.push(t);
const s = require(path.join(root, "bot", "lib", "status.js"));

const quiet = [
    ["gear", "luck gear on: wattire, wshoes"],
    ["gear", "usual weapons back: mainhand fireblade +7, offhand fireblade +7"],
    ["warrior", "splash weapons on: ololipop +7, ololipop +7 (splash radius 11 px)"],
    ["warrior", "splash weapons off: on the way"],
    ["warrior", "agitate: 120 px from the spot middle - stepping 80 px toward it first (1/2 on main)"],
    ["priest", "Dark Blessing on bat"],
    ["mage", "Blaster on: 3 in its blast radius (60 px)"],
    ["mage", "staff and book back (no pack)"],
    ["target", "spot check bat: OK - 3 of 4 fine (levels 1-1)"],
    ["target", "not pulling bat: 3 already on VizWar (a 4th starts the mobbing bonus)"],
    ["party", "messages to VizWar: direct (same client)"],
    ["party", "team view: 4 in this client (VizPri, VizMerch, VizMage, VizWar)"],
    ["workshop", "ladder War looking for: fury+0, vattire+7"],
    ["workshop", "stramulet +0 -> +1 waits for the leader's drop costs (no live drop cost for stramulet)"],
    ["workshop", "auto compound stramulet +0: waits for drop costs (stramulet)"],
    ["workshop", "Ponty, not in the gear pot (52k): glolipop +0 19k"],
];
const visible = [
    ["workshop", "fireblade is now +5 (71%, scroll2)"],
    ["workshop", "fireblade +6 failed (24%) - the copy is gone"],
    ["workshop", "delivered firestaff +8 to VizMage"],
    ["workshop", "budget: goals 26798k, ladder 1301k"],
    ["event", "mvampire killed - next search in 13 min"],
    ["gear", "usual weapons back: not ready"],
    ["target", "farm target: bat (drop bwing)"],
    ["party", "team goal: the bat spot (cave)"],
];
quiet.forEach((q) => s.log(q[0], q[1]));
visible.forEach((v) => s.log(v[0], v[1]));
check(shown.length === visible.length && visible.every((v) => shown.includes("[" + v[0] + "] " + v[1])), "upgrades, deliveries, budget, events, targets, warnings stay in the game log (" + shown.length + " of " + visible.length + ")");
const q = (store["bot_quiet:VizPri"] || []).map((x) => x[1]);
check(q.length >= 1 && q[0] === "[gear] luck gear on: wattire, wshoes", "the quiet lines go to the quiet journal (the first write at once, then every 5 s)");
check(quiet.every((x) => s.isQuiet("[" + x[0] + "] " + x[1])), "all " + quiet.length + " routine lines count as quiet");
const j = (store["bot_journal:VizPri"] || []).map((x) => x[1]);
check(!j.some((t) => /not pulling|messages to|spot check/.test(t)) && j.some((t) => /farm target: bat/.test(t)), "the decision journal keeps decisions, not the routine lines");

console.log(failed ? failed + " FAILED" : "all passed");
