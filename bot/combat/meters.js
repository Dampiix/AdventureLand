// =====================================================================
// combat/meters.js - the hit, DPS and kill logs (filled by the socket listeners in combat/fighter.js), the /dps and /kills
// reports, the death analysis.
// Part of bot_fighter (module plan, stage 5): moved verbatim from the old single-file core/fighter.js. The parts share
// one internal state (ftr: the farm target, walks, waits, the strike intent, chests) and call each other through ftr;
// outside dependencies come in deps (game, util, config, comms, bus, party, targeting, supply, events, cave, hunts,
// gear, teamStats, cls - the class module).
// =====================================================================

const combatLog = require("../lib/combat-log.js"); // the page's combat logs, one owner (v1.240.104)

module.exports = function install(ftr, deps) {
    const config = deps.config;
    const util = deps.util;
    const party = deps.party;
    const PAGE = parent;
    const HIT_LOG_MS = 10 * 1000;
    const meterCfg = config.meter || {};

    // The socket listeners that fill the logs (lib/combat-log.js) - started once by the fighter (moved here from
    // combat/fighter.js in v1.240.105).
    function startLogs() {
        const game = deps.game;
        // Death analysis (2026-11-18: three deaths at level-1 bats the pack check called harmless):
        // the hits we took in the last 10 s (attacker, level, damage) and the potions drunk then go
        // to the log when we die. One socket listener for the page (reloads would stack them).
        // The listener lives on the game page and outlasts a bot reload: it holds the page window
        // itself (the old CODE frame's "parent" is null after a reload - every hit threw and the
        // log filled with "{}", 2026-11-18), and each load swaps the previous listener for its own.
        try {
            game.onSocket("hit", "Hit", function (d) {
                try {
                    if (!d || !d.damage || !PAGE.character || d.id !== PAGE.character.id) return;
                    const a = PAGE.entities && PAGE.entities[d.hid];
                    const hits = combatLog.hits();
                    hits.push({ t: Date.now(), dmg: d.damage, who: a ? a.mtype + " L" + (a.level || 1) : String(d.hid || "?") });
                    util.noteHitTaken(d, a); // learned hit factor for the safety checks (2026-11-22)
                    while (hits.length && Date.now() - hits[0].t > HIT_LOG_MS) hits.shift();
                } catch (e) { /* analysis only */ }
            });
        } catch (e) { /* no socket */ }
        // Damage meter (player request 2026-11-19): real damage per second from the game's "hit"
        // events - ours, and on the leader every party member's it sees. Logged every
        // config.meter.everyMs, "/dps" prints it now. Listener swapped on each load like the one above.
        try {
            game.onSocket("hit", "Dps", function (d) {
                try {
                    if (!d || !d.damage || !PAGE.entities || !d.hid) return;
                    const target = PAGE.entities[d.id];
                    if (!target || target.type !== "monster") return; // damage on monsters only (no heals, no hits on us)
                    const dps = combatLog.dps();
                    dps.push({ t: Date.now(), who: String(d.hid), dmg: d.damage, kill: !!d.kill });
                    const keep = (meterCfg.windowMs || 5 * 60 * 1000) + 5000;
                    while (dps.length && Date.now() - dps[0].t > keep) dps.shift();
                } catch (e) { /* meter only */ }
            });
        } catch (e) { /* no socket */ }
        ftr.meterStart = Date.now();
        ftr.lastMeterLog = Date.now();
        BOT_DPS_REPORT = function () { ftr.meterReport(true); };
        // Kills by target (2026-11-22, for the luck catch): drops roll with the luck of the character a monster targets
        // when it dies. The game's "death" event carries that luck (luckm) but comes after the client removed the monster,
        // so every tick notes each monster's target (noteTargets) and a death is counted under the last one seen - our
        // members by name, "none" (no target), "others" (another player). Logged with twice the damage meter's
        // interval, "/kills" prints it now.
        combatLog.lastTargets();
        try {
            game.onSocket("death", "Death", function (d) {
                try {
                    const last = d && combatLog.lastTargets()[d.id];
                    if (!last) return; // not a monster we saw
                    const kills = combatLog.kills();
                    kills.push({ t: Date.now(), target: last.target, mtype: last.mtype, luckm: d.luckm });
                    const keep = Math.max((meterCfg.windowMs || 5 * 60 * 1000) * 2 + 5000, 60 * 60 * 1000); // an hour: spots-taken.js counts slow kills
                    while (kills.length && Date.now() - kills[0].t > keep) kills.shift();
                } catch (err) { /* statistics only */ }
            });
        } catch (e) { /* no socket */ }
        ftr.lastKillLog = Date.now();
        BOT_KILLS_REPORT = function () { ftr.killReport(true); };
    }

    function meterReport(force) {
        const now = Date.now();
        if (!force && (!meterCfg.everyMs || now - ftr.lastMeterLog < meterCfg.everyMs)) return;
        ftr.lastMeterLog = now;
        const win = Math.min(meterCfg.windowMs || 5 * 60 * 1000, now - ftr.meterStart);
        if (win < 10 * 1000) return;
        const team = party.enabled ? party.memberNames() : [character.name];
        const per = {}; let total = 0, kills = 0;
        combatLog.dps().forEach(function (h) {
            if (now - h.t > win || !team.includes(h.who)) return;
            per[h.who] = (per[h.who] || 0) + h.dmg; total += h.dmg;
            if (h.kill) kills++;
        });
        const sec = win / 1000;
        const parts = Object.keys(per).sort(function (a, b) { return per[b] - per[a]; })
            .map(function (n) { return util.shortName(n) + " " + Math.round(per[n] / sec); });
        util.log("dps", (team.length > 1 ? "team " : "") + Math.round(total / sec) + "/s over " + Math.round(sec / 60 * 10) / 10 + " min" +
            (parts.length > 1 ? " (" + parts.join(", ") + ")" : "") + ", " + kills + " kills", "white");
    }
    function noteTargets() {
        const now = Date.now();
        Object.values(PAGE.entities || {}).forEach(function (e) {
            if (e && e.type === "monster" && !e.dead) combatLog.lastTargets()[e.id] = { target: e.target || "", mtype: e.mtype, t: now };
        });
        const lt = combatLog.lastTargets();
        Object.keys(lt).forEach(function (id) { if (now - lt[id].t > 60 * 1000) delete lt[id]; });
    }
    function killReport(force) {
        const now = Date.now();
        const every = (meterCfg.everyMs || 5 * 60 * 1000) * 2;
        if (!force && now - ftr.lastKillLog < every) return;
        ftr.lastKillLog = now;
        const team = party.enabled ? party.memberNames() : [character.name];
        const by = {}, luck = {}; let total = 0;
        combatLog.kills().forEach(function (k) {
            if (now - k.t > every) return;
            const key = !k.target ? "none" : team.includes(k.target) ? k.target : "others";
            if (key === "others") return; // other players' fights: not ours
            by[key] = (by[key] || 0) + 1; total++;
            if (typeof k.luckm === "number") { const l = luck[key] = luck[key] || { s: 0, n: 0 }; l.s += k.luckm; l.n++; }
        });
        if (!total) { if (force) util.log("kills", "no kills of ours in the last " + Math.round(every / 60000) + " min", "white"); return; }
        const parts = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; })
            .map(function (n) { return util.shortName(n) + " " + by[n] + " (" + Math.round(by[n] / total * 100) + " %" + (luck[n] ? ", luck x" + (luck[n].s / luck[n].n).toFixed(2) : "") + ")"; });
        util.log("kills", "by target at death, last " + Math.round(every / 60000) + " min: " + parts.join(", "), "white");
    }
    function samplePotions() {
        const now = Date.now();
        if (ftr.potSamples.length && now - ftr.potSamples[ftr.potSamples.length - 1].t < 1000) return;
        const names = util.potionNames(config.potions);
        ftr.potSamples.push({ t: now, hp: util.countItem(names.hp), mp: util.countItem(names.mp) });
        while (ftr.potSamples.length && now - ftr.potSamples[0].t > HIT_LOG_MS + 2000) ftr.potSamples.shift();
    }
    function logDeathAnalysis() {
        const now = Date.now();
        const hits = combatLog.hits().filter(function (h) { return now - h.t <= HIT_LOG_MS; });
        const by = {};
        hits.forEach(function (h) { const b = by[h.who] = by[h.who] || { n: 0, dmg: 0 }; b.n++; b.dmg += h.dmg; });
        const parts = Object.keys(by).sort(function (a, b) { return by[b].dmg - by[a].dmg; })
            .map(function (k) { return k + ": " + by[k].n + " hits " + by[k].dmg; });
        const first = ftr.potSamples[0], last = ftr.potSamples[ftr.potSamples.length - 1];
        const pots = first && last ? (first.hp - last.hp) + " HP / " + (first.mp - last.mp) + " MP potions" : "potions unknown";
        const total = hits.reduce(function (s, h) { return s + h.dmg; }, 0);
        util.log("death", "last 10 s: " + total + " damage (" + (parts.join(", ") || "no hits seen") + "), " + pots, "red");
    }

    Object.assign(ftr, {
        startLogs: startLogs,
        meterReport: meterReport,
        noteTargets: noteTargets,
        killReport: killReport,
        samplePotions: samplePotions,
        logDeathAnalysis: logDeathAnalysis,
    });
};
