// Test for v1.238.12 (player report 2026-11-26): a boss on events.farmBosses is never handed to the merchant's search
// (scoutTakes) - the solo fighter or the team hunts it itself; the other scout bosses stay the merchant's.
// Run: node scripts/test-farm-bosses.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const g = globalThis;
g.character = { name: "VizMage", ctype: "mage" };
const CONFIG = require(path.join(root, "bot", "config.js"));
const store = {};
g.get = k => (k in store ? store[k] : null);
g.set = (k, v) => { store[k] = v; };
g.parent = { server_region: "EU", server_identifier: "IV" };
store["bot_beat:VizMerch"] = { at: Date.now(), server: "EU IV", rip: false };

function scout(farmBosses) {
    const config = JSON.parse(JSON.stringify(CONFIG));
    config.events.farmBosses = farmBosses;
    config.merchant = "VizMerch";
    const evs = { scoutAvail: { at: 0 }, nextSearchAt: {}, planSent: {}, policy: () => "always", cipherActive: () => false };
    require(path.join(root, "bot", "encounters", "boss-search.js"))(evs, { config, util: { log: () => {}, beatOf: (n) => store["bot_beat:" + n] || null }, party: { isMember: false, enabled: false } });
    return evs;
}
let evs = scout(["phoenix"]);
check(evs.scoutTakes("phoenix") === false, "phoenix on farmBosses: not the merchant's - we search it ourselves");
check(evs.scoutTakes("mvampire") === true, "Dracul (not a farm boss): still the merchant's");
evs = scout([]);
check(evs.scoutTakes("phoenix") === true, "farmBosses empty: the merchant takes the phoenix as before");

// v1.238.14: a farm boss is searched again at once after a kill (farmBossEveryMs 0), others after their interval
evs = scout(["phoenix"]);
const t0 = Date.now();
evs.searchLater("phoenix"); evs.searchLater("mvampire");
check(evs.nextSearchAt.phoenix - t0 < 50, "phoenix (farm boss): next search at once (" + (evs.nextSearchAt.phoenix - t0) + " ms)");
check(evs.nextSearchAt.mvampire - t0 > 60000, "Dracul: its usual interval (" + Math.round((evs.nextSearchAt.mvampire - t0) / 60000) + " min)");

// v1.239.7 (player report 2026-11-27): /manual during the leader's own boss search ends the search - the priest
// searched the Phoenix on through every area after /manual at login.
(async function () {
    let manual = false;
    const walks = [], logs = [];
    let stops = 0;
    g.G = { maps: { main: { monsters: [{ type: "phoenix", boundaries: [["main", 0, 0, 10, 10], ["main", 100, 100, 110, 110]] }] },
        halloween: { monsters: [{ type: "phoenix", boundaries: [["halloween", 0, 0, 10, 10]] }] } } };
    g.sleep = (ms) => new Promise((r) => setTimeout(r, Math.min(ms || 0, 5)));
    g.stop = () => { stops++; };
    g.get_nearest_monster = () => null;
    g.smart_move = async (spot) => { walks.push(spot.map + " " + spot.x); if (walks.length === 1) manual = true; };
    const config = JSON.parse(JSON.stringify(CONFIG));
    config.events.searchSpotMs = 1;
    const e = { scoutAvail: { at: 0 }, nextSearchAt: {}, planSent: {}, policy: () => "always", cipherActive: () => false, teamWaiting: () => false };
    require(path.join(root, "bot", "encounters", "boss-search.js"))(e, {
        config, party: { isMember: false, enabled: false }, cave: { active: () => manual },
        util: { log: (k, m) => logs.push(m), status: () => {}, viaFirst: async () => {}, errReason: (x) => String(x) } });
    await e.searchBoss("phoenix");
    check(walks.length === 1, "/manual after the first area: no further search walks (" + walks.join(", ") + ")");
    check(logs.some((m) => /stopped - manual mode/.test(m)) && stops === 1, "the search says so and stops the walk once (stops " + stops + ")");
    check(!e.searching && !e.nextSearchAt.phoenix, "the search is over and not counted (the next one may start after /manual off)");
    manual = true; walks.length = 0;
    await e.searchBoss("phoenix");
    check(walks.length === 0, "/manual already on: a started search walks nowhere");

    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
