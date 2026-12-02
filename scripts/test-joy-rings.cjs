// Tests for v1.240.84 (player decision 2026-12-02, the full bank): a Ring of Small Joys is spare once every fighter whose
// gear we know wears two rings at +2 or better - an account character that never played (VizRng, no gear known) no longer
// keeps them all - and 2 stay as a reserve for a character that joins or is new.
// Run: node scripts/test-joy-rings.cjs <G.js with "var G = {...}">
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
if (!process.argv[2]) { console.error("usage: node scripts/test-joy-rings.cjs <G.js>"); process.exit(2); }
new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();

const g = globalThis;
const store = {};
g.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
g.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); return true; };
const item = (name, level) => ({ name, level: level || 0 });
function workshop(joyRings, worn) {
    const items = joyRings.map((l) => item("ringsj", l)).concat(new Array(42).fill(null)).slice(0, 42);
    g.character = { name: "VizMerch", ctype: "merchant", level: 60, items, esize: items.filter((i) => !i).length, isize: 42, slots: {}, s: {}, gold: 1e8, map: "main", x: 0, y: 0, real_x: 0, real_y: 0 };
    g.parent = { entities: {}, socket: { on() {}, off() {}, emit() {} }, S: {}, server_region: "EU", server_identifier: "IV", calculate_item_properties: (it) => Object.assign({}, G.items[it.name] || {}) };
    g.setInterval = () => 0;
    ["send_cm", "game_log", "set_message"].forEach((n) => { g[n] = () => {}; });
    Object.keys(require.cache).filter((k) => /[\\/]bot[\\/]/.test(k)).forEach((k) => delete require.cache[k]);
    const util = Object.assign({}, require(path.join(root, "bot", "lib", "util.js")), { log() {}, status() {} });
    const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
    config.leader = "VizPri"; config.merchant = "VizMerch";
    config.characters = { VizPri: { role: "fighter" }, VizWar: { role: "fighter" }, VizMage: { role: "fighter" }, VizRng: { role: "fighter" }, VizMerch: { role: "merchant" } };
    config.team = Object.assign({}, config.team, { fighters: ["VizPri", "VizWar", "VizMage", "VizRng"], merchant: "VizMerch" });
    const handlers = {};
    const comms = { on: (t, fn) => { handlers[t] = fn; }, send() {} };
    const w = require(path.join(root, "bot", "roles", "workshop", "workshop.js"))({ config, util, comms });
    Object.keys(worn).forEach((f) => handlers.wishes && handlers.wishes({ wishes: [], worn: worn[f], ctype: f === "VizWar" ? "warrior" : f === "VizMage" ? "mage" : "priest" }, f));
    return w;
}
const rings = (a, b) => ({ ring1: item("intring", a), ring2: item("intring", b) });
const good = { VizPri: rings(3, 2), VizWar: rings(3, 2), VizMage: rings(2, 2) };

let w = workshop([0, 0, 0, 0, 0], good);
check(w.isSpareJoyRing(item("ringsj", 0)), "every playing fighter wears +2 rings, VizRng never played (no gear known): the joy rings are spare");
w = workshop([0, 0], good);
check(!w.isSpareJoyRing(item("ringsj", 0)), "only the 2 of the reserve left: kept for a character that joins");
w = workshop([0, 0, 0, 0, 0], { VizPri: rings(3, 2), VizWar: rings(3, 1), VizMage: rings(2, 2) });
check(!w.isSpareJoyRing(item("ringsj", 0)), "a fighter still wears a ring below +2: kept (a new account needs them)");
w = workshop([0, 0, 0, 0, 0], {});
check(!w.isSpareJoyRing(item("ringsj", 0)), "no fighter's gear known yet (right after a restart): kept");
w = workshop([0, 0, 0, 0, 3], good);
check(!w.isSpareJoyRing(item("ringsj", 3)), "a joy ring above +2: not this rule");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
