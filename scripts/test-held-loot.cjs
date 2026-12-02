// Tests for v1.240.87 (player report 2026-12-02): the team had the Fiery Gloves' 20 Magical Feathers - bank 12, merchant
// 5, one in each fighter's bag - and farmed the Hawks on: the merchant counted only its bag and the bank. The fighters now
// report the stackable loot they carry for the merchant (supply.js "held"), and the merchant counts it when it reports
// what is still to farm (crafting.js farmCount) - not for crafting.
// Run: node scripts/test-held-loot.cjs <G.js with "var G = {...}">
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
if (!process.argv[2]) { console.error("usage: node scripts/test-held-loot.cjs <G.js>"); process.exit(2); }
new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();

const g = globalThis;
const store = {};
g.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
g.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); return true; };
let NOW = 1e12;
Date.now = () => NOW;
const freshBot = () => Object.keys(require.cache).filter((k) => /[\\/]bot[\\/]/.test(k)).forEach((k) => delete require.cache[k]);
const baseConfig = () => {
    const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
    config.leader = "VizPri"; config.merchant = "VizMerch";
    config.characters = { VizPri: { role: "fighter" }, VizWar: { role: "fighter" }, VizMage: { role: "fighter" }, VizMerch: { role: "merchant" } };
    config.team = Object.assign({}, config.team, { fighters: ["VizPri", "VizWar", "VizMage"], merchant: "VizMerch" });
    return config;
};

// ---- the merchant: 5 in the bag, 12 in the bank, the fighters' reports ----
function workshop() {
    const items = [{ name: "feather0", q: 5 }].concat(new Array(41).fill(null));
    g.character = { name: "VizMerch", ctype: "merchant", level: 60, items, esize: 41, isize: 42, slots: {}, s: {}, gold: 1e8, map: "main", x: 0, y: 0, real_x: 0, real_y: 0 };
    g.parent = { entities: {}, socket: { on() {}, off() {}, emit() {} }, S: {}, server_region: "EU", server_identifier: "IV", calculate_item_properties: (it) => Object.assign({}, G.items[it.name] || {}) };
    g.setInterval = () => 0;
    ["send_cm", "game_log", "set_message"].forEach((n) => { g[n] = () => {}; });
    freshBot();
    const util = Object.assign({}, require(path.join(root, "bot", "lib", "util.js")), { log() {}, status() {} });
    const handlers = {};
    const comms = { on: (t, fn) => { handlers[t] = fn; }, send() {} };
    const w = require(path.join(root, "bot", "roles", "workshop", "workshop.js"))({ config: baseConfig(), util, comms });
    return { w, handlers };
}
const { w, handlers } = workshop();
const wks = w._wks;
wks.bankSnapshot = { free: 20, items: [{ name: "feather0", q: 12, level: 0 }] };
check(typeof wks.farmCount === "function", "farmCount is on the workshop object");
check(wks.farmCount("feather0", 0) === 17 && wks.ingredientCount("feather0", 0) === 17, "no reports yet: bag 5 + bank 12 = 17");
handlers.held({ held: { feather0: 1 } }, "VizPri");
handlers.held({ held: { feather0: 1 } }, "VizWar");
handlers.held({ held: { feather0: 1, essenceoffrost: 2 } }, "VizMage");
check(wks.farmCount("feather0", 0) === 20, "one feather in each fighter's bag: 20 held for the drop report (" + wks.farmCount("feather0", 0) + ")");
check(wks.ingredientCount("feather0", 0) === 17, "crafting still counts only what is here (17)");
wks.nextValueAt = NOW + 10 * 60 * 1000;
handlers.held({ held: { feather0: 2 } }, "VizPri");
check(wks.nextValueAt <= NOW + 60 * 1000 && wks.nextDropReportAt <= NOW + 60 * 1000, "a changed report brings the value and drop reports within a minute");
NOW += 11 * 60 * 1000;
check(wks.farmCount("feather0", 0) === 17, "reports older than 10 min no longer count");

// ---- a fighter: what it sends ----
{
    const sent = [];
    g.character = { name: "VizWar", ctype: "warrior", items: [{ name: "feather0", q: 1 }, { name: "hpot1", q: 200 }, { name: "seashell", q: 4, l: "l" }, { name: "ringsj", level: 0 }].concat(new Array(38).fill(null)), slots: {} };
    freshBot();
    const util = Object.assign({}, require(path.join(root, "bot", "lib", "util.js")), { log() {}, status() {} });
    const config = baseConfig();
    const supply = require(path.join(root, "bot", "supply", "supply.js"))({ config, util, comms: { on() {}, send: (to, t, d) => sent.push({ to, t, d }) }, gear: { isReserved: () => false } });
    g.get_player = () => null;
    g.is_moving = () => false;
    try { supply.tick(); } catch (e) { /* the rest of the tick needs more of the game */ }
    const h = sent.find((m) => m.t === "held");
    check(h && h.to === "VizMerch", "the fighter reports its loot to the merchant (" + JSON.stringify(sent) + ")");
    check(h && h.d.held.feather0 === 1 && !("hpot1" in h.d.held) && !("seashell" in h.d.held) && !("ringsj" in h.d.held),
        "only stackable loot it would hand over: the feather - not its potions, a locked stack or a ring (" + JSON.stringify(h && h.d.held) + ")");
    sent.length = 0;
    NOW += 10 * 1000;
    try { supply.tick(); } catch (e) { /* see above */ }
    check(!sent.some((m) => m.t === "held"), "not again within 30 s");
    NOW += 40 * 1000;
    try { supply.tick(); } catch (e) { /* see above */ }
    check(!sent.some((m) => m.t === "held"), "unchanged: not again before 4 min");
    g.character.items[0].q = 2;
    try { supply.tick(); } catch (e) { /* see above */ }
    check(sent.some((m) => m.t === "held" && m.d.held.feather0 === 2), "a new feather: reported");
}

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
