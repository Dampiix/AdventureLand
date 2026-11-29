// Tests for v1.240.43 (player decision 2026-11-29): Holiday Spirit renewed at the New Year Tree once it ran out
// (events/holiday-tree.js) - not out of season, not with the buff on, not while blocked; a failed trip waits retryMs.
// Run: node scripts/test-holiday-tree.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.G = { maps: { main: { ref: { newyear_tree: { map: "main", in: "main", x: 64, y: -88, id: "newyear_tree" } } }, bank: {} } };
globalThis.parent = { S: { holidayseason: true } };
const walks = [], logs = [];
let interactResult = { received_token: true };
globalThis.smart_move = async (to) => { walks.push(to); };
globalThis.interact = async (name) => { if (interactResult instanceof Error) throw { reason: interactResult.message }; character.s.holidayspirit = { ms: 86400000 }; return interactResult; };
const util = { log: (t, m) => logs.push(m), status: () => {}, errReason: (e) => (e && e.reason) || String(e) };
const create = require(path.join(root, "bot", "events", "holiday-tree.js"));
const flush = () => new Promise((r) => setTimeout(r, 5));

(async () => {
    globalThis.character = { name: "VizWar", s: { holidayspirit: { ms: 5000 } }, esize: 10 };
    let t = create({ util });
    check(t.tick() === "ok" && !walks.length, "buff still on: no trip");
    parent.S.holidayseason = false; character.s = {};
    check(t.tick() === "ok" && !walks.length, "out of season: no trip");
    parent.S.holidayseason = true;
    let reason = "under attack";
    t = create({ util, blocked: () => reason });
    check(t.tick() === "ok" && !walks.length && logs.some((l) => /tree waits: under attack/.test(l)), "buff gone, but under attack: waits (logged once)");
    reason = "";
    check(t.tick() === "busy", "free again: the trip starts (busy)");
    await flush();
    check(walks.length === 1 && walks[0].map === "main" && Math.abs(walks[0].x - 64) < 1 && walks[0].y > -88, "walks to the tree in town (" + JSON.stringify(walks[0]) + ")");
    check(logs.some((l) => /renewed \+ 1 Fun Token/.test(l)) && character.s.holidayspirit, "renewed, the Fun Token logged");
    check(t.tick() === "ok", "buff on again: done");

    character.s = {}; interactResult = new Error("distance");
    t = create({ util }, { retryMs: 60000 });
    let went = await t.step();
    check(went === false && logs.some((l) => /New Year Tree: distance - trying again in 1 min/.test(l)), "the merchant's step: a refused interaction waits retryMs");
    check(await t.step() === false && walks.length === 2, "within retryMs: no second trip");
    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
