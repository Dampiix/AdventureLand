// Tests for v1.240.65 (player report 2026-11-30): when the manual rules switch on - our own /manual, the leader's
// broadcast, or the cave - every walk under way ends at once (the priest walked his Phoenix search on to the spot first).
// Once per switch: walks after it are the player's.
// Run: node scripts/test-manual-stop.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

function setup(name, opts) {
    opts = opts || {};
    const store = Object.assign({}, opts.store || {});
    globalThis.get = (k) => (k in store ? store[k] : null);
    globalThis.set = (k, v) => { store[k] = v; };
    globalThis.character = { name: name, map: "main", x: 0, y: 0, c: {} };
    globalThis.parent = { entities: {}, chests: {} };
    const ticks = [];
    globalThis.setInterval = (fn) => { ticks.push(fn); return ticks.length; };
    const stops = [];
    globalThis.smart = { moving: true };
    globalThis.stop = (a) => { stops.push(a || "move"); if (!a || a === "move" || a === "smart") smart.moving = false; };
    const logs = [];
    const leader = { manual: false };
    const deps = {
        config: { leader: "VizPri", cave: { mode: "manual" } },
        util: { log: (tag, t) => logs.push(t), errReason: (e) => String(e), setNoAreaHook: () => {}, townChannel: () => !!character.c.town },
        comms: { on: () => {}, send: () => {} },
        party: { leaderInfo: () => leader },
    };
    delete require.cache[require.resolve(path.join(root, "bot", "cave", "cave.js"))];
    const cave = require(path.join(root, "bot", "cave", "cave.js"))(deps);
    const tick = () => ticks.forEach((f) => f());
    return { cave, stops, logs, tick, leader };
}

{
    const { cave, stops, logs, tick } = setup("VizPri");
    tick();
    check(stops.length === 0, "manual off: no walk is stopped");
    cave.setManual(true);
    check(stops.length === 1 && stops[0] === "move", "/manual on the leader: the running walk (Phoenix search) stops at once");
    check(logs.some((t) => /manual mode ON - walk stopped/.test(t)), "it says so in the log");
    smart.moving = true; // the player walks now
    tick(); tick();
    check(stops.length === 1, "only once: walks after the switch are the player's");
    cave.setManual(false); tick();
    cave.setManual(true);
    check(stops.length === 2, "off and on again: stops again");
}
{
    const { stops, tick, leader, logs } = setup("VizWar");
    tick();
    check(stops.length === 0, "member, leader not in manual mode: nothing stopped");
    leader.manual = true;
    tick();
    check(stops.length === 1 && logs.some((t) => /the leader's manual mode - walk stopped/.test(t)), "member: the leader's /manual broadcast stops its walk too");
}
{
    const { stops, tick } = setup("VizMage");
    character.c.town = { ms: 3000 };
    character.cave = { floor: 1 };
    tick();
    check(stops.includes("move") && stops.includes("town"), "entering the cave (manual mode): walk and Town channel stopped");
}
{
    const { stops, tick } = setup("VizPri", { store: { "bot_manual:VizPri": 123 } });
    tick();
    check(stops.length === 0, "a code load while /manual is on: no stop (the new code starts no walk anyway)");
}

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
