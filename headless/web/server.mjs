// =====================================================================
// The web app's server (docs/headless/WEBAPP.md, phase A, 2026-11-30): started by headless/run.mjs next to caracAL.
// Only Node's own modules - nothing to install. Answers the home network only (private addresses), never the internet.
//   GET /             the pages (headless/web/index.html, app.js, style.css - a fixed list)
//   GET /api/report   the run as data (scripts/caracal-report.mjs collect)
//   GET /api/live     the bots' state files (bot/caracal/live.js: level, XP/h, gear, bag, drops, journal - phase B)
//   GET /api/names    item, monster and map names and the item icons' places from caracAL's game data (phase C)
//   GET /api/model    the leader's team model per monster: safe or why not, kills / XP / gold per hour (phase E)
//   GET /api/item?name=<key>  where an item drops: chance per kill, reachable, hours per copy (phase E)
//   GET /api/monsters every monster: name, key, HP, XP, maps, reachable or why not, its picture's place (Monsters page)
//   GET /img/<set>.png  a game sprite sheet (items: G.imagesets, monsters: m_<G.sprites>), fetched once from adventure.land into <caracAL>/web-cache
//   GET /api/settings what the Control page shows: config.js and the live settings, logged in or not (phase D)
//   GET /api/gear     the Gear page (v1.240.75): ladders and swap sets from config.js and live, the characters' classes
//                     and worn gear, the items that fit each slot, problems, the sell protection list
//   POST /api/login, /api/logout, /api/command   steering with the password from headless.json (steer.mjs, phase D)
//   GET /api/merchant, /api/market, /api/history?h=24   the Merchant, Market and History pages (pages.mjs, 2026-12-02)
//   GET /api/lists    the Lists page: sell entries, exchange / hold switches (pages.mjs, v1.240.90)
//   GET /api/gold?h=24  the team's gold over time (pages.mjs)
// The data views live in views.mjs and pages.mjs (v1.240.105); this file routes, serves and guards.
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
import { readLive, gameNames, gameMonsters, readModel, itemInfo, spriteSheet, gearCtx, gearView } from "./views.mjs"; // the data views (v1.240.105)
import { merchantView, listsView, marketView, readHistory, startHistory, goldView } from "./pages.mjs";
import { DIR, settings, isPrivate } from "../run.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

// Steering (phase D, steer.mjs): login / logout and commands, JSON bodies up to 64 KB (a whole swap set list). A command needs the login cookie
// and the X-Viz header (a page of another site can't send it), and goes to the bots as a command file.
function steerRequest(dir, req, res, route, send) {
    let body = "", tooBig = false;
    req.on("data", (d) => { body += d; if (body.length > 65536) { tooBig = true; req.destroy(); } });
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
        const made = steer.makeCommand(data, steer.repoConfig(), gameNames(dir).monsters, gearCtx(dir));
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
            if (url.pathname === "/api/monsters") return send(200, "application/json; charset=utf-8", JSON.stringify(gameMonsters(dir)));
            if (url.pathname === "/api/model") return send(200, "application/json; charset=utf-8", JSON.stringify(readModel(dir)));
            if (url.pathname === "/api/item") {
                const info = itemInfo(dir, String(url.searchParams.get("name") || ""));
                return info ? send(200, "application/json; charset=utf-8", JSON.stringify(info)) : send(404, "application/json; charset=utf-8", JSON.stringify({ error: "no such item" }));
            }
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
            if (url.pathname === "/api/gear") return send(200, "application/json; charset=utf-8", JSON.stringify(gearView(dir)));
            if (url.pathname === "/api/merchant") return send(200, "application/json; charset=utf-8", JSON.stringify(merchantView(dir, steer.repoConfig())));
            if (url.pathname === "/api/lists") {
                const G = gearCtx(dir).G;
                if (!G) return send(503, "application/json; charset=utf-8", JSON.stringify({ error: "no game data" }));
                return send(200, "application/json; charset=utf-8", JSON.stringify(listsView(dir, steer.repoConfig(), G, steer.liveSettings, readLive(dir))));
            }
            if (url.pathname === "/api/market") return send(200, "application/json; charset=utf-8", JSON.stringify(marketView(dir)));
            if (url.pathname === "/api/history") return send(200, "application/json; charset=utf-8", JSON.stringify({ now: Date.now(), samples: readHistory(dir, Math.min(168, Math.max(1, Number(url.searchParams.get("h")) || 24))) }));
            if (url.pathname === "/api/gold") return send(200, "application/json; charset=utf-8", JSON.stringify(goldView(dir, steer.repoConfig(), Math.min(168, Math.max(1, Number(url.searchParams.get("h")) || 24)))));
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
    startHistory(DIR, readLive, (steer.repoConfig().account || {}).merchant); // the History page: a sample of every character every 5 min
}
