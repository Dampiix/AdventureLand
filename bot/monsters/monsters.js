// =====================================================================
// monsters/monsters.js - the monster rules: monsters/default.js for every monster, merged with a monsters/<type>.js
// where one exists (only for special cases). Stateless data, so every bundle may carry its own copy.
//   of(type)                  the rules for this monster
//   wholeSpawn(type, pack)    does this spawn entry of G.maps[...].monsters bring the whole spawn at once?
//   isBoss(type, config, g)   a fight we take on purpose: cooperative in the game data, or one of our events
//   isRareSpawn(type, config, g)  a boss, or back only 200+ s after a kill: no farm route to it (drops)
// =====================================================================

const DEFAULT = require("./default.js");
// type -> its special file (e.g. mummy: the module ./mummy.js, required here). None needed today: "auto" reads the rage boxes.
const SPECIAL = {};

function of(type) {
    return Object.assign({}, DEFAULT, SPECIAL[type] || {});
}
function wholeSpawn(type, pack) {
    const w = of(type).wholeSpawn;
    if (w === true || w === false) return w;
    return !!(pack && pack.rage);
}

// The one rule for "is this a boss" (v1.240.103, repo review 2026-12-03: eight variants had drifted - the mage counted the
// events.policy names, passing/kiting/escape/taunt only events.search + engage). A boss is cooperative in the game data
// (every world boss: Phoenix, Snowman, Giga Crab, Grinch, Jr. ...) or named in our events (policy, search, engage: Dracul,
// Ms. Dracul and Skeletor are not cooperative). g: the game data (G in a bot, passed in by the web server).
function isBoss(type, config, g) {
    const data = g || (typeof G !== "undefined" ? G : null);
    const def = data && data.monsters && data.monsters[type];
    if (!def) return false;
    if (def.cooperative) return true;
    const ev = (config && config.events) || {};
    return Object.prototype.hasOwnProperty.call(ev.policy || {}, type) || (ev.search || []).includes(type) || (ev.engage || []).includes(type);
}
// A boss, or a monster that is back only 200+ s after a kill (a rare spawn): no farm route to it.
function isRareSpawn(type, config, g) {
    const data = g || (typeof G !== "undefined" ? G : null);
    const def = data && data.monsters && data.monsters[type];
    return !!def && (isBoss(type, config, data) || def.respawn > 200);
}

module.exports = { of: of, wholeSpawn: wholeSpawn, isBoss: isBoss, isRareSpawn: isRareSpawn };
