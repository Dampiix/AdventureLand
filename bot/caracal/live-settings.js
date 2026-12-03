// =====================================================================
// caracal/live-settings.js (moved from lib/ in v1.240.105) - settings changed from the web app without a restart (docs/headless/WEBAPP.md phase D, v1.240.69).
// Under caracAL only (main.js starts it there). The web app sends "set <key> <json>" / "clear <key>" as command files
// (caracal/caracal.js); one character takes the file, checks the key against the whitelist and the value, and stores
//   bot_live_settings = { values: { key: value }, at, by }
// in the shared storage. Every character reads that key every 2 s and lays the values over its config (the same nested
// objects the modules read, so they see the change on their next step); a cleared key gets config.js's value back.
// The storage survives restarts and deploys, so a setting stays until it is cleared in the web app.
// Only keys the bot reads live are on the list (checked 2026-11-30): the farm target, events on/off and per boss,
// Daisy's hunts, the Ponty round; v1.240.75: the gear plan's ladder slots and swap sets (the web app's Gear page - the
// fighters' equip pass, the merchant's ladder round, the luck swap, the Blaster and the warrior's splash read
// config.gearPlan on every step). Pieces a gear change drops off the plan are listed in bot_live_settings.removed
// { item: time } - the merchant sells none of them for 24 h (roles/merchant/selling.js), so a wrong edit can be undone.
// v1.240.90 (player request 2026-12-03): the merchant's sell list and the exchange hold list, one key per item, so only
// the differences to config.js are stored:
//   merchantRole.sellLive.<item>       { keep, maxLevel } = sold, false = never sold by the merchant, "off" = config.js's
//                                      entry removed (v1.240.95): no entry, the merchant's other sell rules still count
//   workshop.exchange.holdLive.<item>  true = held, false = exchanged (an on-demand box: opened for wishes)
//                                      held: no craft uses it either (v1.240.94), so any item can be held
// A changed or cleared sell entry starts to count after SELL_WAIT_MS (bot_live_settings.sellWait { item: until }): until
// then the merchant sells no copy of that item at all.
// =====================================================================

const STORE_KEY = "bot_live_settings";
const REMOVED_MS = 24 * 60 * 60 * 1000; // sell protection after a gear change
const SELL_WAIT_MS = 10 * 60 * 1000;    // a changed sell entry counts after this
const lad = require("../gear/ladders.js");
const swapSets = require("../gear/swap-sets.js");
const bool = function (v) { return v === true || v === false; };
const monster = function (v) { const g = gameData(); return typeof v === "string" && !!(g && g.monsters && g.monsters[v]); };

// The characters a gear `for` may name: the account's (their classes are unknown here - every character checks the same).
function charNames(config) {
    const acc = config.account || {}, out = {};
    (acc.characters || []).concat(acc.merchant ? [acc.merchant] : [], Object.keys(config.characters || {})).forEach(function (n) { out[n] = null; });
    return out;
}
// The game data: G in a bot; the web server, which checks the same whitelist (v1.240.103), hands its copy in (useGameData).
let injectedG = null;
function gameData() { return injectedG || (typeof G !== "undefined" ? G : null); }
function useGameData(g) { injectedG = g || null; }
// A ladder slot's entries: the same check as checkLadders (no shadow check: that needs the characters' classes - the
// web server does it).
function ladderOk(v, config, key) {
    const g = gameData();
    if (!g || !Array.isArray(v) || !v.length || v.length > 20) return false;
    const slot = key.split(".").pop();
    const plan = { groups: (config.gearPlan || {}).groups, ladders: { slots: {} } };
    plan.ladders.slots[slot] = v;
    return !lad.checkLadders(plan, g, null, { chars: charNames(config), shadow: false }).length;
}
function swapSetsOk(v, config) {
    const g = gameData();
    if (!g || !Array.isArray(v)) return false;
    return !swapSets.checkSwapSets({ groups: (config.gearPlan || {}).groups, swapSets: v }, g, null, { chars: charNames(config), shadow: false }).length;
}
// The item names a gear value mentions ("{stat}" for all three).
function gearItems(key, v) {
    if (key === "gearPlan.swapSets") return swapSets.itemNames(v);
    const out = {};
    (Array.isArray(v) ? v : []).forEach(function (e) {
        ((e && e.ladder) || []).forEach(function (r) {
            if (!Array.isArray(r) || typeof r[0] !== "string") return;
            (r[0].indexOf("{stat}") === -1 ? [""] : ["str", "int", "dex"]).forEach(function (st) { out[r[0].replace("{stat}", st)] = true; });
        });
    });
    return Object.keys(out);
}
// ---- the sell and the hold list (v1.240.90) - pure helpers, also used by the web server ----
const own = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };
function listKey(key) {
    const m = /^(merchantRole\.sellLive|workshop\.exchange\.holdLive)\.(\w+)$/.exec(String(key));
    return m ? { kind: m[1] === "merchantRole.sellLive" ? "sell" : "hold", item: m[2] } : null;
}
const whole = function (n, max) { return typeof n === "number" && Math.floor(n) === n && n >= 0 && n <= max; };
function listValueOk(kind, v) {
    if (kind === "hold") return v === true || v === false;
    if (v === false || v === "off") return true;
    return !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).sort().join() === "keep,maxLevel" && whole(v.keep, 99999) && whole(v.maxLevel, 15);
}
// The sell rule of an item: config.js's entry ("name" or { name, maxLevel, keep, titles }) with the live one over it.
function sellRuleOf(m, name) {
    let rule = null;
    (m.sellList || []).some(function (e) {
        if (e === name) rule = { maxLevel: 0, keep: 0, titles: [] };
        else if (e && e.name === name) rule = { maxLevel: e.maxLevel || 0, keep: e.keep || 0, titles: e.titles || [] };
        return !!rule;
    });
    const live = own(m.sellLive, name) ? m.sellLive[name] : undefined;
    if (live === false || live === "off") return null;
    if (live) return { maxLevel: live.maxLevel, keep: live.keep, titles: rule ? rule.titles : [] };
    return rule;
}
// Not sold by any rule: set to "never" in the web app, or its entry changed less than SELL_WAIT_MS ago.
function sellBlocked(m, name, now) {
    if (own(m.sellLive, name) && m.sellLive[name] === false) return true;
    return own(m.sellWait, name) && m.sellWait[name] > (now || Date.now());
}
function isHeld(ex, name) {
    const live = own(ex.holdLive, name) ? ex.holdLive[name] : undefined;
    return typeof live === "boolean" ? live : (ex.hold || []).includes(name);
}
// What the workshop exchanges by itself: config.js's list, then the stackable ones switched on in the web app (an
// on-demand box stays on demand).
function exchangeNames(ex, g) {
    const list = (ex.items || []).slice();
    Object.keys(ex.holdLive || {}).forEach(function (n) {
        if (ex.holdLive[n] !== false || list.includes(n) || (ex.onDemand || []).includes(n)) return;
        if (own(g.items, n) && g.items[n].e && g.items[n].s) list.push(n);
    });
    return list;
}
function listRuleExists(m, config) {
    const g = gameData(), k = listKey(m[0]);
    const parent = k.kind === "sell" ? config.merchantRole && config.merchantRole.sellLive : config.workshop && config.workshop.exchange && config.workshop.exchange.holdLive;
    return !!parent && !!g && own(g.items, k.item);
}

function isGearKey(key) { return /^gearPlan\.(ladders\.slots\.|swapSets$)/.test(String(key)); }

// key (or pattern) -> check(value, config, key) and what to do after a change
const WHITELIST = [
    // A monster, an ordered list of 1-10 (the first one not blocked - farm-choice.js farmList; v1.240.70, the web app's
    // Monsters page), or null (the bot decides).
    { key: "targeting.farm", check: function (v) { return v === null || monster(v) || (Array.isArray(v) && v.length >= 1 && v.length <= 10 && v.every(monster) && new Set(v).size === v.length); }, after: "repick" },
    { key: "events.enabled", check: bool },
    { pattern: /^events\.policy\.([a-z0-9_]+)$/, check: function (v) { return v === "always" || v === "never"; },
        exists: function (m, config) { return !!(config.events && config.events.policy && Object.prototype.hasOwnProperty.call(config.events.policy, m[1])); } },
    { key: "hunts.enabled", check: bool },
    { key: "merchantRole.pontyRound.enabled", check: bool },
    // Weapon ladders on / off (v1.240.77): the merchant's round and the fighters' equip read it on every step.
    { key: "gearPlan.ladders.weapons", check: bool },
    // Gear plan (v1.240.75): one ladder slot's entries (a slot config.js has), the whole swap set list.
    { pattern: /^gearPlan\.ladders\.slots\.([a-z]+)$/, check: ladderOk,
        exists: function (m, config) { const l = config.gearPlan && config.gearPlan.ladders; return !!(l && l.slots && Object.prototype.hasOwnProperty.call(l.slots, m[1])); } },
    { key: "gearPlan.swapSets", check: swapSetsOk },
    // The merchant's sell list and the exchange hold list, per item (v1.240.90).
    { pattern: /^merchantRole\.sellLive\.(\w+)$/, check: function (v) { return listValueOk("sell", v); }, exists: listRuleExists },
    { pattern: /^workshop\.exchange\.holdLive\.(\w+)$/, check: function (v) { return listValueOk("hold", v); }, exists: listRuleExists },
];

function rule(key, config) {
    for (const r of WHITELIST) {
        if (r.key && r.key === key) return r;
        const m = r.pattern && r.pattern.exec(key);
        if (m && (!r.exists || r.exists(m, config))) return r;
    }
    return null;
}
// Read and write a dotted path inside the config's own objects (never replacing a parent: the modules hold references).
function getPath(obj, key) {
    return key.split(".").reduce(function (o, k) { return o && typeof o === "object" ? o[k] : undefined; }, obj);
}
function setPath(obj, key, value) {
    const parts = key.split(".");
    const last = parts.pop();
    const parent = parts.reduce(function (o, k) { return o && typeof o === "object" ? o[k] : undefined; }, obj);
    if (!parent || typeof parent !== "object") return false;
    parent[last] = value;
    return true;
}

function createLiveSettings(config, util, hooks) {
    hooks = hooks || {};
    const original = {};   // key -> config.js's value, kept from the first override
    let applied = {};      // key -> value laid over the config now
    let lastJson = null;

    function read() {
        try { const s = get(STORE_KEY); return s && s.values && typeof s.values === "object" ? s : { values: {} }; } catch (e) { return { values: {} }; }
    }
    function validate(key, value) {
        const r = rule(String(key || ""), config);
        if (!r) return "not a live setting: " + key;
        if (!r.check(value, config, key)) return "value not allowed for " + key + (isGearKey(key) ? "" : ": " + JSON.stringify(value));
        return null;
    }
    function setLive(key, value, by) {
        const bad = validate(key, value);
        if (bad) return bad;
        const s = read();
        if (isGearKey(key)) noteRemoved(s, key, getPath(config, key), value);
        if (JSON.stringify(s.values[key]) !== JSON.stringify(value)) noteSellWait(s, key);
        s.values[key] = value;
        s.at = Date.now(); s.by = by || character.name;
        store(s);
        apply();
        return null;
    }
    function clearLive(key, by) {
        const s = read();
        if (!(key in s.values)) return "not set: " + key;
        if (isGearKey(key)) noteRemoved(s, key, getPath(config, key), key in original ? original[key] : getPath(config, key));
        noteSellWait(s, key);
        delete s.values[key];
        s.at = Date.now(); s.by = by || character.name;
        store(s);
        apply();
        return null;
    }
    // A changed sell entry: nothing of that item is sold for SELL_WAIT_MS.
    function noteSellWait(s, key) {
        const k = listKey(key);
        if (!k || k.kind !== "sell") return;
        const now = Date.now(), wait = {};
        Object.keys(s.sellWait || {}).forEach(function (n) { if (s.sellWait[n] > now) wait[n] = s.sellWait[n]; });
        wait[k.item] = now + SELL_WAIT_MS;
        s.sellWait = wait;
    }
    // Pieces the change drops off the plan: not sold for 24 h (s.removed: { item: time }; older ones are dropped).
    function noteRemoved(s, key, before, after) {
        const now = Date.now(), keep = gearItems(key, after);
        const removed = {};
        Object.keys(s.removed || {}).forEach(function (n) { if (now - s.removed[n] < REMOVED_MS) removed[n] = s.removed[n]; });
        gearItems(key, before).forEach(function (n) { if (keep.indexOf(n) === -1) removed[n] = now; });
        s.removed = removed;
    }
    function store(s) { try { set(STORE_KEY, s); } catch (e) { /* storage unavailable */ } } // the game's storage set()
    // Lift the 24 h sell protection of a piece dropped off the plan (v1.240.109, player request: the +0 Wanderer's pieces
    // were meant to go) - "unprotect <item>" from scripts/caracal.mjs.
    function unprotect(name, by) {
        const s = read();
        if (!s.removed || !s.removed[name] || Date.now() - s.removed[name] >= REMOVED_MS) return "not protected: " + name;
        delete s.removed[name];
        s.at = Date.now(); s.by = by || character.name;
        store(s);
        return null;
    }

    // Lay the stored values over the config; give config.js's value back for a cleared key.
    function apply() {
        const s = read();
        if (config.merchantRole) config.merchantRole.sellWait = s.sellWait || {}; // before the values: a new sell entry never counts without its wait
        const json = JSON.stringify(s.values);
        if (json === lastJson) return [];
        lastJson = json;
        const changed = [];
        Object.keys(applied).forEach(function (k) {
            if (k in s.values) return;
            setPath(config, k, original[k]);
            delete applied[k];
            changed.push(k + " back to config" + (isGearKey(k) ? "" : " (" + JSON.stringify(original[k]) + ")"));
            if ((rule(k, config) || {}).after === "repick" && hooks.repick) hooks.repick();
        });
        Object.keys(s.values).forEach(function (k) {
            const v = s.values[k];
            if (validate(k, v)) return; // a key the whitelist no longer has, or a bad value: ignored
            if (applied[k] !== undefined && JSON.stringify(applied[k]) === JSON.stringify(v)) return;
            if (!(k in original)) original[k] = getPath(config, k);
            if (!setPath(config, k, v)) return;
            applied[k] = v;
            changed.push(isGearKey(k) ? k + " from the web app" : k + " = " + JSON.stringify(v));
            if ((rule(k, config) || {}).after === "repick" && hooks.repick) hooks.repick();
        });
        if (changed.length) util.log("live", "live settings: " + changed.join(", "), "yellow");
        return changed;
    }
    function start() {
        apply();
        setInterval(function () { try { apply(); } catch (e) { util.log("live", "live settings: " + util.errReason(e), "orange"); } }, 2000);
    }
    return { start: start, apply: apply, set: setLive, clear: clearLive, unprotect: unprotect, validate: validate, values: function () { return read().values; } };
}

module.exports = createLiveSettings;
module.exports.STORE_KEY = STORE_KEY;
module.exports.rule = rule;
module.exports.useGameData = useGameData;
module.exports.REMOVED_MS = REMOVED_MS;
module.exports.SELL_WAIT_MS = SELL_WAIT_MS;
module.exports.listKey = listKey;
module.exports.listValueOk = listValueOk;
module.exports.sellRuleOf = sellRuleOf;
module.exports.sellBlocked = sellBlocked;
module.exports.isHeld = isHeld;
module.exports.exchangeNames = exchangeNames;
// Is this item protected from selling (dropped off the gear plan by a web app edit within 24 h)? store: bot_live_settings.
module.exports.recentlyRemoved = function (store, name, now) {
    const t = store && store.removed && store.removed[name];
    return !!t && (now || Date.now()) - t < REMOVED_MS;
};
