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

// 1c) caracal/caracal.js (v1.240.62): realm keys, the merchant's own hops, the watchdog, commands; team members under caracAL
{
    const createCaracal = require(path.join(root, "bot", "caracal", "caracal.js"));
    check(createCaracal.realmKey("EU IV") === "SR_EUIV" && createCaracal.realmKey("ASIA I") === "SR_ASIAI" && createCaracal.realmKey("EUIV") === null, "realm keys: EU IV -> SR_EUIV, ASIA I -> SR_ASIAI, junk -> null");
    const store = {};
    globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
    globalThis.set = (k, v) => { store[k] = v === null ? null : JSON.parse(JSON.stringify(v)); };
    const deploys = [], shutdowns = [];
    globalThis.parent = { server_region: "EU", server_identifier: "IV",
        X: { servers: [{ key: "SR_EUIV" }, { key: "SR_EUIII" }, { key: "SR_USI" }] },
        caracAL: { siblings: ["VizMage", "VizMerch", "VizPri", "VizWar"], deploy: (n, r) => deploys.push(n + "@" + r), shutdown: (n) => shutdowns.push(n) } };
    const logs = [];
    const util = { log: (tag, t) => logs.push(t) };
    const config = { leader: "VizPri", merchant: "VizMerch", characters: { VizPri: {}, VizWar: {}, VizMage: {}, VizMerch: {}, VizRng: {} },
        watchdog: { enabled: true, silentMs: 120000, gapMs: 600000, maxPerHour: 3 }, merchantRole: { pontyRound: { home: ["EU", "IV"] } } };

    globalThis.character = { name: "VizMerch" };
    const merch = createCaracal(config, util);
    check(merch.hopCheck() === null && deploys.length === 0, "hop: nothing requested, nothing done");
    store["bot_hop_request:VizMerch"] = { id: "1:EU III", to: "EU III", at: Date.now() };
    check(merch.hopCheck() === "hop" && deploys[0] === "VizMerch@SR_EUIII", "hop: the merchant restarts itself on EU III (" + deploys.join() + ")");
    check(store["bot_hop_request:VizMerch"].done > 0, "hop: marked done before the restart (the new process does not hop again)");
    check(merch.hopCheck() === null && deploys.length === 1, "hop: a done request is not repeated");
    store["bot_hop_request:VizMerch"] = { id: "2:EU IV", to: "EU IV", at: Date.now() };
    check(merch.hopCheck() === "here" && deploys.length === 1, "hop: already on the target - only marked done");
    store["bot_hop_request:VizMerch"] = { id: "3:XX I", to: "XX I", at: Date.now() };
    check(merch.hopCheck() === "failed" && deploys.length === 1 && store["bot_hop_request:VizMerch"].failed, "hop: an unknown server is given up, no restart (caracAL would fall back to EU I)");
    store["bot_hop_request:VizMerch"] = { id: "4:EU III", to: "EU III", at: Date.now() - 30 * 60000 };
    check(merch.hopCheck() === "expired" && deploys.length === 1 && store["bot_hop_request:VizMerch"].done, "hop: a request older than 5 min is dropped, no restart");

    globalThis.character = { name: "VizPri" };
    deploys.length = 0;
    const pri = createCaracal(config, util);
    const t0 = Date.now();
    store["bot_beat:VizWar"] = { at: t0 - 5 * 60000, server: "EU IV" };
    store["bot_beat:VizMage"] = { at: t0 - 10000, server: "EU IV" };
    store["bot_beat:VizMerch"] = { at: t0 - 10000, server: "EU IV" };
    store["bot_beat:VizRng"] = { at: t0 - 60 * 60000, server: "EU IV" };
    check(pri.watchCheck(t0).length === 0, "watchdog: quiet in our own first silentMs (the others may be starting)");
    const later = t0 + 130000;
    store["bot_beat:VizMage"].at = later - 10000; store["bot_beat:VizMerch"].at = later - 10000;
    const r1 = pri.watchCheck(later);
    check(r1.join() === "VizWar" && deploys[0] === "VizWar@SR_EUIV", "watchdog: the silent VizWar is restarted where it was (" + deploys.join() + ")");
    check(!r1.includes("VizRng"), "watchdog: VizRng (not running in caracAL) is never touched");
    check(pri.watchCheck(later + 20000).length === 0, "watchdog: one restart per gapMs (the claim in the storage)");
    store["bot_caracal_restart:VizWar"] = null;
    store["bot_hop_request:VizWar"] = { to: "EU III", at: later };
    check(pri.watchCheck(later + 40000).length === 0, "watchdog: an open hop is no silence");
    store["bot_hop_request:VizWar"] = null;
    store["bot_beat:VizMerch"] = { at: later + 50000, server: "US I" };
    store["bot_ponty_round:VizMerch"] = { phase: "visit", beat: later - 7 * 60000 };
    deploys.length = 0;
    const r2 = pri.watchCheck(later + 60000);
    check(r2.includes("VizMerch") && deploys.includes("VizMerch@SR_EUIV") && store["bot_ponty_round:VizMerch"] === null, "watchdog: the merchant silent 6 min on a Ponty round is brought home, the round cleared (" + deploys.join() + ")");
    // v1.240.102: a long sell trip on the home server is no away trip (as main.js's hop watcher)
    store["bot_caracal_restart:VizMerch"] = null;
    store["bot_beat:VizPri"] = Object.assign({}, store["bot_beat:VizPri"] || {}, { server: "EU IV" });
    store["bot_trade_trip:VizMerch"] = { phase: "sell", beat: later - 7 * 60000, deal: { server: "EU IV" } };
    deploys.length = 0;
    check(!pri.watchCheck(later + 61000).includes("VizMerch") && store["bot_trade_trip:VizMerch"] !== null, "watchdog: a sell trip on the home server is left alone (" + deploys.join() + ")");
    store["bot_trade_trip:VizMerch"] = { phase: "travel", beat: later - 7 * 60000, deal: { server: "US I" } };
    check(pri.watchCheck(later + 62000).includes("VizMerch"), "watchdog: silent 6 min on a sell trip to another server: brought home");

    // commands
    const os = require("os");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "caracal-test-"));
    fs.mkdirSync(path.join(tmp, "commands"));
    const cwd = process.cwd();
    process.chdir(tmp);
    fs.writeFileSync(path.join(tmp, "commands", "1-a.json"), JSON.stringify({ to: "VizPri", cmd: "ponty", args: [] }));
    fs.writeFileSync(path.join(tmp, "commands", "2-b.json"), JSON.stringify({ to: "VizWar", cmd: "pickup", args: [] }));
    fs.writeFileSync(path.join(tmp, "commands", "3-c.json"), JSON.stringify({ to: "*", cmd: "release", args: ["VizMage"] }));
    const handled = [];
    const ran = pri.commandCheck(function (c, a) { handled.push(c); return c === "ponty" ? true : -1; });
    process.chdir(cwd);
    const left = fs.readdirSync(path.join(tmp, "commands"));
    check(ran === 2 && handled.join() === "ponty" && shutdowns.join() === "VizMage", "commands: ours and '*' run (ponty, release VizMage), handled " + handled.join());
    check(left.length === 1 && left[0] === "2-b.json", "commands: another character's file stays for it");
    check(pri.runCommand({ cmd: "nope", args: [] }, function () { return -1; }) === "unknown command /nope", "commands: unknown ones say so");
    deploys.length = 0;
    check(/taking VizMage back/.test(pri.runCommand({ cmd: "take", args: ["VizMage"] })) && deploys[0] === "VizMage@SR_EUIV", "take: starts the character in caracAL on the team's server");
    const saved = {}, oldSet = globalThis.set; globalThis.set = (k, v) => { saved[k] = v; };
    const rr = pri.runCommand({ cmd: "ratereset", args: [], from: "web app" });
    globalThis.set = oldSet;
    check(/reset for every character/.test(rr) && saved.bot_rates_reset && saved.bot_rates_reset.at > 0 && saved.bot_rates_reset.by === "web app", "v1.240.108 ratereset: the time stored for every character");
    fs.rmSync(tmp, { recursive: true, force: true });

    // team members under caracAL
    const team = require(path.join(root, "bot", "lib", "team.js"));
    const acc = { account: { characters: ["VizPri", "VizWar", "VizMage", "VizRng"], merchant: "VizMerch" }, leader: "VizPri", team: ["VizWar", "VizMage"] };
    globalThis.character = { name: "VizWar" };
    globalThis.top = { character: { name: "VizWar" } };
    let c1 = Object.assign({}, acc); team.deriveTeam(c1);
    check(c1.mode === "member", "VizWar under caracAL (own process) is a member, not solo (" + c1.mode + ")");
    delete globalThis.parent.caracAL;
    let c2 = Object.assign({}, acc); team.deriveTeam(c2);
    check(c2.mode === "solo", "VizWar in its own Steam window (not the leader's page) stays solo as before (" + c2.mode + ")");
    delete globalThis.top; delete globalThis.parent; delete globalThis.get; delete globalThis.set; delete globalThis.character;
}

// 2) the entry: slots prefetched in parallel (v1.240.63), bot_main at global scope
const slots = {
    bot_main: 'const LIB = require_code("bot_lib");\nconst CLS = { warrior: "bot_cls" };\nvar MAIN_VALUE = LIB.twice(21) + require_code(CLS.warrior).one;\nfunction on_cm(n, d) { return "cm:" + n; }',
    bot_lib: 'const inner = require_code("bot_inner");\nmodule.exports = { twice: function (x) { return inner.mul(x, 2); } };',
    bot_inner: 'exports.mul = function (a, b) { return a * b; };\nexports.who = function () { return character.name; };',
    bot_cls: 'module.exports = { one: 0 };',
    bot_late: 'module.exports = 7;',
};
const requests = [];
function FakeXHR() {}
FakeXHR.prototype.open = function (method, url, async) { this.url = url; this.async = async; };
FakeXHR.prototype.send = function () {
    requests.push({ url: this.url, async: this.async });
    const name = decodeURIComponent((/name=([^&]*)/.exec(this.url) || [])[1] || "");
    this.status = slots[name] ? 200 : 404;
    this.responseText = slots[name] || "";
    if (this.async) { const self = this; setTimeout(function () { self.onload && self.onload(); }, 5); }
};
const logs = [];
// Like caracAL's runner (src/CharacterThread.js make_context): a jsdom window whose Function is Node's (outer realm), and
// eval = vm.runInContext. Code built with that Function cannot see the runner's globals.
const ctx = { XMLHttpRequest: FakeXHR, safe_log: function (t) { logs.push(t); }, character: { name: "VizMerch" }, Function: Function,
    require_code: function () { throw new Error("module is not defined"); } };
// The game's clone() as under caracAL: instanceof Object fails for every plain object (another realm's Object).
const gameClone = function (obj) { if (obj === null || typeof obj !== "object") return obj; if (obj instanceof Array) return obj.slice(); if (obj instanceof Object) return obj; throw "type not supported"; };
ctx.parent = { clone: gameClone };
const crossRealm = vm.runInNewContext("({ a: { b: [1, 2, { c: 3 }] }, d: new Date(5) })");
vm.createContext(ctx);
ctx.eval = function (code) { return vm.runInContext(code, ctx); };
vm.runInContext(fs.readFileSync(path.join(root, "headless", "caracal", "bot.js"), "utf8"), ctx);
setTimeout(function () {
    check(ctx.MAIN_VALUE === 42, "bot_main ran, its require_code chain bot_lib -> bot_inner and the class slot work (" + ctx.MAIN_VALUE + ")");
    const before = requests.length;
    check(requests.every(function (r) { return r.async; }), "every slot came prefetched in parallel - no synchronous fetch (" + requests.length + " requests)");
    check(["bot_main", "bot_lib", "bot_inner", "bot_cls"].every(function (n) { return requests.some(function (r) { return r.url.indexOf("name=" + n + "&") >= 0; }); }),
        "the scan found require_code(\"...\") names and the class slot value");
    check(!/xrequire=1/.test(requests[0].url) && requests.slice(1).every(function (r) { return /xrequire=1/.test(r.url); }), "bot_main as plain CODE, required slots with xrequire=1");
    let who = null;
    try { who = vm.runInContext('require_code("bot_inner").who()', ctx); } catch (e) { who = "threw: " + e.message; }
    check(who === "VizMerch", "a required slot sees the runner's globals (character: " + who + ")");
    check(typeof ctx.on_cm === "function" && ctx.on_cm("VizPri") === "cm:VizPri", "bot_main's function declarations are global (on_cm)");
    check(logs.some(function (t) { return /3 slots prefetched in .* loading bot_main for VizMerch/.test(t); }), "entry logs what it loaded (" + logs.join(" | ") + ")");
    let copy = null, cloneErr = null;
    try { copy = ctx.parent.clone(crossRealm); } catch (e) { cloneErr = e; }
    check(!cloneErr && copy && copy.a.b[2].c === 3 && copy !== crossRealm && copy.a !== crossRealm.a && copy.d.getTime() === 5,
        "the game's clone() copies a plain object from another realm (was: type not supported) - " + (cloneErr || "ok"));
    const circ = { x: 1 }; circ.self = circ;
    check(ctx.parent.clone(circ).self === "circular_attribute[clone]", "clone keeps the original's circular marker");
    check(vm.runInContext('require_code("bot_late")', ctx) === 7 && requests.length === before + 1 && requests[before].async === false, "a slot the scan missed still loads (synchronous fallback)");
    let threw = null;
    try { vm.runInContext("require_code('bot_missing')", ctx); } catch (e) { threw = e; }
    check(threw && /bot_missing not loaded \(HTTP 404\)/.test(threw.message), "a missing slot fails loudly");
    console.log(failed ? failed + " FAILED" : "all ok");
    process.exit(failed ? 1 : 0);
}, 200);
