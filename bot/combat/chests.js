// =====================================================================
// combat/chests.js - the chest opener: the fighter with the highest gold bonus opens party chests; gold and luck multipliers shared.
// Part of bot_fighter (module plan, stage 5): moved from the old single-file core/fighter.js (verbatim; since then team view step 5). The parts share
// one internal state (ftr: the farm target, walks, waits, the strike intent, chests) and call each other through ftr;
// outside dependencies come in deps (game, util, config, comms, bus, party, targeting, supply, events, cave, hunts,
// gear, teamStats, teamView, cls - the class module).
// Team view step 5 (2026-11-25): the leader reads the members' gold multipliers live and the members read the leader's
// opener choice live (same client and server); the goldm / opener messages stay as the fallback.
// =====================================================================

module.exports = function install(ftr, deps) {
    const config = deps.config;
    const util = deps.util;
    const party = deps.party;
    const co = (config.party && config.party.chestOpener) || {};

    // ---- chest opener (player decision 2026-11-20) ---------------------------------
    // A party chest's gold uses the OPENER's gold multiplier for everyone (game guide: opener
    // within 400 px, within 8 min). So the fighter with the highest gold bonus opens them; the
    // others leave a chest to it - unless it is dead, out of sight or farther than awayRange
    // from the chest (its bonus would not count anyway), or the chest has waited fallbackMs.
    // The game's own loot() opens every chest on the map, whoever is first.
    ftr.goldOf = {}; // fighter -> { g, at } gold multipliers the others reported
    ftr.lastGoldSend = 0, ftr.lastLootAt = 0, ftr.lastOpenerSend = 0, ftr.lastOpenerSent = "";
    ftr.leaderOpener = null; // { name, at } - the leader's choice (members follow it)
    ftr.openerSource = null; // "view" | "msg" | "own": where a member's opener choice came from last (step 5, journal)
    ftr.lastStuckLog = 0;
    ftr.chestSeen = {}; // chest id -> first time we saw it
    // The members' luck multipliers ride along (v1.227.5): the leader's drop estimate weighs each member's own luck
    // (drops.luckFactor - party drop rolls use the luck of the monster's target and of every contributor).
    const luckOf = {}; // fighter -> { l, at }
    // Live from the team view (step 5, 2026-11-25): a member in our client on our server counts with its luck now (the
    // report is up to 30 s old - the priest's luck swap changes it at once); the others by their report.
    deps.bus.provide("memberLuck", function () {
        const out = Object.assign({}, luckOf);
        ((config.team && config.team.fighters) || []).forEach(function (n) {
            if (n === character.name) return;
            const l = ftr.liveMult(n, "luckm");
            if (l !== null) out[n] = { l: l, at: Date.now() };
        });
        return out;
    }); // read by drops
    deps.comms.on("goldm", function (data, from) {
        if (!data || typeof data.g !== "number" || !((config.team && config.team.fighters) || []).includes(from)) return;
        ftr.goldOf[from] = { g: data.g, at: Date.now() };
        if (typeof data.l === "number") luckOf[from] = { l: data.l, at: Date.now() };
    });
    // One decision for the whole team (2026-11-20): every fighter choosing on its own from
    // reports up to a minute old disagreed when a gold bonus changed - the priest saw another
    // opener, the others saw the priest, and the bees' chests piled up until fallbackMs.
    deps.comms.on("opener", function (data, from) {
        if (from !== config.leader || !data || !data.name) return;
        ftr.leaderOpener = { name: data.name, at: Date.now() };
    });

    function shareGold() {
        const now = Date.now();
        const team = (config.team && config.team.fighters) || [];
        const others = party.memberNames().filter(function (n) { return n !== character.name && team.includes(n); });
        if (party.isLeader) {
            // The leader tells everyone its choice: every 5 s, at once when it changes.
            const op = chooseOpener();
            if (op !== ftr.lastOpenerSent || now - ftr.lastOpenerSend > 5000) {
                ftr.lastOpenerSent = op;
                ftr.lastOpenerSend = now;
                others.forEach(function (n) { deps.comms.send(n, "opener", { name: op }); });
            }
        }
        if (now - ftr.lastGoldSend < 30 * 1000) return;
        ftr.lastGoldSend = now;
        if (!party.isLeader && config.leader && others.includes(config.leader)) deps.comms.send(config.leader, "goldm", { g: character.goldm || 1, l: character.luckm || 1 });
    }
    // A teammate's multiplier (goldm, luckm) live from its team view entry, or null (not in our client / server).
    function liveMult(name, key) {
        try {
            const tv = deps.teamView;
            const e = tv && tv.member(name);
            const c = e && e.game();
            const v = c && c[key];
            return typeof v === "number" ? v : (c ? 1 : null); // the game leaves it out at 1
        } catch (x) { return null; }
    }
    // The leader's opener choice live from its entry, or null.
    function liveLeaderOpener() {
        try {
            const tv = deps.teamView;
            const e = tv && tv.member(config.leader);
            const op = e && e.bot && e.bot.opener ? e.bot.opener() : null;
            return typeof op === "string" && op ? op : null;
        } catch (x) { return null; }
    }
    // Journal only when the team view comes in or drops out (not the leader's own choice at every start).
    function noteOpenerSource(src) {
        if (ftr.openerSource === src) return;
        const was = ftr.openerSource;
        ftr.openerSource = src;
        if (src !== "view" && was !== "view") return;
        util.log("party", "chest opener choice: " + (src === "view" ? "live from the leader (team view)" : src === "msg" ? "the leader's message" : "our own"), "white");
    }
    // Members: the leader's choice - live from its entry, else its message while fresh; the leader (or without it): our own.
    function chestOpener() {
        if (!party.isLeader) {
            const live = liveLeaderOpener();
            if (live) { noteOpenerSource("view"); return live; }
            if (ftr.leaderOpener && Date.now() - ftr.leaderOpener.at < 30 * 1000) { noteOpenerSource("msg"); return ftr.leaderOpener.name; }
        }
        noteOpenerSource("own");
        return chooseOpener();
    }
    // The fighter that opens chests: config fixed one, else the highest gold multiplier among
    // the team fighters in the party (reports younger than 3 min); ties: the leader, then team order.
    function chooseOpener() {
        const team = (config.team && config.team.fighters) || [];
        const here = team.filter(function (n) { return n === character.name || party.memberNames().includes(n); });
        if (co.fixed && here.includes(co.fixed)) return co.fixed;
        let best = null, bestG = -1;
        const order = [config.leader].concat(team).filter(function (n, i, a) { return n && a.indexOf(n) === i && here.includes(n); });
        order.forEach(function (n) {
            const live = n === character.name ? null : liveMult(n, "goldm"); // live first (step 5), else the report
            const g = n === character.name ? (character.goldm || 1)
                : live !== null ? live
                : (ftr.goldOf[n] && Date.now() - ftr.goldOf[n].at < 3 * 60 * 1000 ? ftr.goldOf[n].g : null);
            if (g !== null && g > bestG + 1e-9) { best = n; bestG = g; }
        });
        return best || character.name;
    }
    function openerAway(name, chest) {
        if (name === character.name) return false;
        const p = get_player(name);
        if (!p || p.rip || (p.map && p.map !== character.map)) return true;
        return Math.hypot((p.x || 0) - chest.x, (p.y || 0) - chest.y) > (co.awayRange || 400);
    }
    function lootChests() {
        if (party.enabled) shareGold(); // before the chest rule (v1.240.102): the leader's drop estimate needs our luck
        if (!co.enabled || !party.enabled) { loot(); return; }
        const now = Date.now();
        if (now - ftr.lastLootAt < Math.min(300, (character.ping || 100) * 3)) return;
        const opener = chestOpener();
        const ids = Object.keys(parent.chests || {});
        Object.keys(ftr.chestSeen).forEach(function (id) { if (!ids.includes(id)) delete ftr.chestSeen[id]; });
        // Diagnosis (2026-11-20: a pile of chests stayed behind): any fighter with chests older than
        // twice fallbackMs says what it sees - at most every 2 min.
        if (now - ftr.lastStuckLog > 2 * 60 * 1000) {
            const oldIds = ids.filter(function (id) { return ftr.chestSeen[id] && now - ftr.chestSeen[id] > 2 * (co.fallbackMs || 10000); });
            if (oldIds.length >= 3) {
                ftr.lastStuckLog = now;
                const c0 = parent.chests[oldIds[0]] || {};
                const fromLeader = !party.isLeader && (ftr.openerSource === "view" || ftr.openerSource === "msg");
                util.log("loot", oldIds.length + " chests older than " + Math.round(2 * (co.fallbackMs || 10000) / 1000) + " s - opener " + opener +
                    (opener === character.name ? " (us)" : " (away: " + openerAway(opener, c0) + ")") + ", choice from " + (fromLeader ? "leader" : "own") +
                    ", first at " + Math.round(Math.hypot((c0.x || 0) - character.x, (c0.y || 0) - character.y)) + " px, items " + (c0.items || 0) + "/" + character.esize, "orange");
            }
        }
        let opened = 0;
        for (let i = 0; i < ids.length && opened < 2; i++) {
            const id = ids[i], chest = parent.chests[id];
            if (!chest) continue;
            if (!ftr.chestSeen[id]) ftr.chestSeen[id] = now;
            if ((chest.items || 0) > character.esize || (chest.last_loot && now - chest.last_loot < 1600)) continue;
            if (opener !== character.name && !openerAway(opener, chest) && now - ftr.chestSeen[id] < (co.fallbackMs || 30000)) continue;
            chest.last_loot = now;
            ftr.lastLootAt = now;
            opened++;
            try { Promise.resolve(loot(id)).catch(function () {}); } catch (e) { /* chest gone */ }
        }
    }

    Object.assign(ftr, {
        shareGold: shareGold,
        chestOpener: chestOpener,
        chooseOpener: chooseOpener,
        liveMult: liveMult,
        openerAway: openerAway,
        lootChests: lootChests,
    });
};
