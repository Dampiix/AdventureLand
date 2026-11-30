// Tests for the caracAL switch (v1.240.60, docs/headless/PLAN.md phase 2): underCaracal() is false in the Steam / browser
// client and true only with parent.caracAL; the caracAL entry (headless/caracal/bot.js) loads CODE slots with its own
// require_code and runs bot_main at global scope.
// Run: node scripts/test-caracal.cjs
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

// 1) the switch
const basics = require(path.join(root, "bot", "lib", "basics.js"));
delete globalThis.parent;
check(basics.underCaracal() === false, "no parent (tests, Node): not caracAL");
globalThis.parent = { fetch: function () {} };
check(basics.underCaracal() === false, "browser / Steam parent without caracAL: not caracAL");
globalThis.parent = { caracAL: { deploy: function () {} } };
check(basics.underCaracal() === true, "parent.caracAL set: caracAL");
delete globalThis.parent;
check(require(path.join(root, "bot", "lib", "util.js")).underCaracal === basics.underCaracal, "util re-exports underCaracal");

// 1b) the team's home server (v1.240.61): the leader's beat, else under caracAL the server caracAL logged in to, else config
const storage = require(path.join(root, "bot", "lib", "storage.js"));
const store = {};
globalThis.get = (k) => (k in store ? store[k] : null);
globalThis.set = (k, v) => { store[k] = v; };
const cfg = { leader: "VizPri", merchantRole: { pontyRound: { home: ["EU", "IV"] } } };
globalThis.parent = { server_region: "US", server_identifier: "II" };
check(storage.teamServer(cfg) === "EU IV", "Steam, no leader beat: config home (" + storage.teamServer(cfg) + ")");
globalThis.parent.caracAL = {};
check(storage.teamServer(cfg) === "US II", "caracAL, no leader beat: the server caracAL logged in to (" + storage.teamServer(cfg) + ")");
store["bot_beat:VizPri"] = { at: 1, server: "EU I" };
check(storage.teamServer(cfg) === "EU I", "caracAL with a leader beat: the leader's server");
delete globalThis.parent.caracAL;
check(storage.teamServer(cfg) === "EU I", "Steam with a leader beat: the leader's server (unchanged)");
delete globalThis.parent; delete globalThis.get; delete globalThis.set;

// 2) the entry: slots from the fake server, bot_main at global scope
const slots = {
    bot_main: 'const LIB = require_code("bot_lib");\nvar MAIN_VALUE = LIB.twice(21);\nfunction on_cm(n, d) { return "cm:" + n; }',
    bot_lib: 'const inner = require_code("bot_inner");\nmodule.exports = { twice: function (x) { return inner.mul(x, 2); } };',
    bot_inner: 'exports.mul = function (a, b) { return a * b; };',
};
const requests = [];
function FakeXHR() {}
FakeXHR.prototype.open = function (method, url, async) { this.url = url; this.async = async; };
FakeXHR.prototype.send = function () {
    requests.push({ url: this.url, async: this.async });
    const name = decodeURIComponent((/name=([^&]*)/.exec(this.url) || [])[1] || "");
    this.status = slots[name] ? 200 : 404;
    this.responseText = slots[name] || "";
};
const logs = [];
// Like caracAL's runner (src/CharacterThread.js make_context): a jsdom window whose Function is Node's (outer realm), and
// eval = vm.runInContext. Code built with that Function cannot see the runner's globals.
const ctx = { XMLHttpRequest: FakeXHR, safe_log: function (t) { logs.push(t); }, character: { name: "VizMerch" }, Function: Function,
    require_code: function () { throw new Error("module is not defined"); } };
vm.createContext(ctx);
ctx.eval = function (code) { return vm.runInContext(code, ctx); };
slots.bot_inner += '\nexports.who = function () { return character.name; };';
vm.runInContext(fs.readFileSync(path.join(root, "headless", "caracal", "bot.js"), "utf8"), ctx);
check(ctx.MAIN_VALUE === 42, "bot_main ran, its require_code chain bot_lib -> bot_inner works (" + ctx.MAIN_VALUE + ")");
let who = null;
try { who = vm.runInContext('require_code("bot_inner").who()', ctx); } catch (e) { who = "threw: " + e.message; }
check(who === "VizMerch", "a required slot sees the runner's globals (character: " + who + ")");
check(typeof ctx.on_cm === "function" && ctx.on_cm("VizPri") === "cm:VizPri", "bot_main's function declarations are global (on_cm)");
check(requests.every(function (r) { return r.async === false; }), "slots are fetched synchronously");
check(requests.length >= 3 && requests.slice(1).every(function (r) { return /xrequire=1/.test(r.url); }) && !/xrequire=1/.test(requests[0].url),
    "bot_main as plain CODE, required slots with xrequire=1");
check(logs.some(function (t) { return /loading bot_main for VizMerch/.test(t); }), "entry logs what it loads");
let threw = null;
try { vm.runInContext("require_code('bot_missing')", ctx); } catch (e) { threw = e; }
check(threw && /bot_missing not loaded \(HTTP 404\)/.test(threw.message), "a missing slot fails loudly");

console.log(failed ? failed + " FAILED" : "all ok");
process.exit(failed ? 1 : 0);
