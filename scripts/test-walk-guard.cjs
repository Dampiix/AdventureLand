// Tests for v1.238.18 (2026-11-26): the walk watchdog in lib/walking.js (a smart_move without progress for 20 s is
// stopped and rejects "stuck") and the sell/buy scan in roles/merchant/sell-to.js skipping players on instance maps.
// Run: node scripts/test-walk-guard.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const g = globalThis;
let NOW = 1e12;
Date.now = () => NOW;
let tick = null;
g.setInterval = (fn) => { tick = fn; return 1; };
g.clearInterval = () => { tick = null; };
let stopped = 0;
g.stop = () => { stopped++; };
g.game_log = () => {};
g.character = { map: "cave", x: 0, y: 0, stand: null };
let walkResolve = null;
g.smart_move = () => new Promise((res) => { walkResolve = res; });
const walking = require(path.join(root, "bot", "lib", "walking.js"));
const run = (n, moveEach) => { for (let i = 0; i < n && tick; i++) { NOW += 1000; if (moveEach) character.x += moveEach; tick(); } };

(async function () {
    // stuck in front of a door: rejects after 20 s
    let p = walking.walk({ map: "crypt", x: 100, y: -21 });
    let result = null;
    p.then(() => { result = "done"; }, (e) => { result = e.reason; });
    await new Promise(r => setImmediate(r));
    run(19);
    await new Promise(r => setImmediate(r));
    check(result === null, "19 s without progress: still walking");
    run(2);
    await new Promise(r => setImmediate(r));
    check(result === "stuck" && stopped === 1, "20 s without progress: stopped, rejects \"stuck\"");
    // a normal walk: moving keeps it alive, it resolves at the end
    stopped = 0; result = null;
    p = walking.walk({ map: "main", x: 500, y: 0 });
    p.then(() => { result = "done"; }, (e) => { result = e.reason; });
    await new Promise(r => setImmediate(r));
    run(60, 50);
    walkResolve({ success: true });
    await new Promise(r => setImmediate(r));
    check(result === "done" && stopped === 0, "60 s of walking with progress: resolves normally");
    // a map change counts as progress
    result = null;
    p = walking.walk({ map: "halloween", x: 0, y: 0 });
    p.then(() => { result = "done"; }, (e) => { result = e.reason; });
    await new Promise(r => setImmediate(r));
    run(15); character.map = "halloween"; run(15);
    await new Promise(r => setImmediate(r));
    check(result === null, "15 s still, a map change, 15 s still: not stuck yet");

    // v1.240.64: a running path search is no standstill - up to 60 s, then the 20 s rule again
    g.smart = { moving: true, searching: true, found: false };
    stopped = 0; result = null;
    p = walking.walk({ map: "main", x: -997, y: 1703 });
    p.then(() => { result = "done"; }, (e) => { result = e.reason; });
    await new Promise(r => setImmediate(r));
    run(45);
    await new Promise(r => setImmediate(r));
    check(result === null && stopped === 0, "45 s of path search without a move: still walking (was stopped after 20 s)");
    smart.found = true; smart.searching = false; // the path is found
    run(15, 50);
    walkResolve({ success: true });
    await new Promise(r => setImmediate(r));
    check(result === "done" && stopped === 0, "search found the path after 45 s, then walking: resolves normally");
    smart.found = false; smart.searching = true;
    stopped = 0; result = null;
    p = walking.walk({ map: "main", x: -997, y: 1703 });
    p.then(() => { result = "done"; }, (e) => { result = e.reason; });
    await new Promise(r => setImmediate(r));
    run(59);
    await new Promise(r => setImmediate(r));
    check(result === null, "59 s of path search: still waiting");
    run(3);
    await new Promise(r => setImmediate(r));
    check(result === "stuck" && stopped === 1, "a path search over 60 s: stopped, rejects \"stuck\"");
    smart.found = true; smart.searching = false;
    stopped = 0; result = null;
    p = walking.walk({ map: "main", x: 0, y: 0 });
    p.then(() => { result = "done"; }, (e) => { result = e.reason; });
    await new Promise(r => setImmediate(r));
    run(21);
    await new Promise(r => setImmediate(r));
    check(result === "stuck" && stopped === 1, "path found but no move for 20 s (the key door): still stopped after 20 s");
    delete g.smart;

    // sell-to: instance maps are skipped (the function is internal; check the game data rule it uses)
    const src = require("fs").readFileSync(path.join(root, "bot", "roles", "merchant", "sell-to.js"), "utf8");
    check(/unreachable\(c\.map\)/.test(src) && /unreachable\(o\.char\.map\)/.test(src), "sell and buy scans skip players on instance maps");

    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
