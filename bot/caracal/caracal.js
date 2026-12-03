// =====================================================================
// caracal/caracal.js (moved from lib/ in v1.240.105: under caracAL only, not a shared helper) - under caracAL (headless, docs/headless/PLAN.md phase 2, v1.240.62): what the Steam client's windows do
// there, done through caracAL instead. Every character runs in its own caracAL process; parent.caracAL offers
// deploy(name, realm) (start or restart a character, on a realm), shutdown(name) and siblings (the connected ones).
//   - hops: the merchant does its own server hops (bot_hop_request) - caracAL restarts its process on the other server.
//     The Steam client's hop watcher in the leader's page does it there (main.js); the request and its keys are the same.
//   - watchdog: a sibling whose heartbeat is silent (a hung bot; a crash caracAL restarts itself) is restarted where it
//     was, by any other sibling (one claim per character in the shared storage); the merchant silent on a trip abroad is
//     brought home. Characters that don't run in caracAL (e.g. one the player took into Steam) are never touched.
//   - commands: no chat input headless, so scripts/caracal.mjs drops command files into <caracAL>/commands; a character
//     runs the ones for it (or for "*") through main.js's handle_command, plus "release" / "take" (a character out of
//     caracAL into Steam and back).
// Nothing here runs in the Steam / browser client (main.js calls start() only under caracAL).
// =====================================================================

const basics = require("../lib/basics.js");
const storage = require("../lib/storage.js");
const merchantAway = require("../roles/merchant/away.js"); // the one "merchant away" rule (v1.240.104)

// "EU IV" -> "SR_EUIV" (caracAL's realm key; an unknown key silently falls back to EU I, tested 2026-11-30).
function realmKey(server) {
    const p = String(server || "").trim().split(/\s+/);
    return p.length === 2 && p[0] && p[1] ? "SR_" + p[0] + p[1] : null;
}
function hereName() { return parent.server_region + " " + parent.server_identifier; }
function siblings() {
    try { return (parent.caracAL && parent.caracAL.siblings) || []; } catch (e) { return []; }
}
// True when caracAL would know the realm: checked against the account's server list when the client has one.
function knownRealm(key) {
    try {
        const list = (parent.X && parent.X.servers) || [];
        if (!list.length) return true;
        return list.some(function (s) { return s && (s.key === key || "SR_" + s.region + s.name === key); });
    } catch (e) { return true; }
}
// Start or restart `name` on `server` ("EU IV"). False when the server is not a valid realm.
function deploy(name, server) {
    const key = realmKey(server);
    if (!key || !knownRealm(key)) return false;
    parent.caracAL.deploy(name, key);
    return true;
}

module.exports = function createCaracal(config, util, settings) { // settings: caracal/live-settings.js (v1.240.69), optional
    const me = character.name;
    const merch = config.merchant;
    const log = function (text, color) { util.log("caracal", text, color || "white"); };
    const startedAt = Date.now();
    const getS = function (k) { try { return get(k); } catch (e) { return null; } };
    const setS = function (k, v) { try { set(k, v); } catch (e) { /* storage unavailable */ } };

    // --- hops: the merchant's own (main.js startHopWatcher does it from the leader's page in Steam) ---
    function hopCheck() {
        const key = "bot_hop_request:" + me;
        const req = getS(key);
        if (!req || req.done) return null;
        if (req.to === hereName()) { req.done = Date.now(); setS(key, req); return "here"; }
        // An old request nobody did (v1.240.63: one from a merchant-only test sent the whole team's first start to EU III):
        // dropped - the Ponty round asks again every 3 min while it really wants to go somewhere.
        if (req.at && Date.now() - req.at > 5 * 60 * 1000) {
            req.done = Date.now();
            req.expired = true;
            setS(key, req);
            log("hop to " + req.to + " requested " + Math.round((Date.now() - req.at) / 60000) + " min ago - dropped", "white");
            return "expired";
        }
        req.done = Date.now(); // before the restart: the new process must not hop again
        if (!realmKey(req.to) || !knownRealm(realmKey(req.to))) {
            req.failed = true;
            setS(key, req);
            log("hop to " + req.to + ": no such server - given up", "orange");
            return "failed";
        }
        req.via = "caracAL";
        setS(key, req);
        log("hop to " + req.to + " (caracAL restarts this character there)", "yellow");
        deploy(me, req.to);
        return "hop";
    }

    // --- watchdog (main.js startWatchdog / startLeaderRescue / the hop watcher's "bring home" do it in Steam) ---
    const wd = config.watchdog || {};
    const restarts = {}; // name -> [times] restarted by us
    function watchCheck(now) {
        if (wd.enabled === false) return [];
        const silentMs = wd.silentMs || 120000;
        if (now - startedAt < silentMs) return []; // our own start: the others may be starting too
        const done = [];
        siblings().forEach(function (n) {
            if (n === me || !Object.prototype.hasOwnProperty.call(config.characters || {}, n)) return;
            const beat = getS(storage.beatKey(n)) || {};
            const hop = getS("bot_hop_request:" + n);
            if (hop && (!hop.done || now - hop.done < 2 * 60 * 1000)) return; // a hop under way is no silence
            const home = storage.teamServer(config);
            // Away on a Ponty round or a sell trip abroad: the one rule (roles/merchant/away.js, v1.240.104).
            const away = n === merch ? merchantAway.state(n, home, getS).away : null;
            const awayBeat = away ? away.beat : 0;
            const tripSilent = awayBeat && now - awayBeat > 6 * 60 * 1000;
            if (!tripSilent && beat.at && now - beat.at < silentMs) return;
            const claim = getS("bot_caracal_restart:" + n) || {};
            if (claim.at && now - claim.at < (wd.gapMs || 600000)) return;
            const list = (restarts[n] || []).filter(function (t) { return now - t < 60 * 60 * 1000; });
            restarts[n] = list;
            if (list.length >= (wd.maxPerHour || 3)) return;
            const to = tripSilent ? home : (beat.server || home);
            setS("bot_caracal_restart:" + n, { at: now, by: me, to: to });
            list.push(now);
            if (tripSilent) merchantAway.clear(n, setS);
            log("watchdog: " + n + (tripSilent ? " silent for 6 min abroad - bringing it home to " : " silent for " +
                (beat.at ? Math.round((now - beat.at) / 60000) + " min" : "ever") + " - restarting on ") + to, "orange");
            if (deploy(n, to)) done.push(n);
        });
        return done;
    }

    // --- commands from scripts/caracal.mjs (files in <caracAL>/commands) ---
    function runCommand(c, handleCommand) {
        const args = Array.isArray(c.args) ? c.args : [];
        if (c.cmd === "release") {
            if (!args[0]) return "release: which character?";
            parent.caracAL.shutdown(args[0]);
            return "released " + args[0] + " - caracAL stops it (until 'take' or a caracAL restart); log it in through Steam now";
        }
        if (c.cmd === "take") {
            if (!args[0]) return "take: which character?";
            const to = args[1] ? args.slice(1).join(" ") : storage.teamServer(config);
            return deploy(args[0], to) ? "taking " + args[0] + " back into caracAL on " + to + " - close it in Steam first" : "take: no such server " + to;
        }
        // Lift the 24 h sell protection of pieces dropped off the gear plan (v1.240.109): "unprotect <item> [item ...]".
        if (c.cmd === "unprotect") {
            if (!settings) return "unprotect: live settings are not running";
            if (!args.length) return "unprotect: which item?";
            return args.map(function (n) { const bad = settings.unprotect(n, c.from || "cli"); return bad || n + " may be sold again"; }).join("; ");
        }
        // The Overview's Reset (v1.240.108): one bot takes the file, every character's live state reads the time
        // (caracal/live.js checkReset) and measures its per-hour numbers from then on.
        if (c.cmd === "ratereset") {
            setS("bot_rates_reset", { at: Date.now(), by: c.from || "?" });
            return "per-hour numbers reset for every character";
        }
        // Live settings from the web app (v1.240.69, caracal/live-settings.js): "set <key> <json value>", "clear <key>".
        if (c.cmd === "set" || c.cmd === "clear") {
            if (!settings) return c.cmd + ": live settings are not running";
            let value;
            if (c.cmd === "set") { try { value = JSON.parse(args[1]); } catch (e) { return "set " + args[0] + ": the value is not JSON (" + args[1] + ")"; } }
            const bad = c.cmd === "set" ? settings.set(args[0], value, c.from || "web app") : settings.clear(args[0], c.from || "web app");
            return bad ? c.cmd + " refused: " + bad : (c.cmd === "set" ? "live setting " + args[0] + (/^gearPlan\.(ladders\.slots\.|swapSets$)/.test(args[0]) ? " set" : " = " + JSON.stringify(value)) : "live setting " + args[0] + " back to config.js");
        }
        const r = handleCommand ? handleCommand(c.cmd, args) : -1;
        return r === -1 || r === undefined ? "unknown command /" + c.cmd : "/" + c.cmd + (args.length ? " " + args.join(" ") : "") + " done";
    }
    function commandCheck(handleCommand) {
        let fs, path;
        try { fs = require("fs"); path = require("path"); } catch (e) { return 0; }
        const dir = path.resolve("commands");
        let files;
        try { files = fs.readdirSync(dir).filter(function (f) { return /\.json$/.test(f); }).sort(); } catch (e) { return 0; }
        let ran = 0;
        files.forEach(function (f) {
            const full = path.join(dir, f);
            let c;
            try { c = JSON.parse(fs.readFileSync(full, "utf8")); } catch (e) { return; }
            if (!c || (c.to !== me && c.to !== "*")) return;
            try { fs.unlinkSync(full); } catch (e) { return; } // another character took it first
            let out;
            try { out = runCommand(c, handleCommand); } catch (e) { out = "/" + c.cmd + " failed: " + basics.errReason(e); }
            log("command: " + out, "yellow");
            ran++;
        });
        return ran;
    }

    function start(handleCommand) {
        log("caracAL helpers on: " + (me === merch ? "own hops, " : "") + "watchdog over the siblings, commands from scripts/caracal.mjs");
        setInterval(function () {
            try { if (me === merch) hopCheck(); } catch (e) { log("hop: " + basics.errReason(e), "red"); }
            try { commandCheck(handleCommand); } catch (e) { log("commands: " + basics.errReason(e), "red"); }
        }, 2000);
        setInterval(function () {
            try { watchCheck(Date.now()); } catch (e) { log("watchdog: " + basics.errReason(e), "red"); }
        }, wd.checkEveryMs || 15000);
    }

    return { start: start, hopCheck: hopCheck, watchCheck: watchCheck, commandCheck: commandCheck, runCommand: runCommand };
};
module.exports.realmKey = realmKey;
