// Tests for v1.240.78 (player decision 2026-12-01, the bot research): the newer rare spawns (Golden Bot, Mimic, Many Eye,
// Pale Dino) in targeting.rare - first like the other rare ones, but `checked` ones only when the team model takes one of
// them (teamVerdict, pull 1). Run: node scripts/test-rare-targets.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const config = require(path.join(root, "bot", "config.js"));
const rc = config.targeting.rare;
check(["goldenbot", "mimic", "manyeye", "paledino"].every((m) => rc.types.includes(m) && rc.checked.includes(m)), "config: the four new rare spawns, all checked by the team model");
check(["goldenbat", "cutebee", "tinyp"].every((m) => rc.types.includes(m) && !rc.checked.includes(m)), "config: the old rare ones stay unchecked (the Fairy's self-heal would fail the model)");

globalThis.character = { name: "VizPri", real_x: 0, real_y: 0 };
globalThis.parent = { entities: {} };
const logs = [];
const verdicts = {};
const tgt = { teamVerdict: (m, e, o) => { verdicts.last = { m, pull: o && o.pull }; return verdicts[m] || { ok: false, why: "too strong" }; } };
require(path.join(root, "bot", "farming", "target-pick.js"))(tgt, {
    config: { targeting: { rare: Object.assign({ enabled: true, range: 400 }, rc) } },
    util: { xy: (p) => ({ x: p.real_x, y: p.real_y }), distanceTo: (e) => Math.hypot(e.real_x, e.real_y), log: (t, m) => logs.push(m), errReason: String },
    party: { enabled: true, memberNames: () => ["VizWar", "VizMage"] },
});
const mon = (id, mtype, x, extra) => Object.assign({ id, type: "monster", mtype, real_x: x, real_y: 0 }, extra || {});

parent.entities = { a: mon("a", "mimic", 100) };
check(tgt.rareTarget() === null && /rare monster: mimic in sight - not for us \(too strong\)/.test(logs[logs.length - 1]) && verdicts.last.pull === 1,
    "a Mimic the team model refuses: left alone, logged once with the reason (pull 1)");
const n = logs.length; tgt.rareTarget();
check(logs.length === n, "...logged once per monster");
verdicts.mimic = { ok: true };
check(tgt.rareTarget() && tgt.rareTarget().id === "a", "the model takes it: attacked first");
parent.entities = { b: mon("b", "goldenbat", 300), c: mon("c", "manyeye", 50) };
check(tgt.rareTarget().id === "b", "a refused Many Eye nearer than a Golden Bat: the Golden Bat (unchecked) goes first");
parent.entities = { d: mon("d", "goldenbot", 120, { target: "SomeoneElse" }) };
verdicts.goldenbot = { ok: true };
check(tgt.rareTarget() === null, "another player's Golden Bot: not ours (no credit)");
parent.entities = { e: mon("e", "paledino", 500) };
verdicts.paledino = { ok: true };
check(tgt.rareTarget() === null, "out of rare.range (400 px): not chased");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
