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
    require(path.join(root, "bot", "encounters", "boss-search.js"))(evs, { config, util: { log: () => {} }, party: { isMember: false, enabled: false } });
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

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
