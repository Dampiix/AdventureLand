// =====================================================================
// The web app's server (docs/headless/WEBAPP.md, phase A, 2026-11-30): started by headless/run.mjs next to caracAL.
// Only Node's own modules - nothing to install. Answers the home network only (private addresses), never the internet.
//   GET /             the page (headless/web/index.html)
//   GET /api/report   the run as data (scripts/caracal-report.mjs collect)
//   GET /api/live     the bots' state files (bot/lib/live.js: level, XP/h, gear, bag, drops, journal - phase B)
//   GET /api/health   { ok, now }
// Phase A only watches; steering (with the password from headless.json) comes in phase D.
// =====================================================================

import http from "node:http";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { collect } from "../../scripts/caracal-report.mjs";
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

export function createServer(dir) {
    dir = dir || DIR;
    return http.createServer((req, res) => {
        const send = (code, type, body) => {
            res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
            res.end(body);
        };
        if (!isPrivate(req.socket.remoteAddress)) return send(403, "text/plain; charset=utf-8", "home network only");
        if (req.method !== "GET") return send(405, "text/plain; charset=utf-8", "read only");
        const url = new URL(req.url, "http://x");
        try {
            if (url.pathname === "/" || url.pathname === "/index.html") return send(200, "text/html; charset=utf-8", readFileSync(path.join(HERE, "index.html")));
            if (url.pathname === "/api/report") return send(200, "application/json; charset=utf-8", JSON.stringify(collect(dir)));
            if (url.pathname === "/api/live") return send(200, "application/json; charset=utf-8", JSON.stringify({ now: Date.now(), characters: readLive(dir) }));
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
