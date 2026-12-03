// Tests for phase A of docs/headless/WEBAPP.md (2026-11-30): the launcher's settings and home-network check, and the web
// server (page, report as JSON, read only, home network only).
// Run: node scripts/test-headless-run.mjs
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync } from "node:fs";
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
writeFileSync(path.join(dir, "game_files", "18327", "data.js"), "var G = { craft: { emberseal: { items: [[6, 'x']] } }, items: { gem0: { name: 'Raw Emerald', e: 1, s: 9999 }, candycane: { name: 'Candy Cane', e: 1, s: 9999 }, snowball: {}, santasbelt: {}, glolipop: {}, ololipop: {}, x: {}, fireblade: { name: 'Fiery Blade', type: 'weapon', upgrade: {} }, emberseal: { name: 'Ember Seal', skin: 'emberseal', type: 'ring', compound: {} }, helmet: { name: 'Helmet', type: 'helmet', upgrade: {} } }, " +
    "classes: { warrior: { main_stat: 'str' }, merchant: { main_stat: 'dex' } }, " +
    "monsters: { arcticbee: { name: 'Arctic Bee', hp: 1000, xp: 500 }, gscorpion: { name: 'Scorpion', hp: 2000, skin: 'gscorpion' }, xscorpion: { name: 'Scorpion' }, cave_darkmage: { name: 'Dark Mage' }, crypt_bat: { name: 'Bat' } }, " +
    "maps: { winterland: { name: 'Winterland', monsters: [{ type: 'arcticbee' }] }, desertland: { name: 'Desertland', monsters: [{ type: 'gscorpion' }] }, crypt: { name: 'Crypt', instance: true, monsters: [{ type: 'crypt_bat' }] }, old_main: { name: 'Old Town', ignore: true, monsters: [{ type: 'xscorpion' }] } }, " +
    "sprites: { mcustom1: { file: '/images/tiles/monsters/custom1.png?v=6', columns: 4, rows: 2, matrix: [['arcticbee', null, null, 'gscorpion'], ['xscorpion']] }, armor1: { type: 'armor', file: '/x.png', columns: 1, rows: 1, matrix: [['crypt_bat']] } }, " +
    "images: { '/images/tiles/monsters/custom1.png': { width: 720, height: 512 }, '/x.png': { width: 10, height: 10 } }, " +
    "drops: { monsters: { gscorpion: [[0.01, 'gem0'], [0.5, 'seashell']], arcticbee: [[0.5, 'open', 'box1']], crypt_bat: [[1, 'gem0']] }, box1: [[3, 'gem0'], [1, 'x']], maps: { desertland: [[0.001, 'gem0']] } }, " +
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
// the Monsters page's list: every monster, reachable or why not, its picture's place
const ms = JSON.parse((await get("/api/monsters")).text);
check(Object.keys(ms).length === 5 && ms.gscorpion.name === "Scorpion" && ms.xscorpion.name === "Scorpion", "GET /api/monsters: every monster, also the ones sharing a name");
check(ms.gscorpion.reach === "ok" && ms.gscorpion.maps.join() === "desertland" && ms.arcticbee.hp === 1000 && ms.arcticbee.xp === 500, "a reachable monster: its maps, HP, XP");
check(/Cave of Many Dreams/.test(ms.cave_darkmage.reach) && ms.crypt_bat.reach.includes("instance or a hidden map (crypt)") && ms.xscorpion.reach.includes("hidden map (old_main)"),
    "unreachable ones say why: the Cave of Many Dreams, an instance, a map the game hides");
const gs = ms.gscorpion.sprite;
check(gs && gs.sheet === "m_mcustom1" && gs.W === 720 && gs.w === 60 && gs.h === 64 && gs.x === 3 * 180 + 60 && gs.y === 0, "picture: the middle frame of its block, as the game cuts it (720 / (4 x 3) = 60 wide; no dimensions: the whole frame)");
check(ms.crypt_bat.sprite === null, "an armor sheet is no monster picture");
// phase E: the leader's team model and where an item drops (the bot's drop arithmetic)
check(JSON.parse((await get("/api/model")).text).at === null, "GET /api/model without the leader's file: empty");
writeFileSync(path.join(dir, "live", "team-model.json"), JSON.stringify({ at: 123, leader: "VizPri", monsters: { gscorpion: { ok: true, killsPerHour: 400, goldPerHour: 1e6 }, arcticbee: { ok: false, why: "abilities: burn", killsPerHour: 1000 } } }));
check(JSON.parse((await get("/api/model")).text).monsters.gscorpion.killsPerHour === 400, "GET /api/model: the leader's team model");
check(JSON.parse((await get("/api/live")).text).characters.every((c) => c.name !== undefined && !c.monsters), "the model file is not taken for a character's state file");
const gem = JSON.parse((await get("/api/item?name=gem0")).text);
const src = Object.fromEntries(gem.sources.map((x) => [x.monster, x]));
check(gem.name === "Raw Emerald" && Math.abs(src.gscorpion.perKill - 0.011) < 1e-9 && src.gscorpion.own === 0.01 && src.gscorpion.mapName === "desertland",
    "GET /api/item: the monster's own drop plus the map-wide drop of its map (0.01 + 0.001)");
check(Math.abs(src.arcticbee.perKill - 0.375) < 1e-9, "a drop through a table ('open'): 0.5 x 3/4");
check(Math.abs(src.gscorpion.hoursPerCopy - 1 / (0.011 * 400)) < 1e-9 && src.arcticbee.hoursPerCopy !== null, "hours per copy from the model's kills per hour");
check(gem.sources[0].reach === "ok" && gem.sources[gem.sources.length - 1].monster === "crypt_bat", "reachable sources first, the instance-only one last");
check((await get("/api/item?name=nothing")).status === 404, "an unknown item: 404");
// sprite sheets: from the cache folder (no internet in the test), only names from the game data
mkdirSync(path.join(dir, "web-cache"));
writeFileSync(path.join(dir, "web-cache", "18327-pack_20.png"), Buffer.from([137, 80, 78, 71]));
const png = await fetch(base + "/img/pack_20.png");
const pngBuf = Buffer.from(await png.arrayBuffer());
check(png.status === 200 && png.headers.get("content-type") === "image/png" && pngBuf[1] === 80, "GET /img/pack_20.png: the cached sheet");
writeFileSync(path.join(dir, "web-cache", "18327-m_mcustom1.png"), Buffer.from([137, 80, 78, 71]));
check((await fetch(base + "/img/m_mcustom1.png")).status === 200, "GET /img/m_mcustom1.png: a monster sheet (cached)");
check((await get("/img/nosuchset.png")).status === 404 && (await get("/img/..%2Fx.png")).status === 404, "an unknown sheet or a path: 404, nothing fetched");

// phase D: steering - off without a password, login cookie, the X-Viz header, the whitelist, the command files
const postJ = async (p, body, headers) => {
    const r = await fetch(base + p, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, headers || {}), body: JSON.stringify(body) });
    return { status: r.status, cookie: r.headers.get("set-cookie"), json: await r.json().catch(() => null) };
};
const V = { "X-Viz": "1" };
writeFileSync(path.join(dir, "headless.json"), JSON.stringify({ port: 925, password: "" }));
check((await postJ("/api/command", { cmd: "ponty" }, V)).status === 403, "no password in headless.json: steering is off");
let st = JSON.parse((await get("/api/settings")).text);
check(st.canSteer === false && st.loggedIn === false && st.config.policy.phoenix && st.leader === "VizPri", "GET /api/settings: steering off, config.js's values (policy, leader)");
writeFileSync(path.join(dir, "headless.json"), JSON.stringify({ port: 925, password: "geheim" }));
check((await postJ("/api/login", { password: "falsch" }, V)).status === 401, "a wrong password: 401");
const login = await postJ("/api/login", { password: "geheim" }, V);
const cookie = (login.cookie || "").split(";")[0];
check(login.status === 200 && /^vizhl=[0-9a-f]{64}$/.test(cookie) && /HttpOnly/.test(login.cookie) && /SameSite=Strict/.test(login.cookie), "the right password: an HttpOnly, SameSite cookie");
const C = { "X-Viz": "1", Cookie: cookie };
check((await postJ("/api/command", { cmd: "ponty" }, { Cookie: cookie })).status === 403, "without the X-Viz header (another site's form): refused");
check((await postJ("/api/command", { cmd: "ponty" }, V)).status === 401, "without the cookie: log in first");
st = JSON.parse((await (await fetch(base + "/api/settings", { headers: { Cookie: cookie } })).text()));
check(st.canSteer === true && st.loggedIn === true, "GET /api/settings with the cookie: logged in");
const sent = await postJ("/api/command", { cmd: "set", key: "targeting.farm", value: "arcticbee" }, C);
check((await postJ("/api/command", { cmd: "set", key: "targeting.farm", value: ["gscorpion", "arcticbee"] }, C)).status === 200, "a farm list: sent");
check((await postJ("/api/command", { cmd: "set", key: "targeting.farm", value: ["gscorpion", "gscorpion"] }, C)).status === 400, "a farm list with a repeat: refused");
const files = existsSync(path.join(dir, "commands")) ? readdirSync(path.join(dir, "commands")) : [];
const cmdFile = files.length ? JSON.parse(readFileSync(path.join(dir, "commands", files[0]), "utf8")) : null;
check(sent.status === 200 && cmdFile && cmdFile.to === "*" && cmdFile.cmd === "set" && cmdFile.args[0] === "targeting.farm" && cmdFile.args[1] === "\"arcticbee\"" && cmdFile.from === "web app",
    "set farm target: a command file for the bots (to *, the value as JSON)");
check((await postJ("/api/command", { cmd: "set", key: "targeting.farm", value: "dragon" }, C)).status === 400, "an unknown monster: refused by the server too");
check((await postJ("/api/command", { cmd: "set", key: "merchantRole.goldReserve", value: 0 }, C)).status === 400, "a setting not on the list: refused");
check((await postJ("/api/command", { cmd: "set", key: "events.policy.phoenix", value: "never" }, C)).status === 200, "a boss policy: sent");
const man = await postJ("/api/command", { cmd: "manual", on: true }, C);
check(man.status === 200 && man.json.sent.to === "VizPri" && man.json.sent.args[0] === "on", "manual on: to the leader");
check((await postJ("/api/command", { cmd: "release", name: "Stranger" }, C)).status === 400 && (await postJ("/api/command", { cmd: "release", name: "VizWar" }, C)).status === 200, "release: our characters only");
check((await postJ("/api/command", { cmd: "eval", code: "x" }, C)).status === 400, "any other command: refused");
const rr = await postJ("/api/command", { cmd: "ratereset" }, C);
check(rr.status === 200 && rr.json.sent.to === "*" && rr.json.sent.cmd === "ratereset", "v1.240.108: the Overview's Reset - to any one bot");
// 2026-12-02: the Merchant, Market and History pages (pages.mjs)
const mv = JSON.parse((await get("/api/merchant")).text);
check(Array.isArray(mv.flow) && Array.isArray(mv.jobs) && Array.isArray(mv.bank) && typeof mv.wishes === "object", "GET /api/merchant: flow, ladder jobs, bank, wishes");
const kv = JSON.parse((await get("/api/market")).text);
check(Array.isArray(kv.rounds) && Array.isArray(kv.bought) && Array.isArray(kv.finds) && Array.isArray(kv.sales), "GET /api/market: Ponty rounds, purchases, finds, sales");
const { sampleNow } = await import("../headless/web/pages.mjs");
const smp = sampleNow(dir, () => [{ name: "VizPri", at: Date.now(), level: 70, xp: 5, max_xp: 10, gold: 9, xpPerHour: 100, chests: { count: 3, gold: 30, spanMs: 3600000 } }]);
const hv = JSON.parse((await get("/api/history?h=6")).text);
check(smp && hv.samples.length >= 1 && hv.samples[hv.samples.length - 1].chars.VizPri.xph === 100, "GET /api/history: the 5-min samples (one written here)");
// v1.240.91: the pots' + / - / Reset on the Merchant page
check(mv.budget && mv.budget.adjust && mv.budget.adjust.gear === 0 && mv.budget.adjust.ladder === 0, "GET /api/merchant: what the player added to the pots");
const pot = await postJ("/api/command", { cmd: "budget", pot: "gear", amount: 10000000 }, C);
check(pot.status === 200 && pot.json.sent.to === "VizMerch" && pot.json.sent.cmd === "budget" && pot.json.sent.args.join() === "gear,10000000" &&
    (await postJ("/api/command", { cmd: "budget", pot: "ladder", amount: -5000000 }, C)).status === 200 && (await postJ("/api/command", { cmd: "budget", pot: "gear", amount: "reset" }, C)).status === 200,
    "gear pot +10M, ladder pot -5M, reset: to the merchant");
check((await Promise.all([{ pot: "x", amount: 1 }, { pot: "gear", amount: 0 }, { pot: "gear", amount: 1.5 }, { pot: "gear", amount: 6e8 }, { pot: "gear", amount: "all" }, { pot: "gear" }]
    .map((b) => postJ("/api/command", Object.assign({ cmd: "budget" }, b), C)))).every((r) => r.status === 400), "an unknown pot or a bad amount: refused");
check((await postJ("/api/command", { cmd: "budget", pot: "gear", amount: 1000000 }, V)).status === 401, "a pot change without the login: refused");
// v1.240.90: the Lists page - sell entries and hold switches per item
const lv = JSON.parse((await get("/api/lists")).text);
const lrow = (n) => lv.sell.find((x) => x.name === n), erow = (n) => lv.exchange.find((x) => x.name === n);
check(lrow("snowball") && lrow("santasbelt").rule.keep === 1 && !lrow("glolipop") && erow("gem0").state === "hold" && erow("candycane").state === "exchange" && lv.waitMs === 600000,
    "GET /api/lists: the sell list with keep, held gems, exchanged Candy Canes; no Lolipop Mace on the sell list");
check(erow("gem0").canExchange && (lv.usedIn.x || []).includes("emberseal") && !erow("x"), "what is crafted with an item; a material without an entry is not on the hold list");
check((await postJ("/api/command", { cmd: "set", key: "workshop.exchange.holdLive.x", value: true }, C)).status === 200, "any item can be held (v1.240.94)");
const sellKey = "merchantRole.sellLive.ololipop";
check((await postJ("/api/command", { cmd: "set", key: sellKey, value: { keep: 1, maxLevel: 0 } }, C)).status === 200 && (await postJ("/api/command", { cmd: "set", key: sellKey, value: false }, C)).status === 200 &&
    (await postJ("/api/command", { cmd: "clear", key: sellKey }, C)).status === 200, "a sell entry for any item, never sell, cleared: sent");
check((await postJ("/api/command", { cmd: "set", key: sellKey, value: { keep: -1, maxLevel: 0 } }, C)).status === 400 && (await postJ("/api/command", { cmd: "set", key: "merchantRole.sellLive.nosuchitem", value: false }, C)).status === 400,
    "a bad value or an unknown item: refused");
check((await postJ("/api/command", { cmd: "set", key: "workshop.exchange.holdLive.gem0", value: false }, C)).status === 200 && (await postJ("/api/command", { cmd: "set", key: "workshop.exchange.holdLive.gem0", value: 1 }, C)).status === 400,
    "a hold switch: true / false only");
check((await postJ("/api/command", { cmd: "set", key: "merchantRole.sellLive.snowball", value: "off" }, C)).status === 200 && (await postJ("/api/command", { cmd: "set", key: "merchantRole.sellLive.snowball", value: "on" }, C)).status === 400 &&
    lrow("snowball").removed === false, "a config.js sell entry can be removed (v1.240.95)");
check((await postJ("/api/command", { cmd: "set", key: sellKey, value: false }, V)).status === 401, "a sell entry without the login: refused");
// v1.240.75: the Gear page - ladder slots and swap sets as live settings, checked like the bot does
const gv = JSON.parse((await get("/api/gear")).text);
check(gv.slots.helmet && gv.items.helmet && gv.items.helmet[1] === 12 && gv.items.emberseal[0] === "ring" && Array.isArray(gv.swapSets) && gv.rules.luck && gv.rules.aoe,
    "GET /api/gear: the ladders, the swap sets, the rules, the items per slot with their highest level");
check((await postJ("/api/command", { cmd: "set", key: "gearPlan.ladders.slots.helmet", value: [{ for: "VizWar", ladder: [["helmet", 8]] }, { ladder: [["helmet", 8]] }] }, C)).status === 200,
    "a helmet ladder with an entry for one character: sent");
check((await postJ("/api/command", { cmd: "set", key: "gearPlan.ladders.slots.helmet", value: [{ ladder: [["emberseal", 2]] }] }, C)).status === 400, "a ring on the helmet ladder: refused");
check((await postJ("/api/command", { cmd: "set", key: "gearPlan.ladders.slots.helmet", value: [{ for: "Stranger", ladder: [["helmet", 8]] }] }, C)).status === 400, "a character that isn't ours: refused");
check((await postJ("/api/command", { cmd: "set", key: "gearPlan.ladders.slots.elixir", value: [{ ladder: [["fireblade", 8]] }] }, C)).status === 400, "a slot config.js has no ladder for: refused");
check((await postJ("/api/command", { cmd: "set", key: "gearPlan.ladders.weapons", value: false }, C)).status === 200, "the weapon ladders' switch (v1.240.77): sent");
check((await postJ("/api/command", { cmd: "set", key: "gearPlan.swapSets", value: [{ for: "warrior", rule: "aoe", slots: { mainhand: [["fireblade", 8]] } }] }, C)).status === 200, "swap sets: sent");
check((await postJ("/api/command", { cmd: "set", key: "gearPlan.swapSets", value: [{ for: "warrior", rule: "whenever", slots: { mainhand: [["fireblade", 8]] } }] }, C)).status === 400, "swap sets with an unknown rule: refused");
check((await postJ("/api/command", { cmd: "clear", key: "gearPlan.swapSets" }, C)).status === 200, "swap sets back to config.js: sent");
const big = await fetch(base + "/api/command", { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, C), body: "x".repeat(70000) }).then((r) => r.status).catch(() => "closed");
check(big !== 200, "a body over 64 KB: not taken (" + big + ")");
check((await postJ("/api/logout", {}, C)).cookie.includes("Max-Age=0"), "log out: the cookie is cleared");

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
