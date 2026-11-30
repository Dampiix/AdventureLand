#!/usr/bin/env node
// =====================================================================
// caracAL helper (docs/headless/PLAN.md, v1.240.60) - runs our bot headless with caracAL on this PC.
//   node scripts/caracal.mjs entry    copy headless/caracal/bot.js to <caracAL>/CODE/viz/bot.js
//   node scripts/caracal.mjs start    copy the entry, start caracAL in the background (log: <caracAL>/logs/run.log)
//   node scripts/caracal.mjs stop     stop caracAL and every node process it started (a stopped shell leaves them running)
//   node scripts/caracal.mjs status   the running caracAL processes with their memory
//   node scripts/caracal.mjs team     the characters' heartbeats in caracAL's storage (who runs where)
//   node scripts/caracal.mjs report   how the team is doing since caracAL's start: restarts, levels, deaths, errors
//   node scripts/caracal.mjs cmd <name|*> <command> [args]   a chat command for a bot (no chat input headless, v1.240.62)
//   node scripts/caracal.mjs release <name> / take <name> [REGION ID]   a character out of caracAL (for Steam) and back
// The caracAL folder: env CARACAL_DIR, else D:\AdventureLand-headless\caracAL. Its config.js (session key, characters)
// belongs to the player and is never touched here.
// =====================================================================

import { copyFileSync, mkdirSync, openSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.env.CARACAL_DIR || "D:\\AdventureLand-headless\\caracAL";
const cmd = process.argv[2];

function copyEntry() {
    const to = path.join(dir, "CODE", "viz");
    mkdirSync(to, { recursive: true });
    copyFileSync(path.join(root, "headless", "caracal", "bot.js"), path.join(to, "bot.js"));
    console.log("entry copied to " + path.join(to, "bot.js"));
}

// Every node.exe that belongs to this caracAL: its own node binary, or one of its scripts by command line.
const PS_FIND = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { " +
    "$_.ExecutablePath -like '" + dir + "*' -or $_.CommandLine -like '*CharacterThread*' -or $_.CommandLine -like '*CharacterCoordinator*' " +
    "-or $_.CommandLine -like '*LogPrinter*' -or $_.CommandLine -like '*logrotate-stream*' -or $_.CommandLine -like '*StreamFanout*' " +
    "-or ($_.CommandLine -like '*main.js*' -and $_.CommandLine -notlike '*AdventureLand\\bot*') }";
function ps(script) {
    return execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }).trim();
}

if (!existsSync(dir)) { console.error("caracAL folder not found: " + dir); process.exit(1); }

if (cmd === "entry") {
    copyEntry();
} else if (cmd === "start") {
    const running = ps("@(" + PS_FIND + ").Count");
    if (running !== "0") { console.error("caracAL is already running (" + running + " processes) - stop it first"); process.exit(1); }
    copyEntry();
    mkdirSync(path.join(dir, "logs"), { recursive: true });
    const out = openSync(path.join(dir, "logs", "run.log"), "a");
    const child = spawn("pnpm start", { cwd: dir, detached: true, stdio: ["ignore", out, out], shell: true, windowsHide: true });
    child.unref();
    console.log("caracAL started (log: " + path.join(dir, "logs", "run.log") + ")");
} else if (cmd === "stop") {
    const out = ps("$p = @(" + PS_FIND + "); if ($p.Count) { Stop-Process -Id $p.ProcessId -Force -Confirm:$false }; Start-Sleep -Seconds 2; " +
        "'stopped ' + $p.Count + ', left ' + @(" + PS_FIND + ").Count");
    console.log(out);
} else if (cmd === "status") {
    console.log(ps("@(" + PS_FIND + ") | ForEach-Object { $m = [math]::Round((Get-Process -Id $_.ProcessId).PrivateMemorySize64/1MB); " +
        "$c = $_.CommandLine; if ($c.Length -gt 70) { $c = '...' + $c.Substring($c.Length - 70) }; '{0,6} {1,5} MB  {2}' -f $_.ProcessId, $m, $c }") || "caracAL is not running");
} else if (cmd === "cmd" || cmd === "release" || cmd === "take") {
    // A command file for the bots (bot/lib/caracal.js reads <caracAL>/commands every 2 s): "cmd <name|*> <command> [args]"
    // runs a chat command in that character (e.g. cmd VizPri ponty, cmd VizWar agitate splash); "release <name>" stops a
    // character in caracAL so the player can log it in through Steam; "take <name> [REGION ID]" starts it in caracAL again.
    const a = process.argv.slice(3);
    const c = cmd === "cmd" ? { to: a[0], cmd: String(a[1] || "").replace(/^\//, ""), args: a.slice(2) } : { to: "*", cmd: cmd, args: a };
    if (!c.to || !c.cmd || (cmd !== "cmd" && !a[0])) { console.error("usage: cmd <name|*> <command> [args] | release <name> | take <name> [REGION ID]"); process.exit(1); }
    const d = path.join(dir, "commands");
    mkdirSync(d, { recursive: true });
    const file = path.join(d, Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".json");
    writeFileSync(file, JSON.stringify(c));
    console.log("command for " + c.to + ": /" + c.cmd + (c.args.length ? " " + c.args.join(" ") : "") + " - the bot picks it up within 2 s (see its log)");
} else if (cmd === "team") {
    // The heartbeats in caracAL's storage: who runs, where, how long ago.
    const kv = {};
    const file = path.join(dir, "localStorage", "caraGarage.jsonl");
    if (!existsSync(file)) { console.log("no caracAL storage yet"); process.exit(0); }
    readFileSync(file, "utf8").split("\n").forEach(function (l) { try { Object.assign(kv, JSON.parse(l)); } catch (e) { /* partial line */ } });
    Object.keys(kv).filter(function (k) { return k.startsWith("cstore_bot_beat:"); }).sort().forEach(function (k) {
        let b; try { b = JSON.parse(kv[k]); } catch (e) { return; }
        console.log(k.slice(16).padEnd(10) + " " + String(Math.round((Date.now() - b.at) / 1000)).padStart(6) + " s ago  " + (b.server || "?").padEnd(8) + " " + (b.role || "") + (b.rip ? " DEAD" : ""));
    });
} else if (cmd === "report") {
    // How the headless team is doing since caracAL's start (scripts/caracal-report.mjs), plus the processes' memory.
    const { report } = await import("./caracal-report.mjs");
    console.log(report(dir));
    if (process.platform === "win32") {
        try {
            console.log("processes: " + ps("$p = @(" + PS_FIND + "); $m = 0; foreach ($x in $p) { $m += (Get-Process -Id $x.ProcessId).PrivateMemorySize64 }; " +
                "'' + $p.Count + ' running, ' + [math]::Round($m / 1MB) + ' MB'"));
        } catch (e) { /* no memory line */ }
    }
} else {
    console.log("usage: node scripts/caracal.mjs entry|start|stop|status|team|report|cmd <name|*> <command> [args]|release <name>|take <name> [REGION ID]");
}
