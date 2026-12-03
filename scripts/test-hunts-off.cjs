// Tests for v1.240.100 (player report 2026-12-03: the team went to Daisy with the hunts switched off in the web app):
// switching the hunts off stops a Daisy trip on its way and drops the team goal; no "going again"; no trip while off.
// The start order (live settings before the modules) is checked in bot/main.js by its text.
// Run: node scripts/test-hunts-off.cjs
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
const g = globalThis;

const DAISY = { x: 126, y: -413 };
g.G = { maps: { main: { npcs: [{ id: "monsterhunter", position: [DAISY.x, DAISY.y] }] } }, monsters: {} };
g.character = { name: "VizPri", level: 73, map: "main", real_x: 1300, real_y: 250, x: 1300, y: 250, s: {} };
g.server = { region: "EU", id: "IV" };
g.smart = { moving: false };
let walk = null;
const calls = [];
g.smart_move = (to) => { calls.push(["smart_move", to]); g.smart = { moving: true, map: "main", x: DAISY.x, y: DAISY.y }; return new Promise((res, rej) => { walk = { res, rej }; }); };
g.stop = (what) => { calls.push(["stop", what]); if (what === "smart" && walk) { g.smart = { moving: false }; walk.rej({ reason: "interrupted" }); } };
g.sleep = () => Promise.resolve();
g.interact = () => Promise.resolve();
g.is_moving = () => false;
g.get_progression = () => ({ routes: [] });

const logs = [];
const config = { leader: "VizPri", characters: { VizPri: {} }, hunts: { enabled: true, allow: [], deny: [], minLevel: 20, visitCooldownMs: 600000, daisyRange: 100, waitAtDaisyMs: 0, shareMs: 5000 } };
const util = { log: (c, m) => logs.push(m), status() {}, teamLevel: () => 73, daisyPos: () => ({ map: "main", x: DAISY.x, y: DAISY.y }), errReason: (e) => (e && e.reason) || String(e), distanceTo: (p) => Math.hypot(p.x - character.x, p.y - character.y) };
const goals = [];
const party = { isMember: false, isLeader: true, inParty: () => true, setGoal: (k) => goals.push("set " + k), dropGoal: (k) => goals.push("drop " + k) };
const hunts = require(path.join(root, "bot", "farming", "hunts.js"))({ config, util, comms: { on() {}, send() {} }, party, targeting: null, drops: null });

(async () => {
    check(hunts.tick() === "busy" && calls[0] && calls[0][0] === "smart_move" && goals.join() === "set daisy", "hunts on, no hunt yet: off to Daisy, team goal Daisy");
    config.hunts.enabled = false; // the web app's switch (live settings write into this object)
    hunts.tick();
    await new Promise((r) => setTimeout(r, 10));
    check(calls.some((c) => c[0] === "stop" && c[1] === "smart"), "switched off on the way: the walk stops");
    check(goals.filter((x) => x === "drop daisy").length >= 1, "and the team goal Daisy goes");
    check(!logs.some((m) => /going again/.test(m)) && logs.some((m) => /hunts switched off - Daisy trip stopped/.test(m)), "no \"going again\", one line why (" + logs.join(" | ") + ")");
    const n = calls.length;
    check(hunts.tick() === "ok" && hunts.tick() === "ok" && calls.length === n, "while off: no new trip");
    config.hunts.enabled = true;
    check(hunts.tick() === "busy", "on again: the trip comes back");

    const main = fs.readFileSync(path.join(root, "bot", "main.js"), "utf8");
    check(main.indexOf("liveSettings.start()") < main.indexOf("require_code(\"bot_party\")") && main.indexOf("liveSettings.start()") < main.indexOf("botRunner.start()"),
        "bot/main.js: the live settings start before the modules and the fighter");
    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
