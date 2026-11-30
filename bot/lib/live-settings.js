// =====================================================================
// lib/live-settings.js - settings changed from the web app without a restart (docs/headless/WEBAPP.md phase D, v1.240.69).
// Under caracAL only (main.js starts it there). The web app sends "set <key> <json>" / "clear <key>" as command files
// (lib/caracal.js); one character takes the file, checks the key against the whitelist and the value, and stores
//   bot_live_settings = { values: { key: value }, at, by }
// in the shared storage. Every character reads that key every 2 s and lays the values over its config (the same nested
// objects the modules read, so they see the change on their next step); a cleared key gets config.js's value back.
// The storage survives restarts and deploys, so a setting stays until it is cleared in the web app.
// Only keys the bot reads live are on the list (checked 2026-11-30): the farm target, events on/off and per boss,
// Daisy's hunts, the Ponty round.
// =====================================================================

const STORE_KEY = "bot_live_settings";
const bool = function (v) { return v === true || v === false; };
const monster = function (v) { return typeof v === "string" && !!(typeof G !== "undefined" && G.monsters && G.monsters[v]); };

// key (or pattern) -> check(value, config) and what to do after a change
const WHITELIST = [
    // A monster, an ordered list of 1-10 (the first one not blocked - farm-choice.js farmList; v1.240.70, the web app's
    // Monsters page), or null (the bot decides).
    { key: "targeting.farm", check: function (v) { return v === null || monster(v) || (Array.isArray(v) && v.length >= 1 && v.length <= 10 && v.every(monster) && new Set(v).size === v.length); }, after: "repick" },
    { key: "events.enabled", check: bool },
    { pattern: /^events\.policy\.([a-z0-9_]+)$/, check: function (v) { return v === "always" || v === "never"; },
        exists: function (m, config) { return !!(config.events && config.events.policy && Object.prototype.hasOwnProperty.call(config.events.policy, m[1])); } },
    { key: "hunts.enabled", check: bool },
    { key: "merchantRole.pontyRound.enabled", check: bool },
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
        if (!r.check(value, config)) return "value not allowed for " + key + ": " + JSON.stringify(value);
        return null;
    }
    function setLive(key, value, by) {
        const bad = validate(key, value);
        if (bad) return bad;
        const s = read();
        s.values[key] = value;
        s.at = Date.now(); s.by = by || character.name;
        store(s);
        apply();
        return null;
    }
    function clearLive(key, by) {
        const s = read();
        if (!(key in s.values)) return "not set: " + key;
        delete s.values[key];
        s.at = Date.now(); s.by = by || character.name;
        store(s);
        apply();
        return null;
    }
    function store(s) { try { set(STORE_KEY, s); } catch (e) { /* storage unavailable */ } } // the game's storage set()

    // Lay the stored values over the config; give config.js's value back for a cleared key.
    function apply() {
        const s = read();
        const json = JSON.stringify(s.values);
        if (json === lastJson) return [];
        lastJson = json;
        const changed = [];
        Object.keys(applied).forEach(function (k) {
            if (k in s.values) return;
            setPath(config, k, original[k]);
            delete applied[k];
            changed.push(k + " back to config (" + JSON.stringify(original[k]) + ")");
            if ((rule(k, config) || {}).after === "repick" && hooks.repick) hooks.repick();
        });
        Object.keys(s.values).forEach(function (k) {
            const v = s.values[k];
            if (validate(k, v)) return; // a key the whitelist no longer has, or a bad value: ignored
            if (applied[k] !== undefined && JSON.stringify(applied[k]) === JSON.stringify(v)) return;
            if (!(k in original)) original[k] = getPath(config, k);
            if (!setPath(config, k, v)) return;
            applied[k] = v;
            changed.push(k + " = " + JSON.stringify(v));
            if ((rule(k, config) || {}).after === "repick" && hooks.repick) hooks.repick();
        });
        if (changed.length) util.log("live", "live settings: " + changed.join(", "), "yellow");
        return changed;
    }
    function start() {
        apply();
        setInterval(function () { try { apply(); } catch (e) { util.log("live", "live settings: " + util.errReason(e), "orange"); } }, 2000);
    }
    return { start: start, apply: apply, set: setLive, clear: clearLive, validate: validate, values: function () { return read().values; } };
}

module.exports = createLiveSettings;
module.exports.STORE_KEY = STORE_KEY;
module.exports.rule = rule;
