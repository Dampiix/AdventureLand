#!/usr/bin/env node
// =====================================================================
// The headless launcher (docs/headless/WEBAPP.md, phase A, 2026-11-30): caracAL and the web app as ONE unit, the same on
// the player's PC (Windows) and later the box (Linux or Windows). No fixed paths, no autostart here (that comes with the box).
//   node headless/run.mjs start        a supervisor in the background starts caracAL and the web server
//   node headless/run.mjs stop         ends exactly that process tree (run.pid), on every system
//   node headless/run.mjs status       what runs, the web app's addresses
//   node headless/run.mjs foreground   the supervisor itself (what `start` launches; a service would run this)
// The caracAL folder: env CARACAL_DIR, else ../AdventureLand-headless/caracAL next to the repo. Our settings live there in
// headless.json (created with defaults): { port, listen, password }. caracAL's config.js (session key) is never read.
// =====================================================================

import { copyFileSync, mkdirSync, openSync, existsSync, readFileSync, writeFileSync, unlinkSync, appendFileSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DIR = process.env.CARACAL_DIR || path.resolve(REPO, "..", "AdventureLand-headless", "caracAL");
const WIN = process.platform === "win32";
const PID_FILE = path.join(DIR, "run.pid");
const SETTINGS_FILE = path.join(DIR, "headless.json");
export const DEFAULTS = { port: 925, listen: "0.0.0.0", password: "" };

export function settings(dir) {
    const file = path.join(dir || DIR, "headless.json");
    let s = {};
    if (existsSync(file)) { try { s = JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new Error("headless.json is not valid JSON: " + e.message); } }
    else writeFileSync(file, JSON.stringify(DEFAULTS, null, 2) + "\n");
    return Object.assign({}, DEFAULTS, s);
}

export function alive(pid) {
    if (!pid) return false;
    try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}
function readPids() { try { return JSON.parse(readFileSync(PID_FILE, "utf8")); } catch (e) { return null; } }

// The web app's addresses: this machine's private IPv4 addresses (the home network) and localhost.
export function addresses(port) {
    const out = ["http://localhost:" + port];
    // Virtual adapters (WSL / Hyper-V on Windows, Docker, VMs) are private too, but no phone reaches them.
    const virtual = /vEthernet|WSL|Hyper-V|docker|VirtualBox|VMware|^br-|^veth|^virbr|^lxc|^tailscale/i;
    Object.entries(os.networkInterfaces()).forEach(([name, list]) => {
        if (virtual.test(name)) return;
        (list || []).forEach((a) => { if (a && a.family === "IPv4" && !a.internal && isPrivate(a.address)) out.push("http://" + a.address + ":" + port); });
    });
    return out;
}
// Home network only: loopback, 10.x, 172.16-31.x, 192.168.x, link-local, and IPv6 loopback / unique local (fc00::/7).
export function isPrivate(addr) {
    let a = String(addr || "").toLowerCase();
    if (a.startsWith("::ffff:")) a = a.slice(7);
    if (a === "::1") return true;
    if (/^f[cd][0-9a-f]{2}:/.test(a) || a.startsWith("fe80:")) return true;
    const p = a.split(".").map(Number);
    if (p.length !== 4 || p.some((x) => !(x >= 0 && x <= 255))) return false;
    return p[0] === 127 || p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254);
}

// Kill a process and everything it started: taskkill /T on Windows, the process group elsewhere (children are started
// as group leaders there).
function killTree(pid, group) {
    if (!pid) return;
    try {
        if (WIN) execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
        else process.kill(group ? -pid : pid, "SIGTERM");
    } catch (e) { /* already gone */ }
}

// caracAL processes left over without our pid file (a run started before the launcher, or a supervisor killed hard).
// Windows only (PowerShell is part of every Windows); on Linux the process groups don't outlive a stop.
function strayCaracal() {
    if (!WIN) return [];
    const q = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { " +
        "$_.ExecutablePath -like '" + DIR.replace(/'/g, "''") + "*' -or $_.CommandLine -like '*CharacterThread*' -or $_.CommandLine -like '*CharacterCoordinator*' " +
        "-or $_.CommandLine -like '*LogPrinter*' -or $_.CommandLine -like '*logrotate-stream*' -or $_.CommandLine -like '*headless*web*server.mjs*' } | " +
        "ForEach-Object { $_.ProcessId }";
    try {
        return execFileSync("powershell", ["-NoProfile", "-Command", q], { encoding: "utf8" }).split(/\s+/).filter(Boolean).map(Number).filter((p) => p !== process.pid);
    } catch (e) { return []; }
}

// Memory of a process tree in MB (status). Windows: CIM; elsewhere ps.
function treeMemory(rootPids) {
    try {
        let rows;
        if (WIN) {
            rows = execFileSync("powershell", ["-NoProfile", "-Command",
                "Get-CimInstance Win32_Process | ForEach-Object { '' + $_.ProcessId + ' ' + $_.ParentProcessId + ' ' + $_.PrivatePageCount }"], { encoding: "utf8" })
                .trim().split(/\r?\n/).map((l) => l.trim().split(/\s+/).map(Number)).map((r) => ({ pid: r[0], ppid: r[1], bytes: r[2] }));
        } else {
            rows = execFileSync("ps", ["-eo", "pid=,ppid=,rss="], { encoding: "utf8" })
                .trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number)).map((r) => ({ pid: r[0], ppid: r[1], bytes: r[2] * 1024 }));
        }
        const set = new Set(rootPids.filter(Boolean));
        let grew = true;
        while (grew) { grew = false; rows.forEach((r) => { if (!set.has(r.pid) && set.has(r.ppid)) { set.add(r.pid); grew = true; } }); }
        const mine = rows.filter((r) => set.has(r.pid));
        return { processes: mine.length, mb: Math.round(mine.reduce((s, r) => s + (r.bytes || 0), 0) / 1048576) };
    } catch (e) { return null; }
}

function log(text) {
    const line = new Date().toISOString() + " [run] " + text + "\n";
    try { appendFileSync(path.join(DIR, "logs", "run.log"), line); } catch (e) { process.stdout.write(line); }
}

// ---- the supervisor (foreground) ----------------------------------------------------------------------------------------
async function foreground() {
    const s = settings();
    mkdirSync(path.join(DIR, "logs"), { recursive: true });
    mkdirSync(path.join(DIR, "CODE", "viz"), { recursive: true });
    copyFileSync(path.join(REPO, "headless", "caracal", "bot.js"), path.join(DIR, "CODE", "viz", "bot.js"));
    const pids = { supervisor: process.pid, caracal: null, web: null, port: s.port, startedAt: Date.now() };
    const save = () => writeFileSync(PID_FILE, JSON.stringify(pids));
    let stopping = false;
    const children = {};

    function launch(name, cmd, args, logName) {
        const out = openSync(path.join(DIR, "logs", logName), "a");
        const opts = { cwd: name === "caracal" ? DIR : REPO, stdio: ["ignore", out, out], windowsHide: true, detached: !WIN,
            env: Object.assign({}, process.env, { CARACAL_DIR: DIR }) };
        const child = WIN && name === "caracal" ? spawn(cmd + " " + args.join(" "), Object.assign(opts, { shell: true })) : spawn(cmd, args, opts);
        children[name] = child;
        pids[name] = child.pid;
        save();
        log(name + " started (pid " + child.pid + ")");
        child.on("exit", (code, sig) => {
            pids[name] = null;
            save();
            if (stopping) return;
            // caracAL restarts its own characters; the coordinator itself ending is rare - start it again after a pause.
            const wait = name === "caracal" ? 15000 : 3000;
            log(name + " ended (" + (sig || code) + ") - starting it again in " + wait / 1000 + " s");
            setTimeout(() => { if (!stopping) start(name); }, wait);
        });
    }
    function start(name) {
        if (name === "caracal") launch("caracal", "pnpm", ["start"], "caracal-out.log");
        else launch("web", process.execPath, [path.join(REPO, "headless", "web", "server.mjs")], "web.log");
    }
    function shutdown(why) {
        if (stopping) return;
        stopping = true;
        log("stopping (" + why + ")");
        killTree(pids.web, true);
        killTree(pids.caracal, true);
        try { unlinkSync(PID_FILE); } catch (e) { /* gone */ }
        setTimeout(() => process.exit(0), 1500);
    }
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    save();
    log("supervisor " + process.pid + " for " + DIR + " (web port " + s.port + ")");
    start("caracal");
    start("web");
    setInterval(() => { /* keep the supervisor alive */ }, 60000);
}

// ---- commands ----------------------------------------------------------------------------------------------------------
async function startCmd() {
    const p = readPids();
    if (p && alive(p.supervisor)) { console.log("already running (supervisor " + p.supervisor + ") - stop it first"); return 1; }
    const stray = strayCaracal();
    if (stray.length) { console.log("caracAL processes from an earlier run are still there (" + stray.length + ") - run stop first"); return 1; }
    const s = settings();
    mkdirSync(path.join(DIR, "logs"), { recursive: true });
    const out = openSync(path.join(DIR, "logs", "run.log"), "a");
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "foreground"], { cwd: REPO, detached: true, stdio: ["ignore", out, out], windowsHide: true });
    child.unref();
    for (let i = 0; i < 50 && !(readPids() || {}).caracal; i++) await new Promise((r) => setTimeout(r, 200));
    const now = readPids();
    if (!now) { console.log("the supervisor did not start - see " + path.join(DIR, "logs", "run.log")); return 1; }
    console.log("started: caracAL (pid " + now.caracal + ") and the web app (pid " + now.web + "), supervisor " + now.supervisor);
    console.log("web app: " + addresses(s.port).join("  "));
    return 0;
}

async function stopCmd() {
    const p = readPids();
    let what = 0;
    if (p && alive(p.supervisor)) {
        what++;
        if (WIN) { killTree(p.supervisor, false); killTree(p.caracal, false); killTree(p.web, false); }
        else {
            try { process.kill(p.supervisor, "SIGTERM"); } catch (e) { /* gone */ }
            for (let i = 0; i < 25 && alive(p.supervisor); i++) await new Promise((r) => setTimeout(r, 200));
            killTree(p.caracal, true); killTree(p.web, true);
        }
    }
    try { unlinkSync(PID_FILE); } catch (e) { /* gone */ }
    await new Promise((r) => setTimeout(r, 1500));
    // what is still there (an earlier run, a supervisor killed hard): Windows clean-up by command line
    const stray = strayCaracal();
    stray.forEach((pid) => killTree(pid, false));
    if (stray.length) await new Promise((r) => setTimeout(r, 1500));
    const left = strayCaracal().length;
    console.log((what || stray.length ? "stopped" : "nothing was running") + (stray.length ? " (" + stray.length + " leftover processes ended)" : "") + (left ? " - " + left + " still there!" : ""));
    return left ? 1 : 0;
}

function statusCmd() {
    const p = readPids();
    const s = settings();
    if (!p || !alive(p.supervisor)) {
        const stray = strayCaracal();
        console.log(stray.length ? "not running under the launcher, but " + stray.length + " caracAL processes are there - run stop" : "not running");
        return stray.length ? 1 : 0;
    }
    const mem = treeMemory([p.supervisor]);
    console.log("running since " + new Date(p.startedAt).toLocaleTimeString() + ": supervisor " + p.supervisor + ", caracAL " + (alive(p.caracal) ? p.caracal : "DOWN") +
        ", web " + (alive(p.web) ? p.web : "DOWN") + (mem ? " - " + mem.processes + " processes, " + mem.mb + " MB" : ""));
    console.log("web app: " + addresses(s.port).join("  "));
    return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
    const cmd = process.argv[2];
    if (!existsSync(DIR)) { console.error("caracAL folder not found: " + DIR + " (set CARACAL_DIR)"); process.exit(1); }
    if (cmd === "foreground") foreground();
    else if (cmd === "start") startCmd().then((c) => process.exit(c));
    else if (cmd === "stop") stopCmd().then((c) => process.exit(c));
    else if (cmd === "status") process.exit(statusCmd());
    else { console.log("usage: node headless/run.mjs start|stop|status|foreground"); process.exit(1); }
}
