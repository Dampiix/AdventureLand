// Tests for scripts/caracal-report.mjs (2026-11-30): the report reads caracAL's log and storage of the current run only,
// splits a character's starts into hops / takes / watchdog / login retries / unplanned restarts, counts our own deaths
// (not monsters'), and never prints the session key.
// Run: node scripts/test-caracal-report.mjs
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { report } from "./caracal-report.mjs";

let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const dir = mkdtempSync(path.join(tmpdir(), "caracal-report-"));
mkdirSync(path.join(dir, "logs"));
mkdirSync(path.join(dir, "localStorage"));
const T0 = Date.UTC(2026, 10, 30, 18, 0, 0);
const at = (min) => T0 + min * 60000;
const L = [];
const log = (min, msg, who, col) => L.push(JSON.stringify({ level: 30, time: at(min), cname: who, col: col, msg: msg }));
// an older run: must not count
log(-30, "localStorage migration unnecessary");
log(-29, "starting VizMerch running version 1 in SR_EUIV");
log(-28, "VizMerch: [death] last 10 s: 999 damage", "VizMerch", "red");
// the current run
log(0, "localStorage migration unnecessary");
log(0.1, "starting VizPri running version 1 in SR_EUIV");
log(0.1, "starting VizMerch running version 1 in SR_EUIV");
log(0.2, "log_in: US_abcdefghijklmnopqrstuvwx code_slot: CH_1", "VizMerch");
log(0.3, "VizPri: [bot] v1.240.64-pilot VizPri as fighter (mode: leader)", "VizPri", "green");
log(1, "VizPri: [target] farm target: gscorpion (guide, team model)", "VizPri");
log(2, "VizMerch: [caracal] hop to EU I (caracAL restarts this character there)", "VizMerch", "yellow");
log(2, "starting VizMerch running version 1 in SR_EUI");
log(3, "VizMerch: [caracal] hop to ASIA I (caracAL restarts this character there)", "VizMerch", "yellow");
log(3, "starting VizMerch running version 1 in SR_ASIAI");
log(3.3, "game not loaded after 14 seconds, reloading", "VizMerch");
log(3.3, "VizMerch exited before reaching the game, restarting in 1 s");
log(3.4, "starting VizMerch running version 1 in SR_ASIAI");
log(4, "VizPri: [caracal] watchdog: VizMerch silent for 3 min - restarting on EU IV", "VizPri", "orange");
log(4, "starting VizMerch running version 1 in SR_EUIV");
log(5, "starting VizMerch running version 1 in SR_EUIV"); // a crash: no reason logged
log(6, "VizPri: [event] kill credit: Reindeer died - our share counts", "VizPri");
log(7, "VizPri: [death] last 10 s: 8000 damage (bscorpion: 4 hits 8000), 2 hpot", "VizPri", "red");
log(8, "VizMerch: [caracAL entry] uncaught error, kept running (as in the browser): type not supported", "VizMerch");
log(9, "VizMerch: [merchant] Ponty round done in 6 min", "VizMerch");
writeFileSync(path.join(dir, "logs", "caracAL.log.jsonl"), L.join("\n") + "\n");
const store = [
    { "cstore_bot_beat:VizPri": JSON.stringify({ at: at(9.9), server: "EU IV", role: "leader", rip: false }) },
    { "cstore_bot_beat:VizMerch": JSON.stringify({ at: at(9.5), server: "EU IV", role: "merchant" }) },
    { "cstore_bot_team_stats:VizWar": JSON.stringify({ VizPri: { s: { level: 72 } } }) },
    { "cstore_workshop_values:VizMerch": JSON.stringify({ VizPri: { xpPerHour: 4000000 } }) },
    { "cstore_workshop_income:VizMerch": JSON.stringify({ samples: [{ t: at(-40), gold: 1000 }, { t: at(1), gold: 50000000 }], lastGold: 52000000 }) },
    { "cstore_bot_ponty_round_log": JSON.stringify([{ at: at(9), visits: [{ server: "EU I", bought: 1 }, { server: "ASIA I", bought: 0 }] }]) },
];
writeFileSync(path.join(dir, "localStorage", "caraGarage.jsonl"), store.map((x) => JSON.stringify(x)).join("\n") + "\n");

const r = report(dir, at(10));
console.log(r.split("\n").map((x) => "      | " + x).join("\n"));
check(/^caracAL since \d\d:\d\d \(10 min\), bot v1\.240\.64-pilot/.test(r), "header: start of the current run and the bot version");
check(/VizMerch: 2 hops, 1 watchdog, 1 login retries, 1 UNPLANNED/.test(r), "merchant's 6 starts: 2 hops, 1 watchdog, 1 login retry (two log lines), 1 unplanned");
check(!/VizPri: .*hops|VizPri: .*UNPLANNED/.test(r), "the leader started once: no restart line for it");
check(/VizPri\s+EU IV\s+6 s\s+72\s+4\.0M\s+1\s+gscorpion/.test(r), "leader row: server, beat age, level, XP/h, starts, farm target");
check(/deaths: 1 \(last \d\d:\d\d: VizPri: \[death\] last 10 s/.test(r), "deaths: our own one only (not the reindeer, not the old run's)");
check(/errors: 1 caught/.test(r), "caught errors counted");
check(/merchant gold: 52\.0M \(\+2\.0M since/.test(r), "merchant gold since the run's first sample");
check(/last Ponty round: \d\d:\d\d, 2 servers, bought 1/.test(r), "last Ponty round");
check(/VizPri: \[caracal\] watchdog: VizMerch/.test(r), "orange lines appear as warnings");
check(!/US_abcdefghij/.test(r) && !/log_in/.test(r), "the session key never appears");
rmSync(dir, { recursive: true, force: true });

console.log(failed ? failed + " FAILED" : "all ok");
process.exit(failed ? 1 : 0);
