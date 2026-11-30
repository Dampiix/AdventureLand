// Tests for phase A of docs/headless/WEBAPP.md (2026-11-30): the launcher's settings and home-network check, and the web
// server (page, report as JSON, read only, home network only).
// Run: node scripts/test-headless-run.mjs
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { settings, isPrivate, DEFAULTS, addresses } from "../headless/run.mjs";
import { createServer } from "../headless/web/server.mjs";

let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

// home network only
["127.0.0.1", "::1", "::ffff:192.168.178.20", "10.0.0.5", "172.16.3.4", "172.31.255.1", "192.168.0.10", "169.254.1.2", "fd12:3456::1", "fe80::1"]
    .forEach((a) => check(isPrivate(a), a + ": home network"));
["8.8.8.8", "::ffff:85.10.1.2", "172.32.0.1", "172.15.0.1", "192.169.1.1", "2a00:1450::1", "", "garbage"]
    .forEach((a) => check(!isPrivate(a), (a || "(empty)") + ": not home network"));
check(addresses(925)[0] === "http://localhost:925" && addresses(925).every((u) => /^http:\/\/[^/]+:925$/.test(u)), "addresses: localhost first, all on the port");

// settings: created with defaults, own values win
const dir = mkdtempSync(path.join(tmpdir(), "headless-run-"));
const s1 = settings(dir);
check(existsSync(path.join(dir, "headless.json")) && s1.port === 925 && s1.listen === "0.0.0.0" && s1.password === "", "headless.json created with the defaults");
writeFileSync(path.join(dir, "headless.json"), JSON.stringify({ port: 9999, password: "x" }));
const s2 = settings(dir);
check(s2.port === 9999 && s2.password === "x" && s2.listen === DEFAULTS.listen, "own values win, missing ones from the defaults");
writeFileSync(path.join(dir, "headless.json"), "{ broken");
let threw = null;
try { settings(dir); } catch (e) { threw = e; }
check(threw && /not valid JSON/.test(threw.message), "a broken headless.json stops with a clear message");

// the web server against a small caracAL run
mkdirSync(path.join(dir, "logs"));
mkdirSync(path.join(dir, "localStorage"));
const T = Date.now() - 60000;
writeFileSync(path.join(dir, "logs", "caracAL.log.jsonl"), [
    { time: T, msg: "localStorage migration unnecessary" },
    { time: T + 1000, msg: "starting VizPri running version 1 in SR_EUIV" },
    { time: T + 2000, cname: "VizPri", msg: "log_in: US_abcdefghijklmnopqrstuvwx code_slot: CH_1" },
    { time: T + 3000, cname: "VizPri", msg: "VizPri: [bot] v1.240.66-pilot VizPri as fighter (mode: leader)" },
    { time: T + 4000, cname: "VizPri", msg: "VizPri: [target] farm target: gscorpion (guide)" },
].map((x) => JSON.stringify(x)).join("\n") + "\n");
writeFileSync(path.join(dir, "localStorage", "caraGarage.jsonl"), JSON.stringify({ "cstore_bot_beat:VizPri": JSON.stringify({ at: Date.now() - 3000, server: "EU IV", role: "leader", hp: 0.8 }) }) + "\n");

const server = createServer(dir);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const get = async (p, opts) => { const r = await fetch(base + p, opts); return { status: r.status, type: r.headers.get("content-type") || "", text: await r.text() }; };

const page = await get("/");
check(page.status === 200 && /text\/html/.test(page.type) && /Viz Headless/.test(page.text) && /\/app\.js/.test(page.text) && /\/style\.css/.test(page.text), "GET / : the page, which loads app.js and style.css");
const rep = await get("/api/report");
let data = null;
try { data = JSON.parse(rep.text); } catch (e) { /* checked below */ }
check(rep.status === 200 && data && data.version === "1.240.66-pilot" && data.characters.length === 1, "GET /api/report : the run as JSON");
const pri = data && data.characters[0];
check(pri && pri.name === "VizPri" && pri.server === "EU IV" && pri.doing === "gscorpion" && pri.hp === 0.8, "the leader's card data: server, farm target, HP");
check(!/US_abcdefghij/.test(rep.text) && !/log_in/.test(rep.text), "the session key never reaches the web app");
check((await get("/api/health")).status === 200, "GET /api/health");
// phase B: the bots' state files
const liveEmpty = JSON.parse((await get("/api/live")).text);
check(Array.isArray(liveEmpty.characters) && liveEmpty.characters.length === 0, "GET /api/live without a live folder: no characters");
mkdirSync(path.join(dir, "live"));
writeFileSync(path.join(dir, "live", "VizWar.json"), JSON.stringify({ name: "VizWar", level: 75, drops: [] }));
writeFileSync(path.join(dir, "live", "VizPri.json"), JSON.stringify({ name: "VizPri", level: 72, drops: [] }));
writeFileSync(path.join(dir, "live", "VizMage.json.tmp"), "{ half");
writeFileSync(path.join(dir, "live", "VizMerch.json"), "{ half written");
const liveData = JSON.parse((await get("/api/live")).text);
check(liveData.characters.map((c) => c.name).join() === "VizPri,VizWar", "GET /api/live: the state files sorted by name; temp and unreadable files skipped");
check((await get("/nope")).status === 404, "unknown path: 404");
check((await get("/api/report", { method: "POST" })).status === 405, "POST: refused (read only in phase A)");

// phase C: the page's files from a fixed list, display names from caracAL's game data
const js = await get("/app.js"), css = await get("/style.css");
check(js.status === 200 && /javascript/.test(js.type) && /api\/live/.test(js.text), "GET /app.js");
check(css.status === 200 && /text\/css/.test(css.type), "GET /style.css");
check((await get("/server.mjs")).status === 404 && (await get("/../run.mjs")).status === 404 && (await get("/%2e%2e/run.mjs")).status === 404, "nothing else from the disk (server.mjs, ../run.mjs)");
const noNames = JSON.parse((await get("/api/names")).text);
check(noNames.version === null && Object.keys(noNames.items).length === 0, "GET /api/names without game files: empty (the page shows keys)");
mkdirSync(path.join(dir, "game_files", "18300"), { recursive: true });
mkdirSync(path.join(dir, "game_files", "18327"), { recursive: true });
writeFileSync(path.join(dir, "game_files", "18300", "data.js"), "var G = { items: { gem0: { name: 'Old Name' } }, monsters: {}, maps: {} };");
writeFileSync(path.join(dir, "game_files", "18327", "data.js"), "var G = { items: { gem0: { name: 'Raw Emerald' }, x: {}, fireblade: { name: 'Fiery Blade', upgrade: {} }, emberseal: { name: 'Ember Seal', skin: 'emberseal', compound: {} } }, " +
    "monsters: { arcticbee: { name: 'Arctic Bee' } }, maps: { winterland: { name: 'Winterland' } }, " +
    "positions: { gem0: ['', 13, 25], fireblade: ['', 1, 8], emberseal: ['items40', 3, 1], shade_helmet: ['', 0, 31], other: ['', 1, 1] }, " +
    "imagesets: { pack_20: { size: 20, rows: 64, columns: 16, file: '/images/tiles/items/pack_20vt8.png' }, items40: { size: 20, rows: 4, columns: 10, file: '/images/tiles/items/items_40_remastered.png?v=2' } } };");
const nm = JSON.parse((await get("/api/names")).text);
check(nm.version === "18327" && nm.items.gem0 === "Raw Emerald" && nm.monsters.arcticbee === "Arctic Bee" && nm.maps.winterland === "Winterland" && !("x" in nm.items),
    "GET /api/names: the newest game version's names (an entry without a name is left out)");
const ic = nm.icons;
check(ic && ic.skins.fireblade === "fireblade" && ic.skins.emberseal === "emberseal" && JSON.stringify(ic.positions.emberseal) === JSON.stringify(["items40", 3, 1]) &&
    ic.positions.shade_helmet && !ic.positions.other && ic.kinds.fireblade === "u" && ic.kinds.emberseal === "c",
    "icons: each item's skin and place, the empty-slot shades, upgrade / compound kind (nothing else)");
check(ic.sets.pack_20.url === "/img/pack_20.png" && ic.sets.items40.size === 20 && !/adventure\.land/.test(JSON.stringify(ic)), "icon sheets point to our own /img/, not to adventure.land");
// sprite sheets: from the cache folder (no internet in the test), only names from the game data
mkdirSync(path.join(dir, "web-cache"));
writeFileSync(path.join(dir, "web-cache", "18327-pack_20.png"), Buffer.from([137, 80, 78, 71]));
const png = await fetch(base + "/img/pack_20.png");
const pngBuf = Buffer.from(await png.arrayBuffer());
check(png.status === 200 && png.headers.get("content-type") === "image/png" && pngBuf[1] === 80, "GET /img/pack_20.png: the cached sheet");
check((await get("/img/nosuchset.png")).status === 404 && (await get("/img/..%2Fx.png")).status === 404, "an unknown sheet or a path: 404, nothing fetched");

// a request from outside the home network (the handler sees the socket's address)
const handler = server.listeners("request")[0];
let outside = null;
handler({ method: "GET", url: "/api/report", socket: { remoteAddress: "85.10.1.2" } },
    { writeHead: (code) => { outside = code; }, end: () => {} });
check(outside === 403, "a request from the internet: 403");

server.close();
rmSync(dir, { recursive: true, force: true });
console.log(failed ? failed + " FAILED" : "all ok");
process.exit(failed ? 1 : 0);
