// Tests for v1.240.69 (docs/headless/WEBAPP.md phase D): bot/caracal/live-settings.js - settings from the web app laid over
// the config without a restart, kept in the shared storage, given back to config.js when cleared; the whitelist; the
// "set" / "clear" commands in caracal/caracal.js.
// Run: node scripts/test-live-settings.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const store = {};
globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
globalThis.character = { name: "VizPri" };
globalThis.G = { monsters: { gscorpion: {}, bee: {} } };
globalThis.parent = { server_region: "EU", server_identifier: "IV", caracAL: { siblings: [] } };
const logs = [];
const util = { log: (t, m) => logs.push(m), errReason: (e) => String(e && e.message || e) };
const createLiveSettings = require(path.join(root, "bot", "caracal", "live-settings.js"));

function config() {
    return { leader: "VizPri", targeting: { farm: null }, events: { enabled: true, policy: { phoenix: "always", franky: "never" } }, hunts: { enabled: true },
        merchantRole: { pontyRound: { enabled: true, home: ["EU", "IV"] } }, characters: {} };
}
const cfgA = config(), cfgB = config();
const eventsRef = cfgA.events, policyRef = cfgA.events.policy, pontyRef = cfgA.merchantRole.pontyRound;
let repicks = 0;
const a = createLiveSettings(cfgA, util, { repick: () => repicks++ });
const b = createLiveSettings(cfgB, util, {}); // another character's process, same storage

check(a.set("targeting.farm", "gscorpion") === null && cfgA.targeting.farm === "gscorpion" && repicks === 1, "farm target set: applied at once, a new pick asked for");
check(store.bot_live_settings.values["targeting.farm"] === "gscorpion" && store.bot_live_settings.by === "VizPri", "kept in the shared storage");
b.apply();
check(cfgB.targeting.farm === "gscorpion", "another character takes it from the storage");
check(a.set("events.enabled", false) === null && eventsRef.enabled === false && cfgA.events === eventsRef, "events off - in the same object the modules hold (no new parent)");
check(a.set("events.policy.franky", "always") === null && policyRef.franky === "always", "a boss's policy");
check(a.set("merchantRole.pontyRound.enabled", false) === null && pontyRef.enabled === false && pontyRef.home[1] === "IV", "the Ponty round off, its other settings untouched");
check(/value not allowed/.test(a.set("targeting.farm", "nosuchmonster")) && cfgA.targeting.farm === "gscorpion", "an unknown monster: refused");
check(/not a live setting/.test(a.set("events.policy.snowman", "always")), "a boss config.js doesn't list: refused");
check(/not a live setting/.test(a.set("merchantRole.goldReserve", 0)) && /not a live setting/.test(a.set("constructor", 1)), "anything else: refused");
check(/value not allowed/.test(a.set("hunts.enabled", "yes")), "a switch takes true / false only");
check(a.set("targeting.farm", ["bee", "gscorpion"]) === null && JSON.stringify(cfgA.targeting.farm) === "[\"bee\",\"gscorpion\"]", "farm list (v1.240.70): an ordered list of monsters");
check(/value not allowed/.test(a.set("targeting.farm", ["bee", "bee"])) && /value not allowed/.test(a.set("targeting.farm", [])) && /value not allowed/.test(a.set("targeting.farm", ["bee", "dragon"])),
    "farm list: no repeats, not empty, only known monsters");
check(/value not allowed/.test(a.set("targeting.farm", Array(11).fill(0).map((_, i) => "m" + i))), "farm list: at most 10");
check(a.set("targeting.farm", null) === null && cfgA.targeting.farm === null, "farm target: the bot decides (null)");
// cleared: config.js's value back, also in the other process
check(a.clear("events.enabled") === null && eventsRef.enabled === true, "cleared: config.js's value back");
b.apply();
check(cfgB.events.enabled === true && cfgB.events.policy.franky === "always", "the other process follows the clear and the boss setting");
check(/not set/.test(a.clear("hunts.enabled")), "clearing what isn't set says so");
// a restart: a new process lays the stored values over its fresh config
const cfgC = config();
createLiveSettings(cfgC, util, {}).apply();
check(cfgC.events.policy.franky === "always" && cfgC.merchantRole.pontyRound.enabled === false && cfgC.events.enabled === true, "after a restart the stored settings are laid over config.js again");
check(logs.some((l) => /live settings: .*targeting\.farm = "gscorpion"/.test(l)), "changes are logged");

// the commands in caracal/caracal.js
const createCaracal = require(path.join(root, "bot", "caracal", "caracal.js"));
const car = createCaracal({ leader: "VizPri", merchant: "VizMerch", characters: {}, watchdog: {}, merchantRole: { pontyRound: {} } }, util, a);
check(/live setting targeting\.farm = "bee"/.test(car.runCommand({ cmd: "set", args: ["targeting.farm", "\"bee\""] })) && cfgA.targeting.farm === "bee", "command: set <key> <json>");
check(/refused: value not allowed/.test(car.runCommand({ cmd: "set", args: ["targeting.farm", "\"dragon\""] })), "command: a refused value says why");
check(/not JSON/.test(car.runCommand({ cmd: "set", args: ["targeting.farm", "bee"] })), "command: a value that isn't JSON");
check(/back to config\.js/.test(car.runCommand({ cmd: "clear", args: ["targeting.farm"] })) && cfgA.targeting.farm === null, "command: clear <key>");
// v1.240.109: unprotect lifts the 24 h sell protection of a piece dropped off the plan
store.bot_live_settings = Object.assign(store.bot_live_settings || { values: {} }, { removed: { wcap: Date.now() - 1000, cyber: Date.now() - 1000 } });
check(createLiveSettings.recentlyRemoved(store.bot_live_settings, "wcap"), "before: the Wanderer's Cap is protected");
const un = car.runCommand({ cmd: "unprotect", args: ["wcap", "wshoes"], from: "cli" });
check(/wcap may be sold again/.test(un) && /not protected: wshoes/.test(un), "command: unprotect wcap (and says wshoes was not protected): " + un);
check(!createLiveSettings.recentlyRemoved(store.bot_live_settings, "wcap") && createLiveSettings.recentlyRemoved(store.bot_live_settings, "cyber"), "only the named piece is free again");
check(/which item/.test(car.runCommand({ cmd: "unprotect", args: [] })), "unprotect without an item: asks");
check(/not running/.test(createCaracal({ characters: {}, watchdog: {} }, util).runCommand({ cmd: "set", args: ["x", "1"] })), "command without live settings: says so");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
