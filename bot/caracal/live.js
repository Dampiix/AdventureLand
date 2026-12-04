// =====================================================================
// caracal/live.js (moved from lib/ in v1.240.105) - the character's live state for the web app (docs/headless/WEBAPP.md phase B, v1.240.67).
// Under caracAL only (main.js starts it there; the Steam client can't write files): every 5 s <caracAL>/live/<name>.json
// with what the web app shows - level and XP with XP per hour and the time to the next level, gold, HP/MP, where, what the
// bot does (status, farm target, team goal, event, manual mode), worn gear, the bag, the last drops we looted and the
// last journal lines. Written to a temp file and renamed, so the web server never reads half a file.
// Drops: a chest carries no monster, so the monster that died closest to it in the second before is taken
// ("death" + "drop"); "chest_opened" gives the items with us as looter and our own gold from every chest of the party.
// Reset (v1.240.108, player request): the web app's "Reset" stores bot_rates_reset { at } in caracAL's storage; every
// character empties its hour windows (XP, chests, chest gold, looted items) at its next step and measures from then on,
// so a new farm target's rates don't mix with the old one's.
// Loot (v1.240.112, player request: the drop counts started over with every restart): the items we looted since the last
// Reset are kept in caracAL's storage (bot_loot:<name> { since, items }), so they add up across restarts and deploys; the
// web app shows the total and the average per hour since then. A Reset while we were down starts them over at our start.
// Nothing here acts in the game; it only reads.
// =====================================================================

const game = require("../lib/game.js");

const WRITE_MS = 5000;
const XP_WINDOW_MS = 60 * 60 * 1000;   // XP per hour over the last hour
const DROPS_KEEP = 50;
const JOURNAL_KEEP = 30;
const DEATH_MATCH_MS = 1500;
const RESET_KEY = "bot_rates_reset";
const LOOT_KEY = "bot_loot:";           // a chest dropped this soon after a death near it is that monster's

module.exports = function createLive(config, util, opts) {
    opts = opts || {};
    const me = character.name;
    const now = opts.now || function () { return Date.now(); };
    const startedAt = now();
    const xpSamples = [];                // [t, gained so far]
    let gained = 0, lastXp = null, lastLevel = null, lastMax = null;
    const deaths = [];                   // recent monster deaths { t, mtype, x, y, map }
    const chests = {};                   // chest id -> { t, mtype }
    const drops = [];                    // { t, from, items: [{ name, level, q }], gold }
    const opened = [];                   // times of the chests we opened (kills per hour)
    const received = [];                 // [t, gold] our own gold from every chest of the party (gold per hour)
    let loot = null;                     // { since, items: { name: copies } } - the items we looted since the Reset (stored)
    let since = startedAt;               // the hour windows measure from here: the start or the last reset

    // The stored loot, if it belongs to the current Reset (or, without one, is ours from an earlier start).
    function loadLoot() {
        let r = null, s = null;
        try { r = get(RESET_KEY); s = get(LOOT_KEY + me); } catch (e) { /* storage unavailable */ }
        const resetAt = r && r.at ? r.at : 0;
        // none stored for this Reset: from our start - not the Reset's time, nothing was counted in between
        loot = s && s.since && s.items && s.since >= resetAt ? s : { since: startedAt, items: {} };
    }
    function saveLoot() { try { set(LOOT_KEY + me, loot); } catch (e) { /* storage unavailable */ } }
    // The web app's Reset (v1.240.108): one newer than our window's start empties the windows and the loot.
    function checkReset() {
        let r = null;
        try { r = get(RESET_KEY); } catch (e) { return false; }
        if (!r || !(r.at > since)) return false;
        since = r.at;
        xpSamples.length = 0; opened.length = 0; received.length = 0;
        loot = { since: r.at, items: {} };
        saveLoot();
        sampleXp();
        return true;
    }

    // XP gained across level-ups: a level-up adds what was left of the old level.
    function sampleXp() {
        const t = now(), xp = character.xp || 0, lvl = character.level || 0;
        if (lastXp !== null) {
            if (lvl === lastLevel && xp >= lastXp) gained += xp - lastXp;
            else if (lvl > lastLevel) gained += Math.max(0, (lastMax || 0) - lastXp) + xp;
        }
        lastXp = xp; lastLevel = lvl; lastMax = character.max_xp || lastMax;
        xpSamples.push([t, gained]);
        while (xpSamples.length && t - xpSamples[0][0] > XP_WINDOW_MS) xpSamples.shift();
    }
    function xpPerHour() {
        if (xpSamples.length < 2) return null;
        const a = xpSamples[0], b = xpSamples[xpSamples.length - 1];
        const ms = b[0] - a[0];
        return ms >= 5 * 60 * 1000 ? (b[1] - a[1]) * 3600000 / ms : null; // at least 5 min of samples
    }

    // The game's "death" comes after the client removed the monster: its type from the fighter's target notes
    // (combat/fighter.js, __botLastTarget, every tick), or from the entity while it is still there.
    // Time to the next level at the XP per hour of the last hour; none over 30 days (an idle hour - an event, a walk -
    // gave "16799 h", tested 2026-11-30).
    function levelUpIn(xph) {
        if (!xph || xph <= 0) return null;
        const ms = Math.round((character.max_xp - character.xp) / xph * 3600000);
        return ms > 30 * 24 * 3600000 ? null : ms;
    }

    function onDeath(d) {
        if (!d || !d.id) return;
        const e = parent.entities ? parent.entities[d.id] : null;
        const noted = require("../lib/combat-log.js").lastTargets()[d.id] || null; // the page's combat log (v1.240.104)
        const mtype = (e && e.type === "monster" && e.mtype) || (noted && noted.mtype) || null;
        if (!mtype) return;
        const death = { t: now(), mtype: mtype, x: e ? e.x : null, y: e ? e.y : null, map: character.map };
        deaths.push(death);
        while (deaths.length > 30) deaths.shift();
        // The chest may come first (tested 2026-11-30: 4 of 5 gscorpion chests had no monster): a chest without one,
        // dropped in the last DEATH_MATCH_MS, gets this monster - the closest by place when both are known.
        let best = null, bestScore = Infinity;
        Object.keys(chests).forEach(function (id) {
            const c = chests[id];
            if (c.mtype || death.t - c.t > DEATH_MATCH_MS || c.map !== death.map) return;
            const score = c.x != null && death.x != null ? Math.hypot(c.x - death.x, c.y - death.y) : 1e6 + (death.t - c.t);
            if (score < bestScore) { best = c; bestScore = score; }
        });
        if (best) best.mtype = mtype;
    }
    function onDrop(d) {
        if (!d || !d.id) return;
        const t = now();
        let best = null, bestScore = Infinity;
        deaths.forEach(function (x) {
            if (t - x.t > DEATH_MATCH_MS || x.map !== character.map) return;
            // closest by place when both are known, else the latest death
            const score = x.x != null && d.x != null ? Math.hypot(x.x - d.x, x.y - d.y) : 1e6 + (t - x.t);
            if (score < bestScore) { best = x; bestScore = score; }
        });
        if (best) deaths.splice(deaths.indexOf(best), 1); // one chest per death
        chests[d.id] = { t: t, mtype: best ? best.mtype : null, x: d.x != null ? d.x : null, y: d.y != null ? d.y : null, map: character.map };
        Object.keys(chests).forEach(function (id) { if (t - chests[id].t > 15 * 60 * 1000) delete chests[id]; });
    }
    function onOpened(d) {
        if (!d || !d.id) return;
        checkReset();
        const t = now();
        const c = chests[d.id];
        delete chests[d.id];
        const mine = (d.items || []).filter(function (i) { return i && i.looter === me; })
            .map(function (i) { return { name: i.name, level: i.level || 0, q: i.q || 1 }; });
        // Our own gold from this chest (v1.240.72): the server sends every party member its own amount in "chest_opened"
        // (server.js: chest gold x the member's share x the opener's gold bonus, after tax) - also when another one of us
        // opened it. Before only the opener's amount was kept, so the team view showed one share.
        const gold = d.gold > 0 ? Math.round(d.gold) : 0;
        if (d.opener === me) opened.push(t);
        if (gold) received.push([t, gold]);
        if (!loot) loadLoot();
        mine.forEach(function (i) { loot.items[i.name] = (loot.items[i.name] || 0) + i.q; });
        if (mine.length) saveLoot();
        while (opened.length && t - opened[0] > XP_WINDOW_MS) opened.shift();
        while (received.length && t - received[0][0] > XP_WINDOW_MS) received.shift();
        if (!mine.length && !gold) return;
        drops.push({ t: t, from: c ? c.mtype : null, items: mine, gold: gold, opener: d.opener || null });
        while (drops.length > DROPS_KEEP) drops.shift();
    }

    function slots() {
        const out = {};
        Object.keys(character.slots || {}).forEach(function (s) {
            const it = character.slots[s];
            if (!it || /^trade\d+$/.test(s)) return;
            out[s] = { name: it.name, level: it.level || 0, stat: it.stat_type || null, p: it.p || null };
        });
        return out;
    }
    function bag() {
        return (character.items || []).map(function (i) { return i ? { name: i.name, level: i.level || 0, q: i.q || 1, p: i.p || null, l: i.l ? 1 : 0 } : null; });
    }
    function journal() {
        try { return (get("bot_journal:" + me) || []).slice(-JOURNAL_KEEP); } catch (e) { return []; }
    }

    function snapshot() {
        checkReset();
        const entry = opts.entry ? opts.entry() : null;
        const b = (entry && entry.bot) || {};
        const opt = function (fn) { try { return fn ? fn() : null; } catch (e) { return null; } };
        const xph = xpPerHour();
        const t = now();
        const hourOpened = opened.filter(function (o) { return t - o <= XP_WINDOW_MS; });
        const hourGold = received.filter(function (o) { return t - o[0] <= XP_WINDOW_MS; });
        const span = Math.min(XP_WINDOW_MS, t - since);
        if (!loot) loadLoot();
        return {
            name: me, ctype: character.ctype, role: entry ? entry.role : null, version: config.version, at: t, startedAt: startedAt, ratesSince: since,
            server: parent.server_region + " " + parent.server_identifier, map: character.map, x: Math.round(character.x), y: Math.round(character.y),
            level: character.level, xp: character.xp, max_xp: character.max_xp, xpPerHour: xph,
            levelUpInMs: levelUpIn(xph),
            gold: character.gold, hp: character.hp, max_hp: character.max_hp, mp: character.mp, max_mp: character.max_mp, rip: !!character.rip,
            party: character.party || null,
            status: opt(b.status), farm: opt(b.farm), goal: opt(b.goal), event: opt(b.event), manual: !!opt(b.manual),
            slots: slots(), items: bag(), isize: character.isize, esize: character.esize,
            drops: drops.slice().reverse(),
            // count: chests we opened; gold: our own gold from all chests (the team's = the sum over its fighters)
            chests: { count: hourOpened.length, gold: hourGold.reduce(function (s, o) { return s + o[1]; }, 0), spanMs: span },
            // what we looted since the Reset, item -> copies, across restarts (each item has one looter, so the team's =
            // the sum; v1.240.112 - v1.240.107 kept the last hour in memory)
            loot: { since: loot.since, items: loot.items },
            // the character sheet's numbers (the web app's Overview panel, 2026-12-02)
            stats: { attack: character.attack, heal: character.heal, armor: character.armor, resistance: character.resistance,
                speed: character.speed, frequency: character.frequency, luck: character.luckm, goldm: character.goldm, xpm: character.xpm,
                crit: character.crit, critdamage: character.critdamage, evasion: character.evasion, range: character.range },
            age: character.age, skin: character.skin,
            journal: journal(),
        };
    }

    // Under caracAL the runner has Node's require: the file lands in <caracAL>/live (caracAL's working folder).
    function write(data) {
        const fs = require("fs"), path = require("path");
        const dir = path.resolve("live");
        try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* exists */ }
        const file = path.join(dir, me + ".json"), tmp = file + ".tmp";
        const text = JSON.stringify(data);
        fs.writeFileSync(tmp, text);
        try { fs.renameSync(tmp, file); } catch (e) { fs.writeFileSync(file, text); } // a reader holding the file on Windows
    }

    function tick() {
        sampleXp();
        write(snapshot());
    }
    function start() {
        try {
            game.onSocket("death", "LiveDeath", function (d) { try { onDeath(d); } catch (e) { /* live only */ } });
            game.onSocket("drop", "LiveDrop", function (d) { try { onDrop(d); } catch (e) { /* live only */ } });
            game.onSocket("chest_opened", "LiveOpened", function (d) { try { onOpened(d); } catch (e) { /* live only */ } });
        } catch (e) { util.log("live", "no socket listeners: " + util.errReason(e), "orange"); }
        let failedAt = 0;
        setInterval(function () {
            try { tick(); } catch (e) {
                if (now() - failedAt > 10 * 60 * 1000) { failedAt = now(); util.log("live", "state file not written: " + util.errReason(e), "orange"); }
            }
        }, WRITE_MS);
        util.log("live", "state for the web app every " + WRITE_MS / 1000 + " s (live/" + me + ".json)", "white");
    }

    return { start: start, snapshot: snapshot, tick: tick, onDeath: onDeath, onDrop: onDrop, onOpened: onOpened, sampleXp: sampleXp, xpPerHour: xpPerHour };
};
