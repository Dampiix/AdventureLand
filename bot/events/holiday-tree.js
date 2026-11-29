// =====================================================================
// events/holiday-tree.js - the Holiday Season's New Year Tree (v1.240.43, player decision 2026-11-29).
// Holiday Spirit (+20 % XP, +20 % gold, +20 luck for 24 h) is renewed at the tree in town (G.maps[...].ref.newyear_tree,
// main 64,-88) once it has run out - a renewal after it expired also gives a Fun Token (server: with a free bag slot).
// The game's interact("newyear_tree") works within 300 px of the tree. One trip per character, only while nothing else
// decides where it goes (the caller's `blocked`).
// Interface: createHolidayTree(deps, options) -> { tick() -> "busy" | "ok" (fighters, every tick), step() -> Promise<bool>
//   (the merchant's work loop), due() }
//   deps: util (log, status, errReason), blocked() -> a reason not to go now, or "" (optional)
// =====================================================================

const DEFAULTS = {
    enabled: true,
    retryMs: 10 * 60 * 1000, // after a failed trip
    near: 60,                // walk to this many px in front of the tree (it stands in a planter)
};

module.exports = function createHolidayTree(deps, options) {
    const util = deps.util;
    const o = Object.assign({}, DEFAULTS, options || {});
    let busy = false, nextTry = 0, lastWhy = "";

    function treeSpot() {
        for (const m of Object.keys(G.maps || {})) {
            const r = G.maps[m].ref && G.maps[m].ref.newyear_tree;
            if (r && typeof r.x === "number") return { map: r.map || m, x: r.x, y: r.y };
        }
        return null;
    }
    function season() {
        try { return !!(parent.S && parent.S.holidayseason); } catch (e) { return false; }
    }
    function due() {
        if (!o.enabled || character.rip || Date.now() < nextTry) return false;
        if (!season() || (character.s && character.s.holidayspirit)) return false;
        return !!treeSpot();
    }
    async function visit() {
        busy = true;
        try {
            const t = treeSpot();
            util.status("to the New Year Tree", "yellow");
            util.log("event", "Holiday Spirit ran out - renewing it at the New Year Tree" + (character.esize ? "" : " (bag full: no Fun Token)"), "yellow");
            await smart_move({ map: t.map, x: t.x, y: t.y + o.near });
            const r = await interact("newyear_tree");
            util.log("event", "Holiday Spirit renewed" + (r && r.received_token ? " + 1 Fun Token" : ""), "green");
            return true;
        } catch (e) {
            nextTry = Date.now() + o.retryMs;
            util.log("event", "New Year Tree: " + util.errReason(e) + " - trying again in " + Math.round(o.retryMs / 60000) + " min", "orange");
            return false;
        } finally {
            busy = false;
        }
    }
    function blockedWhy() {
        try { return deps.blocked ? deps.blocked() || "" : ""; } catch (e) { return ""; }
    }
    // Fighters: every tick. "busy" while the trip runs (it was started here, async).
    function tick() {
        if (busy) return "busy";
        if (!due()) return "ok";
        const why = blockedWhy();
        if (why) {
            if (why !== lastWhy) { lastWhy = why; util.log("event", "Holiday Spirit ran out - the tree waits: " + why, "white"); }
            return "ok";
        }
        lastWhy = "";
        visit();
        return "busy";
    }
    // The merchant: one awaited step in its work loop; true when it went.
    async function step() {
        if (busy || !due() || blockedWhy()) return false;
        return visit();
    }
    return { tick: tick, step: step, due: due, treeSpot: treeSpot };
};
