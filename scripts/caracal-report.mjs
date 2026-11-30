// =====================================================================
// caracAL report (player request 2026-11-30, after v1.240.64): how the headless team is doing, read only from what caracAL
// writes anyway - its log (logs/caracAL.log.jsonl*) and its storage (localStorage/caraGarage.jsonl). Nothing is sent to
// the game. collect(dir) returns the run as data (the web app, headless/web/server.mjs), report(dir) the text for
// `node scripts/caracal.mjs report`.
//   - since caracAL's last start: per character server, heartbeat age, level, XP/h, what it does, starts split into
//     server hops / takes / watchdog restarts / login retries / unplanned restarts (crashes)
//   - deaths, caught errors, the last warnings, the last Ponty round, the merchant's gold since the start
// The session key never appears: login lines are skipped and every line is masked.
// =====================================================================

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";

export const mask = (s) => String(s).replace(/US_[A-Za-z0-9_-]{6,}/g, "US_xxxx").replace(/[0-9a-f]{40,}/g, "<hex>").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const hhmm = (t) => new Date(t).toTimeString().slice(0, 5);
const ago = (ms) => ms < 90000 ? Math.round(ms / 1000) + " s" : ms < 5400000 ? Math.round(ms / 60000) + " min" : (ms / 3600000).toFixed(1) + " h";
const human = (n) => n == null || !isFinite(n) ? "?" : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + "M" : Math.abs(n) >= 1e3 ? Math.round(n / 1e3) + "k" : String(Math.round(n));
function parseJson(s) { try { return typeof s === "string" ? JSON.parse(s) : s; } catch (e) { return null; } }

// Log lines of caracAL's current run (since the coordinator's last start), oldest first.
export function readLog(dir) {
    const ld = path.join(dir, "logs");
    if (!existsSync(ld)) return { start: null, lines: [] };
    const files = readdirSync(ld).filter((f) => /^caracAL\.log\.jsonl/.test(f)).map((f) => path.join(ld, f))
        .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs);
    const all = [];
    for (const f of files) {
        for (const l of readFileSync(f, "utf8").split("\n")) {
            if (!l || l[0] !== "{") continue;
            const j = parseJson(l);
            if (j && j.time) all.push({ t: j.time, who: j.cname || "", col: j.col || "", msg: String(j.msg || "") });
        }
    }
    all.sort((a, b) => a.t - b.t);
    let from = 0;
    all.forEach((x, i) => { if (!x.who && /^localStorage migrat/.test(x.msg)) from = i; });
    const lines = all.slice(from);
    return { start: lines.length ? lines[0].t : null, lines: lines };
}

export function readStore(dir) {
    const f = path.join(dir, "localStorage", "caraGarage.jsonl");
    const kv = {};
    if (!existsSync(f)) return kv;
    for (const l of readFileSync(f, "utf8").split("\n")) { const j = parseJson(l); if (j) Object.assign(kv, j); }
    const out = {};
    Object.keys(kv).forEach((k) => { if (k.startsWith("cstore_")) out[k.slice(7)] = parseJson(kv[k]); });
    return out;
}

// The run as data (the web app's overview, phase A of docs/headless/WEBAPP.md); report() below turns it into text.
export function collect(dir, now) {
    now = now || Date.now();
    const { start, lines } = readLog(dir);
    const st = readStore(dir);
    if (!start) return { start: null, now: now, characters: [] };
    const names = Array.from(new Set(lines.filter((x) => /^starting \w+ running/.test(x.msg)).map((x) => x.msg.split(" ")[1])));
    // levels and XP/h from the bot's shared stats
    const level = {}, xph = {};
    Object.keys(st).filter((k) => k.startsWith("bot_team_stats:")).forEach((k) => {
        Object.keys(st[k] || {}).forEach((n) => { const s = st[k][n] && st[k][n].s; if (s && s.level) level[n] = s.level; });
    });
    Object.keys(st).filter((k) => k.startsWith("workshop_values:")).forEach((k) => {
        Object.keys(st[k] || {}).forEach((n) => { if (st[k][n] && st[k][n].xpPerHour) xph[n] = st[k][n].xpPerHour; });
    });
    let version = null;
    lines.forEach((x) => { const m = /\[bot\] v([\d.]+-\w+) /.exec(x.msg); if (m) version = m[1]; });

    const characters = names.map((n) => {
        const mine = lines.filter((x) => x.who === n);
        const starts = lines.filter((x) => x.msg.indexOf("starting " + n + " running") === 0).length;
        const hops = mine.filter((x) => /\[caracal\] hop to /.test(x.msg)).length;
        const takes = lines.filter((x) => x.msg.indexOf("[caracal] command: taking " + n + " ") >= 0).length;
        const watchdog = lines.filter((x) => new RegExp("\\[caracal\\] watchdog: " + n + " ").test(x.msg)).length;
        const login = lines.filter((x) => x.msg.indexOf(n + " exited before reaching the game") === 0).length;
        const reloads = mine.filter((x) => /^game not loaded after/.test(x.msg)).length;
        // a login over 14 s logs both "game not loaded" and "exited before reaching the game": one retry
        const retries = Math.max(login, reloads);
        const unplanned = Math.max(0, starts - 1 - hops - takes - watchdog - retries);
        const beat = st["bot_beat:" + n];
        let doing = null, doingAt = null;
        for (let i = mine.length - 1; i >= 0; i--) {
            const m = /\[target\] (?:farm target|now): (.+?)(?: \(|$)/.exec(mine[i].msg) || /\[party\] team goal: (.+)$/.exec(mine[i].msg);
            if (m) { doing = m[1]; doingAt = mine[i].t; break; }
        }
        if (beat && beat.role === "merchant") {
            const last = [...mine].reverse().find((x) => /\[(merchant|scout|workshop)\] /.test(x.msg) && !/ladder /.test(x.msg));
            doing = last ? mask(last.msg.replace(/^\w+: /, "")).slice(0, 80) : null;
            doingAt = last ? last.t : null;
        }
        return {
            name: n, server: beat ? beat.server : null, role: beat ? beat.role : null, beatAt: beat ? beat.at : null, rip: !!(beat && beat.rip),
            hp: beat && beat.hp != null ? beat.hp : null, level: level[n] || null, xpPerHour: xph[n] || null, starts: starts,
            restarts: { hops: hops, takes: takes, watchdog: watchdog, retries: retries, unplanned: unplanned }, doing: doing, doingAt: doingAt,
        };
    });

    // merchant gold since the start (the workshop's income samples)
    let merchantGold = null;
    const inc = Object.keys(st).filter((k) => k.startsWith("workshop_income:")).map((k) => st[k]).find(Boolean);
    if (inc && inc.samples && inc.samples.length) {
        const s = inc.samples;
        const first = s.find((x) => x.t >= start) || s[s.length - 1];
        const lastGold = inc.lastGold != null ? inc.lastGold : s[s.length - 1].gold;
        merchantGold = { now: lastGold, change: lastGold - first.gold, since: first.t };
    }
    // the last Ponty round
    const rl = st["bot_ponty_round_log"];
    const lastRound = Array.isArray(rl) && rl.length ? rl[rl.length - 1] : null;
    const ponty = lastRound && lastRound.visits ? { at: lastRound.at, servers: lastRound.visits.length, bought: lastRound.visits.reduce((a, v) => a + (v.bought || 0), 0) } : null;
    // our own deaths: the fighter logs "[death] last 10 s: ..." each time (combat/meters.js)
    const deathLines = lines.filter((x) => /\[death\] last 10 s/.test(x.msg));
    const caught = lines.filter((x) => /uncaught error, kept running|promise rejected|tick error/.test(x.msg));
    const crashTraces = lines.filter((x) => !x.who && /^(TypeError|ReferenceError|Error):/.test(x.msg));
    const lastErr = caught.concat(crashTraces).sort((a, b) => a.t - b.t).pop();
    const warn = lines.filter((x) => x.who && /^(orange|red|#CF575F|#CF5B5B)$/i.test(x.col) && !/log_in/.test(x.msg));
    const oneLine = (m) => mask(m).split("\n").map((x) => x.trim()).filter(Boolean).join(" ");
    const lastDeath = deathLines[deathLines.length - 1];
    return {
        start: start, now: now, version: version, characters: characters, merchantGold: merchantGold, ponty: ponty,
        deaths: { count: deathLines.length, last: lastDeath ? { t: lastDeath.t, msg: oneLine(lastDeath.msg) } : null },
        errors: { caught: caught.length, process: crashTraces.length, last: lastErr ? { t: lastErr.t, msg: oneLine(lastErr.msg) } : null },
        warnings: { count: warn.length, last: warn.slice(-12).map((x) => ({ t: x.t, msg: oneLine(x.msg) })) },
    };
}

export function report(dir, now) {
    const d = collect(dir, now);
    now = d.now;
    if (!d.start) return "no caracAL log yet";
    const out = [];
    out.push("caracAL since " + hhmm(d.start) + " (" + ago(now - d.start) + ")" + (d.version ? ", bot v" + d.version : ""));
    const rows = [["character", "server", "beat", "level", "XP/h", "starts", "doing now"]];
    const startNotes = [];
    d.characters.forEach((c) => {
        const r = c.restarts, parts = [];
        if (r.hops) parts.push(r.hops + " hops");
        if (r.takes) parts.push(r.takes + " take");
        if (r.watchdog) parts.push(r.watchdog + " watchdog");
        if (r.retries) parts.push(r.retries + " login retries");
        if (r.unplanned) parts.push(r.unplanned + " UNPLANNED");
        if (parts.length) startNotes.push(c.name + ": " + parts.join(", "));
        const doing = c.doing ? (c.role === "merchant" ? c.doing.slice(0, 60) + " (" + hhmm(c.doingAt) + ")" : c.doing) : "-";
        rows.push([c.name, c.server || "?", c.beatAt ? ago(now - c.beatAt) + (c.rip ? " DEAD" : "") : "none",
            String(c.level || "-"), c.xpPerHour ? human(c.xpPerHour) : "-", String(c.starts), doing]);
    });
    const w = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
    out.push("");
    rows.forEach((r) => out.push(r.map((c, i) => i === r.length - 1 ? c : c.padEnd(w[i])).join("  ")));
    out.push("");
    out.push("restarts: " + (startNotes.length ? startNotes.join(" | ") : "none besides the first start"));
    if (d.merchantGold) out.push("merchant gold: " + human(d.merchantGold.now) + " (" + (d.merchantGold.change >= 0 ? "+" : "") + human(d.merchantGold.change) + " since " + hhmm(d.merchantGold.since) + ")");
    if (d.ponty) out.push("last Ponty round: " + hhmm(d.ponty.at) + ", " + d.ponty.servers + " servers, bought " + d.ponty.bought);
    out.push("deaths: " + (d.deaths.count ? d.deaths.count + " (last " + hhmm(d.deaths.last.t) + ": " + d.deaths.last.msg.slice(0, 110) + ")" : "none"));
    out.push("errors: " + (d.errors.last ? d.errors.caught + " caught" + (d.errors.process ? ", " + d.errors.process + " process errors" : "") +
        " (last " + hhmm(d.errors.last.t) + ": " + d.errors.last.msg.slice(0, 100) + ")" : "none"));
    if (d.warnings.count) {
        out.push("last warnings (" + d.warnings.count + " in all):");
        d.warnings.last.slice(-6).forEach((x) => out.push("  " + hhmm(x.t) + " " + x.msg.slice(0, 110)));
    }
    return out.join("\n");
}
