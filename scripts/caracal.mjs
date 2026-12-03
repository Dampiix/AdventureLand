#!/usr/bin/env node
// =====================================================================
// caracAL helper (docs/headless/PLAN.md, v1.240.60) - the headless team's commands. Start, stop and status go through the
// launcher headless/run.mjs since phase A of docs/headless/WEBAPP.md (caracAL + web app as one unit, any system).
//   node scripts/caracal.mjs start    caracAL and the web app (headless/run.mjs start)
//   node scripts/caracal.mjs stop     both, with every process they started (headless/run.mjs stop)
//   node scripts/caracal.mjs status   what runs, memory, the web app's addresses (headless/run.mjs status)
//   node scripts/caracal.mjs entry    copy headless/caracal/bot.js to <caracAL>/CODE/viz/bot.js (start does it too)
//   node scripts/caracal.mjs team     the characters' heartbeats in caracAL's storage (who runs where)
//   node scripts/caracal.mjs report   how the team is doing since caracAL's start: restarts, levels, deaths, errors
//   node scripts/caracal.mjs cmd <name|*> <command> [args]   a chat command for a bot (no chat input headless, v1.240.62)
//   node scripts/caracal.mjs release <name> / take <name> [REGION ID]   a character out of caracAL (for Steam) and back
// The caracAL folder: env CARACAL_DIR, else ../AdventureLand-headless/caracAL next to the repo. Its config.js (session key,
// characters) belongs to the player and is never touched here.
// =====================================================================

import { copyFileSync, mkdirSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { DIR: dir } = await import("../headless/run.mjs");
const cmd = process.argv[2];

if (!existsSync(dir)) { console.error("caracAL folder not found: " + dir + " (set CARACAL_DIR)"); process.exit(1); }

if (cmd === "start" || cmd === "stop" || cmd === "status") {
    const r = spawnSync(process.execPath, [path.join(root, "headless", "run.mjs"), cmd], { stdio: "inherit" });
    process.exit(r.status || 0);
} else if (cmd === "entry") {
    const to = path.join(dir, "CODE", "viz");
    mkdirSync(to, { recursive: true });
    copyFileSync(path.join(root, "headless", "caracal", "bot.js"), path.join(to, "bot.js"));
    console.log("entry copied to " + path.join(to, "bot.js"));
} else if (cmd === "cmd" || cmd === "release" || cmd === "take") {
    // A command file for the bots (bot/caracal/caracal.js reads <caracAL>/commands every 2 s): "cmd <name|*> <command> [args]"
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
    // How the headless team is doing since caracAL's start (scripts/caracal-report.mjs), then what runs (memory, web app).
    const { report } = await import("./caracal-report.mjs");
    console.log(report(dir));
    spawnSync(process.execPath, [path.join(root, "headless", "run.mjs"), "status"], { stdio: "inherit" });
} else {
    console.log("usage: node scripts/caracal.mjs start|stop|status|report|team|entry|cmd <name|*> <command> [args]|release <name>|take <name> [REGION ID]");
}
