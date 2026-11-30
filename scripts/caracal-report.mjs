// =====================================================================
// caracAL report (player request 2026-11-30, after v1.240.64): how the headless team is doing, read only from what caracAL
// writes anyway - its log (logs/caracAL.log.jsonl*) and its storage (localStorage/caraGarage.jsonl). Nothing is sent to
// the game. Used by `node scripts/caracal.mjs report`; report(dir) returns the text.
//   - since caracAL's last start: per character server, heartbeat age, level, XP/h, what it does, starts split into
//     server hops / takes / watchdog restarts / login retries / unplanned restarts (crashes)
//   - deaths, caught errors, the last warnings, the last Ponty round, the merchant's gold since the start
// The session key never appears: login lines are skipped and every line is masked.
// =====================================================================

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";

const mask = (s) => String(s).replace(/US_[A-Za-z0-9_-]{6,}/g, "US_xxxx").replace(/[0-9a-f]{40,}/g, "<hex>").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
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

export function report(dir, now) {
    now = now || Date.now();
    const { start, lines } = readLog(dir);
    const st = readStore(dir);
    if (!start) return "no caracAL log yet";
    const names = Array.from(new Set(lines.filter((x) => /^starting \w+ running/.test(x.msg)).map((x) => x.msg.split(" ")[1])));
    const out = [];
    out.push("caracAL since " + hhmm(start) + " (" + ago(now - start) + ")");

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
    if (version) out[0] += ", bot v" + version;

    const rows = [["character", "server", "beat", "level", "XP/h", "starts", "doing now"]];
    const startNotes = [];
    names.forEach((n) => {
        const mine = lines.filter((x) => x.who === n);
        const starts = lines.filter((x) => x.msg.indexOf("starting " + n + " running") === 0).length;
        const hops = mine.filter((x) => /\[caracal\] hop to /.test(x.msg)).length;
        const takes = lines.filter((x) => x.msg.indexOf("[caracal] command: taking " + n + " ") >= 0).length;
        const wd = lines.filter((x) => new RegExp("\\[caracal\\] watchdog: " + n + " ").test(x.msg)).length;
        const login = lines.filter((x) => x.msg.indexOf(n + " exited before reaching the game") === 0).length;
        const reloads = mine.filter((x) => /^game not loaded after/.test(x.msg)).length;
        // a login over 14 s logs both "game not loaded" and "exited before reaching the game": one retry
        const retries = Math.max(login, reloads);
        const crashes = Math.max(0, starts - 1 - hops - takes - wd - retries);
        const parts = [];
        if (hops) parts.push(hops + " hops");
        if (takes) parts.push(takes + " take");
        if (wd) parts.push(wd + " watchdog");
        if (retries) parts.push(retries + " login retries");
        if (crashes) parts.push(crashes + " UNPLANNED");
        if (parts.length) startNotes.push(n + ": " + parts.join(", "));
        const beat = st["bot_beat:" + n];
        let doing = "-";
        for (let i = mine.length - 1; i >= 0; i--) {
            const m = /\[target\] (?:farm target|now): (.+?)(?: \(|$)/.exec(mine[i].msg) || /\[party\] team goal: (.+)$/.exec(mine[i].msg);
            if (m) { doing = m[1]; break; }
        }
        if (beat && beat.role === "merchant") {
            const last = [...mine].reverse().find((x) => /\[(merchant|scout|workshop)\] /.test(x.msg) && !/ladder /.test(x.msg));
            doing = last ? mask(last.msg.replace(/^\w+: /, "")).slice(0, 60) + " (" + hhmm(last.t) + ")" : "-";
        }
        rows.push([n, beat ? beat.server : "?", beat ? ago(now - beat.at) + (beat.rip ? " DEAD" : "") : "none",
            String(level[n] || "-"), xph[n] ? human(xph[n]) : "-", String(starts), doing]);
    });
    const w = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
    out.push("");
    rows.forEach((r) => out.push(r.map((c, i) => i === r.length - 1 ? c : c.padEnd(w[i])).join("  ")));
    out.push("");
    out.push("restarts: " + (startNotes.length ? startNotes.join(" | ") : "none besides the first start"));

    // merchant gold since the start (the workshop's income samples)
    const inc = Object.keys(st).filter((k) => k.startsWith("workshop_income:")).map((k) => st[k]).find(Boolean);
    if (inc && inc.samples && inc.samples.length) {
        const s = inc.samples;
        const first = s.find((x) => x.t >= start) || s[s.length - 1];
        const lastGold = inc.lastGold != null ? inc.lastGold : s[s.length - 1].gold;
        out.push("merchant gold: " + human(lastGold) + " (" + (lastGold - first.gold >= 0 ? "+" : "") + human(lastGold - first.gold) + " since " + hhmm(first.t) + ")");
    }
    // the last Ponty round
    const rl = st["bot_ponty_round_log"];
    const lastRound = Array.isArray(rl) && rl.length ? rl[rl.length - 1] : null;
    if (lastRound && lastRound.visits) {
        const bought = lastRound.visits.reduce((a, v) => a + (v.bought || 0), 0);
        out.push("last Ponty round: " + hhmm(lastRound.at) + ", " + lastRound.visits.length + " servers, bought " + bought);
    }
    // deaths, caught errors, warnings
    // our own deaths: the fighter logs "[death] last 10 s: ..." each time (combat/meters.js)
    const deaths = lines.filter((x) => /\[death\] last 10 s/.test(x.msg));
    out.push("deaths: " + (deaths.length ? deaths.length + " (last " + hhmm(deaths[deaths.length - 1].t) + ": " + mask(deaths[deaths.length - 1].msg).slice(0, 110) + ")" : "none"));
    const caught = lines.filter((x) => /uncaught error, kept running|promise rejected|tick error/.test(x.msg));
    const crashTraces = lines.filter((x) => !x.who && /^(TypeError|ReferenceError|Error):/.test(x.msg));
    const lastErr = caught.concat(crashTraces).sort((a, b) => a.t - b.t).pop();
    out.push("errors: " + (lastErr ? caught.length + " caught" + (crashTraces.length ? ", " + crashTraces.length + " process errors" : "") +
        " (last " + hhmm(lastErr.t) + ": " + mask(lastErr.msg).split("\n").map((x) => x.trim()).filter(Boolean).join(" ").slice(0, 100) + ")" : "none"));
    const warn = lines.filter((x) => x.who && /^(orange|red|#CF575F|#CF5B5B)$/i.test(x.col) && !/log_in/.test(x.msg));
    if (warn.length) {
        out.push("last warnings (" + warn.length + " in all):");
        warn.slice(-6).forEach((x) => out.push("  " + hhmm(x.t) + " " + mask(x.msg).slice(0, 110)));
    }
    return out.join("\n");
}
