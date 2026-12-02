// =====================================================================
// lib/live-model.js - the team's view of every monster for the web app (docs/headless/WEBAPP.md phase E, v1.240.71).
// Under caracAL, on the leader only (main.js): every 60 s <caracAL>/live/team-model.json with, per monster that spawns
// on a reachable map:
//   - the bot's own team check (targeting.teamVerdict: ok, or why not - abilities, too strong ...) and its objection
//     (targeting.whyUnsafe: not safe for a member, every spot taken)
//   - kills per hour: the team's damage per second over the monster's HP plus 1.5 s per kill for the next target
//     (the kill-rate model checked against measurements 2026-11-30; multi-target splash like Agitate comes on top)
//   - XP and gold per hour from it; gold per kill = (1 + 1.04 x base gold x level 1) x 1.412 x the leader's gold bonus
//     x 0.9 tax, base gold from the server's G.base_gold for that map (sent at login, not in the game files)
//   - how long the team farmed it (bot_farm_experience)
// It only reads; nothing here acts in the game.
// =====================================================================

const MODEL_MS = 60000;
const KILL_EXTRA_S = 1.5; // walking to / taking the next target (lib/basics.js teamCycle uses the same)

module.exports = function createLiveModel(config, util, opts) {
    opts = opts || {};
    const me = character.name;

    function teamDps() {
        let team = [];
        try { team = opts.teamStats && opts.teamStats() ? opts.teamStats().teamStats() : []; } catch (e) { team = []; }
        if (!team || !team.length) team = [util.combatStats ? util.combatStats() : { attack: character.attack, frequency: character.frequency }];
        return team.reduce(function (s, f) { return s + (f.attack || 0) * (f.frequency || 1); }, 0);
    }
    function reachableMaps(m) {
        const out = [];
        Object.keys(G.maps || {}).forEach(function (k) {
            const map = G.maps[k];
            if (!map || map.instance || map.ignore) return;
            if ((map.monsters || []).some(function (p) { return p && p.type === m; })) out.push(k);
        });
        return out;
    }
    function goldPerKill(base) {
        if (!base) return null;
        return (1 + 1.04 * base) * 1.412 * (character.goldm || 1) * 0.9;
    }

    function build() {
        const t = opts.targeting ? opts.targeting() : null;
        const dps = teamDps();
        let farmed = {};
        try { farmed = get("bot_farm_experience:" + me) || {}; } catch (e) { farmed = {}; }
        const out = {};
        Object.keys(G.monsters || {}).forEach(function (m) {
            const def = G.monsters[m];
            const maps = reachableMaps(m);
            if (!def || !maps.length) return;
            const golds = (G.base_gold && G.base_gold[m]) || {};
            // the map with the most base gold among the reachable ones
            const map = maps.slice().sort(function (a, b) { return (golds[b] || 0) - (golds[a] || 0); })[0];
            const base = golds[map] || null;
            // never more kills than the map's spawns give (v1.240.81, player report 2026-12-02: 2 Squigtoads with a 120 s
            // respawn showed 1,189 kills/h - at most 60): count x 3600 / respawn over the map's spawn boxes
            const spawnCap = (def.respawn > 0) ? ((G.maps[map] && G.maps[map].monsters) || []).reduce(function (s, p) {
                return p && p.type === m ? s + (p.count || 1) * 3600 / def.respawn : s;
            }, 0) : 0;
            const byDamage = dps > 0 && def.hp ? 3600 / (def.hp / dps + KILL_EXTRA_S) : null;
            const kills = byDamage && spawnCap > 0 ? Math.min(byDamage, spawnCap) : byDamage;
            const gpk = goldPerKill(base);
            let verdict = null, objection = null;
            try { verdict = t && t.teamVerdict ? t.teamVerdict(m) : null; } catch (e) { verdict = { ok: false, why: "check failed: " + util.errReason(e) }; }
            try { objection = t && t.whyUnsafe ? t.whyUnsafe(m) : null; } catch (e) { objection = null; }
            out[m] = {
                ok: !!(verdict && verdict.ok) && !objection,
                why: verdict && !verdict.ok ? verdict.why : objection || null,
                abilities: Object.keys(def.abilities || {}),
                map: map, baseGold: base,
                killsPerHour: kills ? Math.round(kills) : null,
                // a kill faster than the walk to the next target: walking and respawns decide, the numbers are an upper bound
                walkLimited: !!(dps > 0 && def.hp && def.hp / dps < KILL_EXTRA_S),
                respawnLimited: !!(byDamage && spawnCap > 0 && spawnCap < byDamage),
                xpPerHour: kills && def.xp > 0 ? Math.round(kills * def.xp) : null,
                goldPerKill: gpk ? Math.round(gpk) : null,
                goldPerHour: kills && gpk ? Math.round(kills * gpk) : null,
                farmedMs: farmed[m] && farmed[m].ms ? farmed[m].ms : 0,
            };
        });
        return { at: Date.now(), leader: me, teamDps: Math.round(dps), goldm: character.goldm || 1, baseGoldKnown: !!G.base_gold, monsters: out };
    }

    function write(data) {
        const fs = require("fs"), path = require("path");
        const dir = path.resolve("live");
        try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* exists */ }
        const file = path.join(dir, "team-model.json"), tmp = file + ".tmp";
        const text = JSON.stringify(data);
        fs.writeFileSync(tmp, text);
        try { fs.renameSync(tmp, file); } catch (e) { fs.writeFileSync(file, text); }
    }
    function start() {
        let failedAt = 0;
        const tick = function () {
            try { write(build()); } catch (e) {
                if (Date.now() - failedAt > 10 * 60 * 1000) { failedAt = Date.now(); util.log("live", "team model not written: " + util.errReason(e), "orange"); }
            }
        };
        setTimeout(tick, 20000); // after the team's stats came in
        setInterval(tick, MODEL_MS);
    }
    return { start: start, build: build };
};
