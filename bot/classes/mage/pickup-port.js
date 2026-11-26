// =====================================================================
// classes/mage/pickup-port.js - the pickup port, mage side (v1.238.16, player decision 2026-11-26).
// When the merchant sets out to pick up from us it says so ("portme", roles/merchant/pickup-port.js) and we magiport
// it to us (900 MP) - a mage blinking from spot to spot was a moving target for its walk, solo and in the party.
//   not now: in a boss fight (after the kill - the MP is for the fight), below keepMp of our MP after the port,
//            on cooldown; never: under the manual rules (the cave) or when the merchant is already next to us.
// One cast per request; after waitMs we drop it (the merchant walks on anyway).
// Interface: createPickupPort(deps, options) -> { ask(from), tick() }
//   deps: game, log, errReason, manual() -> manual rules (cave), bossFight() -> fighting a boss now
//   options: see DEFAULTS
// Works for any class that has the skill.
// =====================================================================

const DEFAULTS = {
    enabled: true,
    keepMp: 0.3,      // MP share kept after the port
    waitMs: 60000,    // a request older than this is dropped
    nearPx: 200,      // the merchant already this close: no port
};

module.exports = function createPickupPort(deps, options) {
    const game = deps.game;
    const o = Object.assign({}, DEFAULTS, options || {});
    let req = null; // { from, at }

    function ask(from) {
        req = { from: from, at: Date.now() };
    }
    function tick() {
        if (!req) return;
        const G = game.data(), me = game.me();
        if (!o.enabled || !G.skills.magiport || Date.now() - req.at > o.waitMs || deps.manual()) { req = null; return; }
        const there = game.player(req.from);
        if (there && Math.hypot(there.x - me.x, there.y - me.y) < o.nearPx) { req = null; return; }
        if (me.rip || deps.bossFight()) return;                          // after the fight
        const cost = G.skills.magiport.mp || 900;
        if (me.mp - cost < me.max_mp * o.keepMp || game.onCooldown("magiport") || !game.canCast("magiport")) return;
        const who = req.from;
        req = null;
        deps.log("party", "magiport " + who + " to us for the pickup", "yellow");
        Promise.resolve(game.useSkill("magiport", who))
            .catch(function (e) { deps.log("party", "magiport " + who + ": " + deps.errReason(e), "orange"); });
    }

    return { ask: ask, tick: tick };
};
