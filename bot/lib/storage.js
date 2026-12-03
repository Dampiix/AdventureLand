// =====================================================================
// lib/storage.js - Shared storage: the decision journal, the heartbeat, the team's server.
// Split out of lib/util.js (module plan, pilot step 2); util.js re-exports it unchanged.
// =====================================================================

const basics = require("./basics.js"); // underCaracal (v1.240.61)

// Decision journal (player request 2026-11-21): why and when the team changes its spot. The
// game log keeps ~200 lines without times; this keeps the last 400 decisions with a timestamp
// per character in the storage ("bot_journal:<name>": [[ms, text], ...]).
// "dps" (2026-11-21): the damage meter's 5-minute lines (team damage/s, kills) for the measurement hours.
const JOURNAL_TAGS = ["target", "drops", "hunt", "event", "party", "cavalry", "dps", "kills", "scout", "rage"]; // rage: v1.238.0
let journalBuf = null;
function journal(text) {
    try {
        const key = "bot_journal:" + character.name;
        if (!journalBuf) journalBuf = get(key) || [];
        journalBuf.push([Date.now(), text]);
        if (journalBuf.length > 400) journalBuf.splice(0, journalBuf.length - 400);
        set(key, journalBuf);
    } catch (e) { /* storage unavailable */ }
}

// Quiet journal (v1.240.30): routine lines kept out of the game log (lib/status.js QUIET), the last 300 with a timestamp
// ("bot_quiet:<name>"). Written at most every 5 s - the buffer itself is always current.
let quietBuf = null, quietSavedAt = 0;
function quietJournal(text) {
    try {
        const key = "bot_quiet:" + character.name;
        if (!quietBuf) quietBuf = get(key) || [];
        quietBuf.push([Date.now(), text]);
        if (quietBuf.length > 300) quietBuf.splice(0, quietBuf.length - 300);
        if (Date.now() - quietSavedAt >= 5000) { quietSavedAt = Date.now(); set(key, quietBuf); }
    } catch (e) { /* storage unavailable */ }
}

// Heartbeat for the member watchdog (main.js, player decision 2026-11-20): every 10 s after a
// loop step went through, "bot_beat:<name>" = { at, server } in the storage all our windows
// share. A loop that stops or throws every step stops the beat.
let lastBeatAt = 0;
// role: "leader" | "member" | "solo" | "merchant" (v1.238.3, main.js setBeatRole) - the merchant's team XP value counts only
// the leader's party as it plays now.
let beatRole = null;
function setBeatRole(role) { beatRole = role; lastBeatAt = 0; }
// Our characters' heartbeats in the shared storage (v1.240.104, repo review: nine places read the key themselves).
// beatKey(name): the key; beatOf(name): { at, server, hp, rip, role, ... } or null.
function beatKey(name) { return "bot_beat:" + name; }
function beatOf(name) { try { return get(beatKey(name)) || null; } catch (e) { return null; } }

function heartbeat() {
    const now = Date.now();
    if (now - lastBeatAt < 10000) return;
    lastBeatAt = now;
    try {
        const server = typeof parent !== "undefined" && parent.server_region ? parent.server_region + " " + parent.server_identifier : null;
        // hp: for the priest's Party Heal on members out of its sight (2026-11-21).
        set(beatKey(character.name), { at: now, server: server, hp: character.max_hp ? Math.round(character.hp / character.max_hp * 100) / 100 : 1, rip: !!character.rip, role: beatRole });
    } catch (e) { /* storage unavailable */ }
}

// The team's home server, e.g. "EU IV" (player request 2026-11-21: not hard-coded - the team was
// moved to another server by hand and the merchant would have hopped straight back to EU III):
// where the leader runs, from its last heartbeat (any age - a leader restart must not send the
// merchant to the configured server), else merchantRole.pontyRound.home.
// Under caracAL without a leader heartbeat (v1.240.61, player decision 2026-11-30: e.g. the merchant alone headless, its
// storage apart from the Steam leader's): the server caracAL logged in to, from its config - not the configured one.
function teamServer(config) {
    try {
        const b = beatOf(config.leader);
        if (b && b.server) return b.server;
    } catch (e) { /* storage unavailable */ }
    if (basics.underCaracal() && parent.server_region && parent.server_identifier) return parent.server_region + " " + parent.server_identifier;
    const pr = (config.merchantRole && config.merchantRole.pontyRound) || {};
    return (pr.home || ["EU", "III"]).join(" ");
}

module.exports = {
    beatKey: beatKey,
    beatOf: beatOf,
    JOURNAL_TAGS: JOURNAL_TAGS,
    journal: journal,
    quietJournal: quietJournal,
    heartbeat: heartbeat,
    setBeatRole: setBeatRole,
    teamServer: teamServer,
};
