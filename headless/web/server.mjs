// =====================================================================
// The web app's server (docs/headless/WEBAPP.md, phase A, 2026-11-30): started by headless/run.mjs next to caracAL.
// Only Node's own modules - nothing to install. Answers the home network only (private addresses), never the internet.
//   GET /             the pages (headless/web/index.html, app.js, style.css - a fixed list)
//   GET /api/report   the run as data (scripts/caracal-report.mjs collect)
//   GET /api/live     the bots' state files (bot/lib/live.js: level, XP/h, gear, bag, drops, journal - phase B)
//   GET /api/names    item, monster and map names and the item icons' places from caracAL's game data (phase C)
//   GET /img/<set>.png  a game sprite sheet, fetched once from adventure.land into <caracAL>/web-cache
//   GET /api/settings what the Control page shows: config.js and the live settings, logged in or not (phase D)
//   POST /api/login, /api/logout, /api/command   steering with the password from headless.json (steer.mjs, phase D)
//   GET /api/health   { ok, now }
// Watching needs no login; steering needs the password (none set: steering is off).
// =====================================================================

import http from "node:http";
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import crypto from "node:crypto";
import { collect, readStore } from "../../scripts/caracal-report.mjs";
import * as steer from "./steer.mjs";
import { DIR, settings, isPrivate } from "../run.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

// The bots' state files (bot/lib/live.js, phase B): <caracAL>/live/<name>.json, every 5 s. A file that can't be read
// right now (being replaced) is skipped this round.
export function readLive(dir) {
    const d = path.join(dir, "live");
    if (!existsSync(d)) return [];
    return readdirSync(d).filter((f) => /^\w+\.json$/.test(f)).map((f) => {
        try { return JSON.parse(readFileSync(path.join(d, f), "utf8")); } catch (e) { return null; }
    }).filter(Boolean).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

// Display names from caracAL's copy of the game data (game_files/<newest version>/data.js), read once per version:
// item, monster and map keys -> their names (never invented names: an unknown key stays as it is).
let namesCache = null;
export function gameNames(dir) {
    const gf = path.join(dir, "game_files");
    if (!existsSync(gf)) return { version: null, items: {}, monsters: {}, maps: {} };
    const versions = readdirSync(gf).filter((v) => /^\d+$/.test(v) && existsSync(path.join(gf, v, "data.js"))).sort((a, b) => Number(b) - Number(a));
    if (!versions.length) return { version: null, items: {}, monsters: {}, maps: {} };
    if (namesCache && namesCache.dir === dir && namesCache.version === versions[0]) return namesCache.names;
    const G = new Function(readFileSync(path.join(gf, versions[0], "data.js"), "utf8") + "\n;return G;")();
    const pick = (o) => { const out = {}; Object.keys(o || {}).forEach((k) => { if (o[k] && o[k].name) out[k] = o[k].name; }); return out; };
    // Item icons as the game draws them (html.js item_container): skin -> [sprite sheet, column, row] in G.positions,
    // the sheet in G.imagesets ({ size, columns, rows, file }). Only what items and the empty-slot shades use.
    const skins = {}, positions = {}, kinds = {};
    Object.keys(G.items || {}).forEach((k) => {
        const it = G.items[k];
        const skin = it && (it.skin || k);
        if (!skin || !G.positions || !G.positions[skin]) return;
        skins[k] = skin;
        positions[skin] = G.positions[skin];
        kinds[k] = it.upgrade ? "u" : it.compound ? "c" : "";
    });
    Object.keys(G.positions || {}).forEach((p) => { if (/^shade/.test(p)) positions[p] = G.positions[p]; });
    const sets = {};
    Object.keys(G.imagesets || {}).forEach((s) => {
        const x = G.imagesets[s];
        if (x && x.file && x.size) sets[s] = { size: x.size, columns: x.columns, rows: x.rows, url: "/img/" + s + ".png" };
    });
    const names = { version: versions[0], items: pick(G.items), monsters: pick(G.monsters), maps: pick(G.maps), icons: { skins: skins, kinds: kinds, positions: positions, sets: sets } };
    namesCache = { dir: dir, version: versions[0], names: names, files: Object.fromEntries(Object.keys(G.imagesets || {}).filter((s) => G.imagesets[s].file).map((s) => [s, G.imagesets[s].file])) };
    return names;
}

// A sprite sheet of the game (/img/<set>.png): fetched once from adventure.land into <caracAL>/web-cache, then served
// from there. Only the sheets the game data names (G.imagesets) - no other address can be asked for.
async function spriteSheet(dir, set) {
    gameNames(dir);
    const file = namesCache && namesCache.files[set];
    if (!file) return null;
    const cacheDir = path.join(dir, "web-cache");
    const local = path.join(cacheDir, namesCache.version + "-" + set + ".png");
    if (existsSync(local)) return readFileSync(local);
    const r = await fetch("https://adventure.land" + file);
    if (!r.ok) throw new Error("adventure.land answered " + r.status + " for " + set);
    const buf = Buffer.from(await r.arrayBuffer());
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(local, buf);
    return buf;
}

// Steering (phase D, steer.mjs): login / logout and commands, JSON bodies up to 4 KB. A command needs the login cookie
// and the X-Viz header (a page of another site can't send it), and goes to the bots as a command file.
function steerRequest(dir, req, res, route, send) {
    let body = "", tooBig = false;
    req.on("data", (d) => { body += d; if (body.length > 4096) { tooBig = true; req.destroy(); } });
    req.on("end", () => {
        if (tooBig) return;
        let data = {};
        try { data = body ? JSON.parse(body) : {}; } catch (e) { return send(400, "application/json; charset=utf-8", JSON.stringify({ error: "not JSON" })); }
        const s = settings(dir);
        const json = (code, obj, cookie) => {
            const h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
            if (cookie) h["Set-Cookie"] = cookie;
            res.writeHead(code, h);
            res.end(JSON.stringify(obj));
        };
        if (!s.password) return json(403, { error: "steering is off: set a password in headless.json (caracAL folder)" });
        if (req.headers["x-viz"] !== "1") return json(403, { error: "missing header" });
        if (route === "/api/logout") return json(200, { ok: true }, steer.logoutCookie());
        if (route === "/api/login") {
            const a = Buffer.from(steer.token(String(data.password || ""))), b = Buffer.from(steer.token(s.password));
            if (a.length === b.length && crypto.timingSafeEqual(a, b)) return json(200, { ok: true }, steer.loginCookie(s));
            return setTimeout(() => json(401, { error: "wrong password" }), 800); // slows guessing down
        }
        if (!steer.loggedIn(req, s)) return json(401, { error: "log in first" });
        const made = steer.makeCommand(data, steer.repoConfig(), gameNames(dir).monsters);
        if (made.error) return json(400, { error: made.error });
        steer.writeCommand(dir, made.command);
        return json(200, { ok: true, sent: made.command });
    });
}

// The page's own files - a fixed list, nothing else from the disk.
const STATIC = { "/": ["index.html", "text/html"], "/index.html": ["index.html", "text/html"], "/app.js": ["app.js", "text/javascript"], "/style.css": ["style.css", "text/css"] };

export function createServer(dir) {
    dir = dir || DIR;
    return http.createServer((req, res) => {
        const send = (code, type, body) => {
            res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
            res.end(body);
        };
        if (!isPrivate(req.socket.remoteAddress)) return send(403, "text/plain; charset=utf-8", "home network only");
        const url = new URL(req.url, "http://x");
        if (req.method === "POST" && /^\/api\/(login|logout|command)$/.test(url.pathname)) return steerRequest(dir, req, res, url.pathname, send);
        if (req.method !== "GET") return send(405, "text/plain; charset=utf-8", "not allowed");
        try {
            const file = STATIC[url.pathname];
            if (file) return send(200, file[1] + "; charset=utf-8", readFileSync(path.join(HERE, file[0])));
            if (url.pathname === "/api/names") return send(200, "application/json; charset=utf-8", JSON.stringify(gameNames(dir)));
            const img = /^\/img\/(\w+)\.png$/.exec(url.pathname);
            if (img) {
                spriteSheet(dir, img[1]).then((buf) => {
                    if (!buf) return send(404, "text/plain; charset=utf-8", "no such sprite sheet");
                    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "max-age=86400", "X-Content-Type-Options": "nosniff" });
                    res.end(buf);
                }).catch((e) => send(502, "text/plain; charset=utf-8", "sprite sheet: " + e.message));
                return;
            }
            if (url.pathname === "/api/report") return send(200, "application/json; charset=utf-8", JSON.stringify(collect(dir)));
            if (url.pathname === "/api/live") return send(200, "application/json; charset=utf-8", JSON.stringify({ now: Date.now(), characters: readLive(dir) }));
            if (url.pathname === "/api/settings") return send(200, "application/json; charset=utf-8", JSON.stringify(steer.settingsView(steer.repoConfig(), readStore(dir), settings(dir), req)));
            if (url.pathname === "/api/health") return send(200, "application/json; charset=utf-8", JSON.stringify({ ok: true, now: Date.now() }));
            return send(404, "text/plain; charset=utf-8", "not found");
        } catch (e) {
            return send(500, "text/plain; charset=utf-8", "error: " + (e && e.message));
        }
    });
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
    const s = settings();
    createServer().listen(s.port, s.listen, () => console.log(new Date().toISOString() + " web app on " + s.listen + ":" + s.port + " for " + DIR));
}
