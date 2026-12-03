// =====================================================================
// lib/combat-log.js - the combat logs and the luck-gear time on the game page, with one owner (v1.240.104, repo review
// 2026-12-03: six modules read and wrote parent.__bot* directly; renaming one broke the others without an error).
// They stay on the page on purpose: a bot reload in the browser client keeps them (the socket listeners that fill them
// live on the page too, combat/fighter.js). Everything goes through here:
//   hits()            hits we took, last 10 s:            [{ t, dmg, who: "mtype L5" }]      (fighter: socket "hit")
//   dps()             damage on monsters, meter window:     [{ t, who, dmg, kill }]            (fighter: socket "hit")
//   kills()           monster deaths by last target, 1 h:   [{ t, target, mtype, luckm }]      (fighter: socket "death")
//   lastTargets()     monster id -> { target, mtype, t }    (combat/meters.js noteTargets, every tick)
//   luckUntil() / setLuckUntil(t)   the luck gear is on (and 5 s after) until t - gear/luck-swap.js writes,
//                                   farming/farm-choice.js keeps its target meanwhile (v1.240.82)
// =====================================================================

function page() { return typeof parent !== "undefined" && parent ? parent : null; }
function list(key) {
    const p = page();
    if (!p) return [];
    if (!Array.isArray(p[key])) p[key] = [];
    return p[key];
}

module.exports = {
    hits: function () { return list("__botHits"); },
    dps: function () { return list("__botDps"); },
    kills: function () { return list("__botKills"); },
    lastTargets: function () {
        const p = page();
        if (!p) return {};
        if (!p.__botLastTarget || typeof p.__botLastTarget !== "object") p.__botLastTarget = {};
        return p.__botLastTarget;
    },
    luckUntil: function () { const p = page(); return (p && p.__botLuckUntil) || 0; },
    setLuckUntil: function (t) { const p = page(); if (p) p.__botLuckUntil = t; },
};
