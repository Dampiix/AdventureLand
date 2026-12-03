// =====================================================================
// bot_main – entry point for EVERY character (slot "bot_main").
//
// Run it on the team's leader in the client. The leader starts the
// other characters of the current phase as CODE-only characters in the
// same client, each running this same slot. Every character looks itself
// up in bot_config and loads its role:
//   fighter  -> bot_fighter + its class module + party + team stats + cave + hunts + events + drops + targeting + gear +
//               supply
//   merchant -> bot_merchant + bot_workshop + bot_scout
//   everyone -> bot_bus, bot_comms (direct to teammates in this client, else the server) and the team view entry
// =====================================================================

const BOT_CONFIG = require_code("bot_config");
const BOT_UTIL = require_code("bot_util");
BOT_UTIL.deriveTeam(BOT_CONFIG);

// v1.233.0 (player decision 2026-11-24): the bot's own names no longer carry the first account's prefix - page
// variables "__bot...", storage keys "bot_...", message protocol "bot1". On the first start after the update the old
// ones are taken over: socket listeners under the old names come off (else every hit/death counted twice until a
// page reload), the cave_request wrapper is undone, page data and stored data (journal, trade logs, timers, ...)
// move to the new names. OLD is built, so a search for the old prefix finds only this block.
(function migrateFromOldPrefix() {
    const OLD = "dm" + "px";
    try {
        const P = parent;
        [["death", "DeathFn"], ["death", "BossDeathFn"], ["hit", "HitFn"], ["hit", "DpsFn"], ["hit", "UnstackFn"], ["action", "ActFn"], ["hit", "ActHitFn"]]
            .forEach(function (x) {
                const fn = P["__" + OLD + x[1]];
                if (fn && P.socket) { try { P.socket.off(x[0], fn); } catch (e) { /* gone */ } }
                delete P["__" + OLD + x[1]];
            });
        if (P["__" + OLD + "CaveReqOrig"]) P.cave_request = P["__" + OLD + "CaveReqOrig"];
        ["CaveReqOrig", "CaveHook", "CaveDone", "ChatCmd"].forEach(function (k) { delete P["__" + OLD + k]; });
        ["Deaths", "Kills", "Hits", "Dps", "LastTarget", "Inflight", "DoomedSkips"].forEach(function (k) {
            if (P["__" + OLD + k] !== undefined && P["__bot" + k] === undefined) P["__bot" + k] = P["__" + OLD + k];
            delete P["__" + OLD + k];
        });
        if (P[OLD + "LogFilter"]) P.botLogFilter = true; // the old log filter stays in front of add_log
        if (P["__" + OLD + "SayOriginal"]) { P.say = P["__" + OLD + "SayOriginal"]; delete P["__" + OLD + "SayOriginal"]; }
    } catch (e) { /* not in a browser client */ }
    try {
        const ls = window.localStorage, from = "cstore_" + OLD + "_", keys = [];
        for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.indexOf(from) === 0) keys.push(k); }
        keys.forEach(function (k) {
            const nk = "cstore_bot_" + k.slice(from.length);
            if (ls.getItem(nk) === null) ls.setItem(nk, ls.getItem(k));
            ls.removeItem(k);
        });
        if (keys.length) BOT_UTIL.log("bot", "storage: " + keys.length + " keys moved to the bot_ prefix", "yellow");
    } catch (e) { /* storage unavailable */ }
})();
const createBotComms = require_code("bot_comms");

const BOT_CLASS_SLOTS = {
    paladin: "bot_class_paladin",
    mage: "bot_class_mage",
    priest: "bot_class_priest",
    ranger: "bot_class_ranger",
    warrior: "bot_class_warrior",
    rogue: "bot_class_rogue",
};

let botRunner = null;
let botComms = null;
let botParty = null;
let botSupply = null;
let botTargeting = null;
let botEvents = null; // on_magiport (v1.228.1)

function noClassModule() {
    return {
        name: character.ctype,
        survive: function () { return false; },
        support: function () { return false; },
        fight: function () { return false; },
    };
}

function startTeam() {
    const phase = BOT_CONFIG.phases[BOT_CONFIG.phase] || {};
    (phase.startWithLeader || []).forEach(function (name) {
        start_character(name, "bot_main")
            .then(function () { BOT_UTIL.log("bot", "started " + name, "green"); })
            .catch(function (e) { BOT_UTIL.log("bot", "could not start " + name + ": " + BOT_UTIL.errReason(e), "red"); });
    });
}

// A module's view of ctx (stage 7a): only the named modules, each read and written through to ctx.
function moduleView(ctx, names) {
    const v = {};
    names.forEach(function (n) {
        Object.defineProperty(v, n, { enumerable: true, get: function () { return ctx[n]; }, set: function (x) { ctx[n] = x; } });
    });
    return v;
}

// Our entry in the team view (step 0): who we are, our live game object, what the bot is doing - read through getters,
// so a reader always gets the current value. Action: deliver (direct messages, step 2).
function publishTeamEntry(ctx, me) {
    const opt = function (fn) { try { return fn(); } catch (e) { return null; } };
    const fighter = me.role !== "merchant";
    ctx.teamEntry = { // kept for lib/live.js (the web app's state file under caracAL, v1.240.67)
        name: character.name, ctype: character.ctype, version: BOT_CONFIG.version,
        role: !fighter ? "merchant" : !(ctx.party && ctx.party.enabled) ? "solo" : ctx.party.isLeader ? "leader" : "member",
        game: function () { return character; },
        bot: {
            status: function () { return BOT_UTIL.currentStatus(); },
            farm: function () { return opt(function () { return ctx.targeting.farmNow(); }); },
            goal: function () { return opt(function () { return ctx.party.teamGoal(); }); },
            event: function () { return opt(function () { const e = ctx.events.current(); return e ? { name: e.name, monster: e.monster, join: !!e.join } : null; }); },
            manual: function () { return opt(function () { return ctx.cave.active(); }); },
            stats: function () { return opt(function () { return BOT_UTIL.combatStats(); }); },
            // Leader: its live report for the members (team view step 1; null on members and the merchant).
            lead: function () { return opt(function () { return ctx.party.leadData(); }); },
            // Leader: its chest opener choice (team view step 5; members follow it live).
            opener: function () { return opt(function () { return botRunner && botRunner.opener ? botRunner.opener() : null; }); },
        },
        // Messages from a teammate in our client, handed over directly (team view step 2, lib/comms.js).
        actions: { deliver: function (msg, from) { botComms.receive(msg, from); } },
    };
    ctx.teamView.publish(ctx.teamEntry);
    setTimeout(function () {
        const seen = ctx.teamView.members().map(function (e) { return e.name; });
        BOT_UTIL.log("party", "team view: " + seen.length + " in this client (" + seen.join(", ") + ")", "white");
    }, 15000);
}

// "/team": what the team view shows from this character - every entry, its age and what it reports.
function teamReport(teamView) {
    const list = teamView.members();
    const c = botComms && botComms.counts ? botComms.counts() : null;
    game_log("[team] " + list.length + " in this client" + (c ? " - messages sent: " + c.direct + " direct, " + c.server + " through the server" : ""), "white");
    list.forEach(function (e) {
        try {
            const c = e.game(), b = e.bot || {};
            const farm = b.farm && b.farm(), goal = b.goal && b.goal(), ev = b.event && b.event();
            game_log("[team] " + e.name + " (" + e.role + ", " + Math.round((Date.now() - e.beat) / 1000) + " s" + (e.server ? ", " + e.server : "") + ") " + c.map + " " +
                Math.round(c.real_x) + "," + Math.round(c.real_y) + " HP " + Math.round(c.hp) + "/" + c.max_hp +
                (farm && farm.monster ? " farm " + farm.monster : "") + (goal ? " goal " + goal.kind + ":" + (goal.name || "") : "") +
                (ev ? " event " + ev.name : "") + (b.status ? " | " + b.status() : ""), "white");
            if (e.name === character.name && e.role === "member" && BOT_CMD_CTX && BOT_CMD_CTX.party) game_log("[team] our leader info: " + (BOT_CMD_CTX.party.leadVia() || "none"), "white");
        } catch (x) { game_log("[team] " + e.name + ": " + x.message, "orange"); }
    });
}

// Chat commands for the player (player request 2026-11-21), typed in the leader's chat:
//   /phoenix, /jr, /greenjr, /mvampire, /fvampire, /skeletor (also /phönix, /vampir, /dracul, /gjr, /msdracul) - search that boss now (lifts a pause)
//   /search <boss>               - the same for another watched boss (mvampire, jr, greenjr)
// The game hands every command it doesn't know to handle_command(command, args) of the running
// CODE ("Command not found. You can add a handle_command function..."); -1 = not ours.
// 1.182.3-1.182.5 wrapped the game's say() instead - a wrapper from an earlier code load stopped
// working after a reload, so that wrapper is taken out again here.
// The others (handle_command below): /ponty, /manual, /team, /pickup, /agitate, /kills, /dps, /budget, /safety.
function installChatCommands(ctx) {
    try {
        const page = parent;
        if (page.__botSayOriginal) page.say = page.__botSayOriginal;
        delete page.__botChatCmd;
    } catch (e) { /* nothing to undo */ }
    // The commands themselves live in handle_command (below); it reads the bot's context from here.
    // 2026-11-21 (evening): this used to replace window.handle_command with a boss-only version, which
    // dropped /pickup, /agitate, /dps and /safety ("command not found").
    BOT_CMD_CTX = ctx;
}
var BOT_CMD_CTX = null;
// Every role's module context for a look from the console (eval: BOT_DEBUG_CTX.workshop.ladderState()) - read only, the
// chat commands keep BOT_CMD_CTX (fighters).
var BOT_DEBUG_CTX = null;
// Every boss by its own name (/phoenix, /jr, /greenjr, /mvampire, /fvampire) plus a few short or German
// names (player request 2026-11-21); /search <boss> as before. true when handled.
const BOSS_ALIASES = { "phönix": "phoenix", phonix: "phoenix", vampire: "mvampire", vampir: "mvampire", dracul: "mvampire", gjr: "greenjr",
    msdracul: "fvampire", missdracul: "fvampire" }; // Ms. Dracul (2026-11-22)
function bossCommand(c, args) {
    const a = (Array.isArray(args) ? args.join(" ") : String(args || "")).trim().toLowerCase();
    const name = c === "search" ? (BOSS_ALIASES[a] || a || "phoenix") : (BOSS_ALIASES[c] || c);
    if (!G.monsters[name]) return false;
    const ev = BOT_CMD_CTX && BOT_CMD_CTX.events;
    const r = ev && ev.searchNow ? ev.searchNow(name) : "not ready";
    try { parent.add_chat("", "[bot] " + r, "#9be36d"); } catch (e) { /* chat only */ }
    return true;
}

// The game logs every gold pickup ("123 gold") and every kill ("X killed a Bee").
// It has no switch for that, so in the client a filter in front of its log function
// drops those lines (config.ui.hideGoldLogs / hideKillLogs). Installed once per
// window; everything else passes.
function hideGoldLogs() {
    try {
        const ui = BOT_CONFIG.ui || {};
        if (!ui.hideGoldLogs && !ui.hideKillLogs) return;
        if (typeof parent === "undefined" || !parent || typeof parent.add_log !== "function" || parent.botLogFilter) return;
        const original = parent.add_log;
        parent.add_log = function (message, color) {
            if (typeof message === "string") {
                const text = message.replace(/<[^>]*>/g, "").trim();
                if (ui.hideGoldLogs && /^[\d,.]+ gold$/i.test(text)) return;
                if (ui.hideKillLogs && /^\S+ killed an? .+$/i.test(text)) return;
            }
            return original.apply(this, arguments);
        };
        parent.botLogFilter = true;
    } catch (e) {
        // not in a browser client (headless): nothing to filter
    }
}

var BOT_DPS_REPORT = null;  // damage meter report (set by bot_fighter)
var BOT_KILLS_REPORT = null; // kills by target at death (set by bot_fighter, 2026-11-22)
var BOT_POT_ADJUST = null; // the merchant's gear / ladder pot (set by the merchant role, v1.240.91)
var BOT_FOLLOWS_LEADER = null; // party member following its leader (set in startBot)

function startBot() {
    if (typeof code_settings !== "undefined") {
        code_settings.log_cm = false;               // no "received CM" lines
        code_settings.log_smart_move = false;       // no "Searching for a path... / Path found!"
        code_settings.show_smart_move_text = false; // no floating pathfinding text
    }
    // Town teleport in route planning (player decision 2026-11-18): smart_move may channel
    // "Town" to the map's center when that is shorter than walking. Off by default in the game.
    // Only from far away (2026-11-18): the route search counts Town as a single step, so a
    // character two steps from the center took it again and again while following a moving
    // leader (3 s channel each time). Town is offered only beyond movement.townMinDistance px
    // from the map's center.
    if (typeof smart !== "undefined") {
        const mv = BOT_CONFIG.movement || {};
        const followsLeader = function () { return typeof BOT_FOLLOWS_LEADER === "function" && BOT_FOLLOWS_LEADER(); };
        let townWanted = !!mv.useTown;
        try {
            Object.defineProperty(smart, "use_town", {
                configurable: true,
                get: function () {
                    if (!townWanted) return false;
                    // A party moving as a group walks - leader and members (player reports 2026-11-18).
                    if (followsLeader()) return false;
                    // Not while monsters attack us: every hit cancels the channel, and the server
                    // refuses it with more than 5 on us ("can't escape") - a warrior following the
                    // leader home stood in place until the last tortoise let go (2026-11-18).
                    if (BOT_UTIL.attackersOnMe().length) return false;
                    const m = G.maps[character.map];
                    const s = m && m.spawns && m.spawns[0];
                    return !!s && Math.hypot(character.x - s[0], character.y - s[1]) > (mv.townMinDistance || 600);
                },
                set: function (v) { townWanted = !!v; },
            });
        } catch (e) {
            smart.use_town = townWanted;
        }
    }
    hideGoldLogs();

    const me = BOT_CONFIG.characters[character.name];
    if (!me) {
        BOT_UTIL.status("not configured", "red");
        BOT_UTIL.log("bot", character.name + " is not in bot_config - not starting", "red");
        return;
    }

    botComms = createBotComms(BOT_CONFIG, BOT_UTIL);
    // ctx: every module of this bot, by name - only main.js sees all of it. A module gets moduleView(ctx, names): just the
    // modules it uses (stage 7a; scripts/check-views.cjs keeps the lists complete), read and written through to ctx, so
    // one created later is there when used and the fighter's ctx.strike reaches the warrior.
    const ctx = { config: BOT_CONFIG, util: BOT_UTIL, comms: botComms, me: me };
    BOT_DEBUG_CTX = ctx;
    // Live settings from the web app (v1.240.69, docs/headless/WEBAPP.md phase D) - applied BEFORE the modules start and
    // every 2 s (v1.240.100, player report 2026-12-03: started after the fighter, the leader's first tick still saw
    // config.js's "hunts on" and set off to Daisy although the web app had switched the hunts off). Under caracAL only.
    let liveSettings = null;
    if (BOT_UTIL.underCaracal()) {
        try {
            liveSettings = BOT_UTIL.createLiveSettings(BOT_CONFIG, BOT_UTIL, { repick: function () { if (ctx.targeting && ctx.targeting.repick) ctx.targeting.repick(); } });
            liveSettings.start();
        } catch (e) { BOT_UTIL.log("live", "live settings not started: " + BOT_UTIL.errReason(e), "orange"); }
    }
    // The bus (stage 4a): state a lower module reads without calling the higher one (lib/bus.js lists the names).
    ctx.bus = require_code("bot_bus")();

    if (me.role === "merchant") {
        ctx.workshop = require_code("bot_workshop")(moduleView(ctx, ["comms", "config", "util"]));
        ctx.scout = require_code("bot_scout")({ config: ctx.config, util: ctx.util, comms: ctx.comms }); // boss search + safe walking
        botRunner = require_code("bot_merchant")(moduleView(ctx, ["comms", "config", "scout", "teamView", "util", "workshop"]));
    } else {
        ctx.party = require_code("bot_party")({ config: ctx.config, util: ctx.util, comms: ctx.comms, bus: ctx.bus });
        // The whole group walks (2026-11-18): members following the leader re-planned on every
        // move and teleported back and forth; a leader alone on Town then waited in the map's
        // center for the walking members. Town stays for the merchant, solo play and members
        // farming on their own.
        BOT_FOLLOWS_LEADER = function () {
            if (!ctx.party.enabled || ctx.party.detached()) return false;
            const fighters = (BOT_CONFIG.team && BOT_CONFIG.team.fighters) || [];
            return ctx.party.memberNames().some(function (n) { return n !== character.name && fighters.includes(n); });
        };
        botParty = ctx.party;
        // Explicit deps (module plan, stage 3c); getters for what is created later (targeting, drops).
        ctx.teamStats = require_code("bot_team_stats")({ config: ctx.config, util: ctx.util, comms: ctx.comms, get party() { return ctx.party; } });
        ctx.cave = require_code("bot_cave")({ config: ctx.config, util: ctx.util, comms: ctx.comms, bus: ctx.bus, get party() { return ctx.party; } }); // Cave of Many Dreams, manual mode
        ctx.hunts = require_code("bot_hunts")({ config: ctx.config, util: ctx.util, comms: ctx.comms, get party() { return ctx.party; },
            get targeting() { return ctx.targeting; }, get drops() { return ctx.drops; } });
        ctx.events = require_code("bot_events")(moduleView(ctx, ["bus", "cave", "comms", "config", "party", "teamStats", "util"]));
        botEvents = ctx.events;
        installChatCommands(ctx);
        ctx.drops = require_code("bot_drops")({ config: ctx.config, util: ctx.util, comms: ctx.comms, bus: ctx.bus, party: ctx.party,
            get targeting() { return ctx.targeting; }, get events() { return ctx.events; } });
        const classSlot = BOT_CLASS_SLOTS[character.ctype];
        // bus (v1.240.74): the mage's team port reads the fighter's rage hold through it - missing since the views of
        // 2026-11-24, so the rage-edge magiport (v1.240.36) never fired (test: scripts/test-module-views.cjs).
        const cls = classSlot ? require_code(classSlot)(moduleView(ctx, ["bus", "cave", "comms", "config", "events", "gear", "party", "strike", "targeting", "util"])) : noClassModule();
        ctx.targeting = require_code("bot_targeting")(moduleView(ctx, ["bus", "cave", "comms", "config", "drops", "events", "hunts", "party", "teamStats", "util"]));
        botTargeting = ctx.targeting;
        ctx.gear = require_code("bot_gear")(moduleView(ctx, ["comms", "config", "supply", "util"]));
        ctx.supply = require_code("bot_supply")({ config: ctx.config, util: ctx.util, comms: ctx.comms, get gear() { return ctx.gear; }, get cave() { return ctx.cave; } });
        botSupply = ctx.supply;
        botRunner = require_code("bot_fighter")(moduleView(ctx, ["bus", "cave", "comms", "config", "events", "gear", "hunts", "party", "strike", "supply", "targeting", "teamStats", "teamView", "util"]), cls);
    }

    // The team view (docs/architecture/team-view.md): our entry for the others in this client (created after the modules;
    // readers reach it through their view or create their own reader).
    ctx.teamView = require_code("bot_team_view")();
    publishTeamEntry(ctx, me);
    // The heartbeat carries our role (v1.238.3): the merchant's team XP value counts the leader's party only.
    BOT_UTIL.setBeatRole(me.role === "merchant" ? "merchant" : !(ctx.party && ctx.party.enabled) ? "solo" : ctx.party.isLeader ? "leader" : "member");

    BOT_UTIL.log("bot", "v" + BOT_CONFIG.version + " " + character.name + " as " + me.role + " (mode: " + BOT_CONFIG.mode + ")", "green");
    botRunner.start();

    // Our server into the storage before the team starts (2026-11-21): the merchant takes the
    // leader's last heartbeat as its home (util.teamServer) - started together with the leader
    // after a move to another server, it would have read the old server and hopped back.
    BOT_UTIL.heartbeat();
    // Under caracAL (headless, v1.240.60) caracAL starts every character from its own config and there are no bot windows:
    // no start_character, and lib/caracal.js does the hops, the watchdog and the leader rescue through parent.caracAL,
    // plus chat commands from files (v1.240.62). The Steam / browser client is unchanged.
    if (BOT_UTIL.underCaracal()) {
        BOT_UTIL.log("bot", "running under caracAL (headless): caracAL starts the team", "white");
        // (the live settings started above, before the modules)
        BOT_UTIL.createCaracal(BOT_CONFIG, BOT_UTIL, liveSettings).start(handle_command);
        // The web app's state file (v1.240.67, docs/headless/WEBAPP.md phase B): live/<name>.json every 5 s.
        try { BOT_UTIL.createLive(BOT_CONFIG, BOT_UTIL, { entry: function () { return ctx.teamEntry; } }).start(); }
        catch (e) { BOT_UTIL.log("live", "not started: " + BOT_UTIL.errReason(e), "orange"); }
        // The team's view of every monster (v1.240.71, phase E): the leader only, live/team-model.json every 60 s.
        if (ctx.party && ctx.party.enabled && ctx.party.isLeader) {
            try { BOT_UTIL.createLiveModel(BOT_CONFIG, BOT_UTIL, { targeting: function () { return ctx.targeting; }, teamStats: function () { return ctx.teamStats; } }).start(); }
            catch (e) { BOT_UTIL.log("live", "team model not started: " + BOT_UTIL.errReason(e), "orange"); }
        }
        return;
    }
    if (character.name === BOT_CONFIG.leader) startTeam();
    // A solo fighter (mode solo: outside the team, or a team member the player started) brings the merchant along
    // (2026-11-18: the rogue alone had no merchant after its window was closed); already running is fine.
    else if (BOT_CONFIG.mode === "solo" && BOT_CONFIG.merchant) {
        start_character(BOT_CONFIG.merchant, "bot_main")
            .then(function () { BOT_UTIL.log("bot", "started " + BOT_CONFIG.merchant, "green"); })
            .catch(function () { /* already running or not possible */ });
    }
    startHopWatcher();
    startWatchdog();
    startLeaderRescue();
}

// Leader rescue (2026-11-25, docs/architecture/team-config.md): a member the leader started runs in the leader's page;
// when the leader's heartbeat is silent for party.leaderRescue.silentMs while its page is there and its code was not
// stopped on purpose (code_run false = the player pressed DISENGAGE), the member restarts the leader's code - the game's
// /runcode (api_call load_code, run 1; tested live). One member per gapMs (a claim in the shared storage). A closed
// leader window closes the member too, so there is nothing else to do.
let leaderRescueOn = false;
function startLeaderRescue() {
    const lr = (BOT_CONFIG.party && BOT_CONFIG.party.leaderRescue) || {};
    if (leaderRescueOn || lr.enabled === false || BOT_CONFIG.mode !== "member") return;
    leaderRescueOn = true;
    const L = BOT_CONFIG.leader;
    setInterval(function () {
        try {
            const T = top;
            if (!T || !T.character || T.character.name !== L || typeof T.api_call !== "function") return; // not in the leader's page
            if (T.code_run === false) return; // stopped on purpose
            const b = get("bot_beat:" + L);
            const silent = b && b.at ? Date.now() - b.at : Infinity;
            if (silent < (lr.silentMs || 3 * 60 * 1000)) return;
            const claim = get("bot_leader_rescue") || {};
            if (claim.at && Date.now() - claim.at < (lr.gapMs || 5 * 60 * 1000)) return;
            set("bot_leader_rescue", { at: Date.now(), by: character.name });
            BOT_UTIL.log("party", L + "'s code is silent (" + (isFinite(silent) ? Math.round(silent / 60000) + " min" : "no heartbeat") + ") - restarting it", "orange");
            T.api_call("load_code", { name: String(lr.slot || 20), run: "1" });
        } catch (e) {
            BOT_UTIL.log("party", "leader rescue: " + BOT_UTIL.errReason(e), "red");
        }
    }, lr.checkMs || 30 * 1000);
}

// Server hop for the merchant (player decision 2026-11-20, tested EU III -> EU IV -> EU III):
// the client that hosts the merchant's bot window (start_character puts it into #iframelist)
// does the hop the merchant asks for in the shared storage: stop its runner, then re-create the
// same window with another server in the address (js/functions.js start_character_runner).
// change_server is never used - from a bot window it loaded a full game (extra Steam window).
// Watchdog: a merchant away on a Ponty round that stays silent for 6 min is brought home.
// Stop a bot window this client hosts and open it again on server `to` ("EU III"): the game's own
// start_character_runner markup (js/functions.js) with that server in the address. Used by the
// merchant's server hop and the member watchdog. False when `to` is not "REGION ID".
// One reopen per window at a time (review 2026-11-20): the watchdog and the hop watcher's
// "bring home" could both reopen the merchant within the 6 s gap.
const reopening = {};
async function reopenRunner(name, to) {
    const parts = String(to || "").split(" ");
    if (parts.length !== 2 || reopening[name]) return false;
    reopening[name] = true;
    try { return await reopenRunnerNow(name, parts); } finally { delete reopening[name]; }
}
async function reopenRunnerNow(name, parts) {
    const rid = "ichar" + name.toLowerCase();
    try { parent.stop_character_runner(name); } catch (e) { /* not running */ }
    await sleep(6000); // the old session has to end before the new one logs in
    parent.$("#" + rid).parent(".clickable").remove();
    parent.$("#" + rid).remove();
    const url = "/character/" + name + "/in/" + parts[0] + "/" + parts[1] + "/?no_html=true&is_bot=1&code=bot_main";
    parent.$("#iframelist").append('<div class="clickable" onclick="show_character_snippet(\'' + name + '\')"><iframe src="' + url + '" id="' + rid +
        '" style="border: 5px solid gray; background-color: black; margin-top: -5px; height: 60px; width: 128px; overflow: hidden; pointer-events: none" data-name="' + name + '"></iframe></div>');
    parent.$("#iframelist").css("display", "inline-block");
    return true;
}

// Member watchdog (player decision 2026-11-20, earthiverse idea #8): every bot writes a heartbeat
// (util.heartbeat, "bot_beat:<name>") after each loop step. The client that hosts a bot window
// restarts it when the beat is silentMs old or the window is gone: the leader for the fighters it
// starts (startWithLeader), any client for a window it hosts (the merchant). Never a window another
// client hosts - two hosts would both answer the merchant's hop requests. Brakes: gapMs between
// restarts of one character, at most maxPerHour, then it gives up (red log). The leader's own
// window is not covered (the player's game window).
let watchdogOn = false;
function startWatchdog() {
    const wd = BOT_CONFIG.watchdog || {};
    if (watchdogOn || !wd.enabled) return;
    watchdogOn = true;
    const startedAt = Date.now();
    const restarts = {}; // name -> [times]
    const gaveUp = {};   // name -> true once maxPerHour was hit (logged once)
    let busy = false;
    const phase = BOT_CONFIG.phases[BOT_CONFIG.phase] || {};
    const fighters = (BOT_CONFIG.team && BOT_CONFIG.team.fighters) || [];
    const mine = character.name === BOT_CONFIG.leader
        ? (phase.startWithLeader || []).filter(function (n) { return n !== character.name && fighters.includes(n); }) : [];
    const hosted = {}; // windows seen in this client
    setInterval(async function () {
        if (busy) return;
        busy = true;
        try {
            const now = Date.now();
            Object.keys(BOT_CONFIG.characters).forEach(function (n) {
                if (n !== character.name && parent.document.getElementById("ichar" + n.toLowerCase())) hosted[n] = true;
            });
            const watch = mine.concat(Object.keys(hosted).filter(function (n) { return !mine.includes(n); }));
            for (const n of watch) {
                const beat = get("bot_beat:" + n) || {};
                if (reopening[n]) continue; // a hop or restart of it is under way
                const hasWindow = !!parent.document.getElementById("ichar" + n.toLowerCase());
                const list = (restarts[n] || []).filter(function (t) { return now - t < 60 * 60 * 1000; });
                restarts[n] = list;
                const last = list.length ? list[list.length - 1] : 0;
                const since = Math.max(beat.at || 0, last, startedAt);
                // A hop of the merchant in progress (request open or done < 2 min ago) is no silence.
                const hop = get("bot_hop_request:" + n);
                if (hop && (!hop.done || now - hop.done < 2 * 60 * 1000)) continue;
                const silent = now - since > (wd.silentMs || 120000);
                if (!silent && hasWindow) continue;
                if (!hasWindow && now - startedAt < (wd.silentMs || 120000)) continue; // still starting up
                if (now - last < (wd.gapMs || 600000)) continue;
                if (list.length >= (wd.maxPerHour || 3)) {
                    if (!gaveUp[n]) BOT_UTIL.log("bot", "watchdog: " + n + " restarted " + list.length + " times this hour - giving up, please check it", "red");
                    gaveUp[n] = true;
                    continue;
                }
                // Fighters join this (the leader's) server; the merchant goes back where it was (a hop).
                const here = parent.server_region + " " + parent.server_identifier;
                const to = mine.includes(n) ? here : (beat.server || here);
                BOT_UTIL.log("bot", "watchdog: " + n + (hasWindow ? " silent for " + Math.round((now - since) / 60000) + " min" : " window gone") + " - restarting on " + to, "orange");
                list.push(now);
                gaveUp[n] = false;
                await reopenRunner(n, to);
            }
        } catch (e) {
            BOT_UTIL.log("bot", "watchdog: " + BOT_UTIL.errReason(e), "red");
        } finally {
            busy = false;
        }
    }, wd.checkEveryMs || 15000);
}

let hopWatcherOn = false;
function startHopWatcher() {
    const merch = BOT_CONFIG.merchant;
    if (hopWatcherOn || !merch || character.name === merch) return;
    hopWatcherOn = true;
    const rid = "ichar" + merch.toLowerCase();
    const HOP_KEY = "bot_hop_request:" + merch, ROUND_KEY = "bot_ponty_round:" + merch, TRIP_KEY = "bot_trade_trip:" + merch;
    let home =BOT_UTIL.teamServer(BOT_CONFIG); // where the leader runs, read again each check (2026-11-21)
    let hosting = false, handled = null, hopping = false;
    async function hopTo(to) {
        if (!(await reopenRunner(merch, to))) return false;
        BOT_UTIL.log("bot", merch + " hopped to " + to, "yellow");
        return true;
    }
    setInterval(async function () {
        if (hopping) return;
        try {
            home = BOT_UTIL.teamServer(BOT_CONFIG);
            if (parent.document.getElementById(rid)) hosting = true;
            if (!hosting) return;
            const req = get(HOP_KEY);
            const st = get(ROUND_KEY);
            const trip = get(TRIP_KEY);
            // A sell trip on the home server is no away trip (review 2026-11-20: a long walk there
            // got it restarted and cleared).
            const tripAway = trip && trip.phase !== "fetch" && trip.beat && !(trip.deal && trip.deal.server === home);
            const away = (st && st.phase !== "prep" && st.beat) ? st : (tripAway ? trip : null);
            if (away && Date.now() - away.beat > 6 * 60 * 1000 && !(req && !req.done)) {
                hopping = true;
                BOT_UTIL.log("bot", merch + " silent for 6 min on its " + (away === st ? "Ponty round" : "sell trip") + " - bringing it home", "orange");
                set(ROUND_KEY, null);
                set(TRIP_KEY, null);
                await hopTo(home);
                return;
            }
            if (!req || req.done || req.id === handled) return;
            if (req.retryAt && Date.now() < req.retryAt) return; // a failed hop waits 30 s before the next try
            handled = req.id;
            hopping = true;
            // Not done when no hop happened (2026-11-22 review): the watchdog was reopening the merchant, or the
            // target was malformed - it was marked done anyway and never retried. Up to 5 tries, then given up.
            if (!(await hopTo(req.to))) {
                req.tries = (req.tries || 0) + 1;
                if (req.tries < 5) { handled = null; req.retryAt = Date.now() + 30 * 1000; set(HOP_KEY, req); return; }
                BOT_UTIL.log("bot", "hop of " + merch + " to " + req.to + " failed 5 times - given up", "orange");
                req.failed = true;
            }
            req.done = Date.now();
            set(HOP_KEY, req);
        } catch (e) {
            BOT_UTIL.log("bot", "hop watcher: " + BOT_UTIL.errReason(e), "red");
        } finally {
            hopping = false;
        }
    }, 2000);
}

// Called by the game when a party invite arrives – bot_party only accepts the leader
function on_party_invite(name) {
    if (botParty) botParty.onInvite(name);
}

// Called by the game when a mage wants to magiport us (PvE: consent) - bot_events accepts only our own mage during a
// boss fight (v1.228.1).
function on_magiport(name) {
    if (botEvents && botEvents.acceptMagiport) botEvents.acceptMagiport(name);
    else if (botRunner && botRunner.acceptMagiport) botRunner.acceptMagiport(name); // the merchant: pickup port (v1.238.16)
}

// Chat commands typed in this character's client, e.g. "/pickup".
// Returning -1 lets the game handle unknown commands as usual.
function handle_command(command, args) {
    command = String(command || "").toLowerCase();
    // /ponty (player request 2026-11-21): the merchant starts a Ponty round on its next check, from
    // any of our windows (shared storage; the merchant's round reads and clears the flag).
    if (command === "ponty" || command === "ponti") {
        try { set("bot_ponty_force", Date.now()); } catch (e) { /* storage unavailable */ }
        try { parent.add_chat("", "[bot] Ponty round requested - the merchant starts it on its next check", "#9be36d"); } catch (e) { /* chat only */ }
        return true;
    }
    // "/manual [on|off]" (v1.231.1, player decision 2026-11-24): the player walks this character (the leader) without
    // stopping its code - it fights only what the player starts or what attacks the party, travels and pulls nothing
    // on its own; the members follow it across maps and use the same rules. Kept across code loads until /manual again.
    if (command === "manual" && BOT_CMD_CTX && BOT_CMD_CTX.cave) {
        const v = String((Array.isArray(args) ? args[0] : args) || "").toLowerCase();
        BOT_CMD_CTX.cave.setManual(v === "on" ? true : v === "off" ? false : !BOT_CMD_CTX.cave.ownManual());
        return true;
    }
    if (command === "team" && BOT_CMD_CTX && BOT_CMD_CTX.teamView) {
        teamReport(BOT_CMD_CTX.teamView);
        return true;
    }
    if (command === "pickup" && botSupply) {
        botSupply.requestNow();
        return true;
    }
    // "/agitate off|swords|splash|chain|splashstream|config": the warrior's Agitate mode, kept across restarts
    // ("config" = back to config.classes.warrior.agitate).
    if (command === "agitate") {
        const v = (Array.isArray(args) ? args[0] : args) || "";
        if (["off", "swords", "splash", "chain", "splashstream", "config"].includes(v)) {
            set("agitate_mode:" + character.name, v === "config" ? null : v);
            game_log("[warrior] agitate mode set to " + v, "yellow");
        } else {
            game_log("usage: /agitate off|swords|splash|chain|splashstream|config", "orange");
        }
        return true;
    }
    // "/kills" and "/dps": the kill log and the damage meter now (bot_fighter, the leader counts the whole party).
    if (command === "kills") {
        if (typeof BOT_KILLS_REPORT === "function") BOT_KILLS_REPORT(); else game_log("no kill log here", "orange");
        return true;
    }
    if (command === "dps") {
        if (typeof BOT_DPS_REPORT === "function") BOT_DPS_REPORT(); else game_log("no damage meter here", "orange");
        return true;
    }
    // "/budget gear|ladder <gold|reset>": the merchant's pots (the web app's + / - / Reset, player request 2026-12-03).
    if (command === "budget") {
        const a = Array.isArray(args) ? args : String(args || "").trim().split(/\s+/);
        if (typeof BOT_POT_ADJUST !== "function") { game_log("no pots here - the merchant has them", "orange"); return true; }
        const r = BOT_POT_ADJUST(a[0], a[1]);
        if (r.error) game_log("budget: " + r.error, "orange");
        return true;
    }
    // "/safety [map]": per-member guide verdicts and the team model for every monster there.
    if (command === "safety" && botTargeting) {
        botTargeting.safetyReport(Array.isArray(args) ? args.join(" ") : (args || ""));
        return true;
    }
    if (bossCommand(command, args)) return true;
    return -1;
}

// Called by the game when CODE is stopped
function on_destroy() {
    if (botRunner) botRunner.stop();
    if (botComms) botComms.stop();
    set_message("bot stopped", "gray");
}

startBot();
