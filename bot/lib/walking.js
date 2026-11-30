// =====================================================================
// lib/walking.js - Walking: stand-aware walk, the bank, Town channel, waypoints, Daisy's position.
// Split out of lib/util.js (module plan, pilot step 2); util.js re-exports it unchanged.
// =====================================================================

const { xy } = require("./geometry.js");

// Opening goes through openStand: a stand that was just asked to open does not show in
// character.stand until the server answers - a walk right after it (the fishing trip
// after keepStand) used to leave with the stand opening on the way (2026-11-17).
let standOpenAt = 0;
function openStand(num) {
    standOpenAt = Date.now();
    const p = typeof open_stand === "function" ? open_stand(num) : parent.open_merchant(num);
    if (p && p.catch) p.catch(function () { /* the next round tries again */ });
    return p;
}
// Walk somewhere with smart_move; a merchant stand is closed first and we wait until the
// server confirms it - with the stand open we crawl at speed 10 (the merchant walked to
// the bank with his stand on, 2026-11-17).
async function walk(dest) {
    while (!character.stand && Date.now() - standOpenAt < 3000) await sleep(100);
    for (let attempt = 0; attempt < 3 && character.stand; attempt++) {
        try {
            const p = typeof close_stand === "function" ? close_stand() : parent.close_merchant();
            if (p && p.catch) p.catch(function () { /* checked below */ });
        } catch (e) { /* checked below */ }
        for (let i = 0; i < 40 && character.stand; i++) await sleep(50);
    }
    return guardedMove(dest);
}
// Walk watchdog (v1.238.18, 2026-11-26): smart_move that makes no progress (less than STUCK_PX in STUCK_MS on the same
// map) is stopped and rejects with reason "stuck" - the merchant repeated "Lost the path" in front of a key door it
// could not open, forever. The callers treat it like any failed walk.
// A running path search is no standstill (v1.240.64, player decision 2026-11-30): smart_move's search may take longer
// than STUCK_MS on a long route - under caracAL ~6000 steps/s, so the merchant's walks from its stand to far spots were cut
// off while still searching. It gets up to SEARCH_MS; once it found the path (or gave up), the 20 s rule applies again.
const STUCK_MS = 20000, STUCK_PX = 40, SEARCH_MS = 60000;
function pathSearching() {
    try { return typeof smart !== "undefined" && !!smart && !!smart.moving && !!smart.searching && !smart.found; } catch (e) { return false; }
}
function guardedMove(dest) {
    const walking = smart_move(dest);
    let timer = null;
    let last = { map: character.map, x: character.x, y: character.y, at: Date.now() };
    let searchFrom = 0; // since when the path search runs without a move
    const guard = new Promise(function (resolve, reject) {
        timer = setInterval(function () {
            if (character.map !== last.map || Math.hypot(character.x - last.x, character.y - last.y) > STUCK_PX) {
                last = { map: character.map, x: character.x, y: character.y, at: Date.now() };
                searchFrom = 0;
                return;
            }
            const searching = pathSearching();
            if (searching) {
                if (!searchFrom) searchFrom = Date.now();
                if (Date.now() - searchFrom < SEARCH_MS) { last.at = Date.now(); return; } // searching counts as progress
            } else searchFrom = 0;
            if (!searching && Date.now() - last.at < STUCK_MS) return;
            clearInterval(timer);
            try { stop("smart"); } catch (e) { /* not walking */ }
            const why = searching ? "path search without a result for " + Math.round(SEARCH_MS / 1000) + " s" : "no progress for " + Math.round(STUCK_MS / 1000) + " s";
            try { game_log("[walk] " + why + " at " + character.map + " " + Math.round(character.x) + "," + Math.round(character.y) + " - walk stopped", "orange"); } catch (e) { /* log only */ }
            reject({ reason: "stuck", place: "walk" });
        }, 1000);
    });
    return Promise.race([walking, guard]).then(
        function (r) { clearInterval(timer); return r; },
        function (e) { clearInterval(timer); throw e; });
}

// The Town teleport is channeling (3 s). The server drops every channel on an equip - and a
// potion is drunk through equip (server.js "equip": player.c = {}) - so a potion or a gear swap
// in that time cancels the teleport (player report 2026-11-18).
function townChannel() {
    return !!(character.c && character.c.town);
}

// Inside a bank map with its packs loaded. Outside, character.bank is {} (not undefined),
// and right after entering the server sends the packs a moment later. A bank read in
// either state saw no packs, took the bank for empty and full and stopped the exchanges
// ("bank full!", 2026-11-18, walks cut short by a pickup call).
function bankLoaded() {
    return /^bank/.test(character.map) &&
        Object.keys(character.bank || {}).some(function (p) { return /^items\d+$/.test(p); });
}
// Walk into the bank and wait up to 5 s for its packs. False when we did not get in
// (smart_move interrupted by another move): the caller tries again later.
async function walkToBank() {
    try { await walk("bank"); } catch (e) { /* checked below */ }
    for (let i = 0; i < 50 && !bankLoaded() && /^bank/.test(character.map); i++) await sleep(100);
    return bankLoaded();
}

function moveToEntity(e) {
    const p = xy(e);
    return xmove(p.x, p.y);
}

// Daisy (the monster hunter NPC on main): her position, or null (v1.235.1, shared by the travel magiport).
function daisyPos() {
    const npc = ((G.maps.main || {}).npcs || []).find(function (n) { return n.id === "monsterhunter"; });
    return npc ? { map: "main", x: npc.position[0], y: npc.position[1] } : null;
}

// Waypoint before a smart_move (config.travel.via, 2026-11-21): { spookytown: "halloween" } - a map
// reached through a dangerous one is walked to via a safe map (the Vampire Rats in level1 killed the
// ranger twice on its way to Spooky Town). Resolves at once when no waypoint applies.
function viaFirst(dest) {
    const cfg = typeof BOT_CONFIG !== "undefined" && BOT_CONFIG ? BOT_CONFIG : {};
    const via = (cfg.travel && cfg.travel.via) || {};
    const map = dest && typeof dest === "object" ? dest.map : null;
    const v = map && via[map];
    if (!v || character.map === map || character.map === v) return Promise.resolve();
    return smart_move({ map: v });
}

module.exports = {
    openStand: openStand,
    walk: walk,
    townChannel: townChannel,
    bankLoaded: bankLoaded,
    walkToBank: walkToBank,
    moveToEntity: moveToEntity,
    daisyPos: daisyPos,
    viaFirst: viaFirst,
};
