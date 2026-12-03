// =====================================================================
// Steering from the web app (docs/headless/WEBAPP.md phase D, 2026-11-30). Needs the password from headless.json:
// without one steering is off; a login sets an HttpOnly cookie (a hash of the password, so changing the password logs
// everyone out). A command becomes a command file in <caracAL>/commands - the same channel as scripts/caracal.mjs -
// and one of the bots runs it within 2 s (bot/caracal/caracal.js; live settings in bot/caracal/live-settings.js).
// The server checks every command against the same whitelist the bot uses; the bot checks again.
// =====================================================================

import crypto from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { REPO } from "../run.mjs";

const COOKIE = "vizhl";

export function token(password) {
    return crypto.createHmac("sha256", "viz-headless-web").update(String(password)).digest("hex");
}
export function cookieOf(req) {
    const m = new RegExp("(?:^|;\\s*)" + COOKIE + "=([0-9a-f]{64})").exec(req.headers.cookie || "");
    return m ? m[1] : null;
}
export function loggedIn(req, s) {
    const c = cookieOf(req);
    if (!s.password || !c) return false;
    const want = Buffer.from(token(s.password)), got = Buffer.from(c);
    return want.length === got.length && crypto.timingSafeEqual(want, got);
}
export function loginCookie(s) {
    return COOKIE + "=" + token(s.password) + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" + 60 * 60 * 24 * 60;
}
export function logoutCookie() { return COOKIE + "=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"; }

// The bot's own gear plan code (v1.240.75): the same checks the bot runs, plus the shadow check (the server knows the
// characters' classes from their state files).
const botRequire = createRequire(path.join(REPO, "bot", "gear", "ladders.js"));
export const lad = botRequire(path.join(REPO, "bot", "gear", "ladders.js"));
export const swapSets = botRequire(path.join(REPO, "bot", "gear", "swap-sets.js"));
export const liveSettings = botRequire(path.join(REPO, "bot", "caracal", "live-settings.js")); // the sell / hold list helpers (v1.240.90)

// config.js as the repo has it (what a cleared live setting goes back to); read once.
let cfgCache = null;
export function repoConfig() {
    if (!cfgCache) cfgCache = createRequire(import.meta.url)(path.join(REPO, "bot", "config.js"));
    return cfgCache;
}

// The live settings the web app may change: the bot's own whitelist (bot/caracal/live-settings.js rule, v1.240.103 - this
// file kept a second list by hand). gear.G is handed to it for the item and monster checks.
function liveRule(key, cfg, gear) {
    if (gear && gear.G) liveSettings.useGameData(gear.G);
    return liveSettings.rule(String(key || ""), cfg);
}
// Gear plan keys (v1.240.75, the Gear page): one ladder slot config.js has, or the whole swap set list.
export function gearKey(key, cfg) {
    if (key === "gearPlan.swapSets") return true;
    const m = /^gearPlan\.ladders\.slots\.([a-z]+)$/.exec(String(key));
    const slots = cfg.gearPlan && cfg.gearPlan.ladders && cfg.gearPlan.ladders.slots;
    return !!(m && slots && Object.prototype.hasOwnProperty.call(slots, m[1]));
}
// gear: { G, chars: { name: ctype or null } }. Returns the problems joined, or null.
export function checkGear(key, value, cfg, gear) {
    if (!gear || !gear.G) return "no game data on the server";
    const groups = (cfg.gearPlan || {}).groups;
    let problems;
    if (key === "gearPlan.swapSets") {
        if (!Array.isArray(value)) return "a list of swap sets";
        problems = swapSets.checkSwapSets({ groups: groups, swapSets: value }, gear.G, null, { chars: gear.chars || {} });
    } else {
        if (!Array.isArray(value) || !value.length || value.length > 20) return "a list of 1-20 ladder entries";
        const slots = {};
        slots[key.split(".").pop()] = value;
        problems = lad.checkLadders({ groups: groups, ladders: { slots: slots } }, gear.G, null, { chars: gear.chars || {} });
    }
    return problems.length ? problems.slice(0, 5).join("; ") : null;
}
export function checkSetting(key, value, cfg, monsters, gear) {
    const r = liveRule(key, cfg, gear);
    if (!r) return "not a live setting";
    // The gear plan: the bot's checks with the characters' classes (shadowed rungs) and every problem named.
    if (gearKey(key, cfg)) return checkGear(key, value, cfg, gear);
    const list = liveSettings.listKey(key); // the Lists page: one item's sell entry or its hold switch
    if (list) {
        const items = gear && gear.G && gear.G.items;
        if (!items) return "no game data on the server";
        if (!Object.prototype.hasOwnProperty.call(items, list.item)) return "no such item";
        if (!liveSettings.listValueOk(list.kind, value)) return list.kind === "hold" ? "hold or not only" : "{ keep, maxLevel } as whole numbers, false or \"off\"";
        return null;
    }
    if (r.check(value, cfg, key)) return null;
    if (key === "targeting.farm") return "a monster, a list of 1-10 different monsters, or null";
    if (/^events\.policy\./.test(key)) return "always or never only";
    return "on or off only";
}

export function isLiveKey(key, cfg, gear) { return !!liveRule(key, cfg, gear); }

// What the Control page shows: config.js's values next to the live ones.
export function settingsView(cfg, store, s, req) {
    const live = (store && store.bot_live_settings) || { values: {} };
    const acc = cfg.account || {};
    return {
        canSteer: !!s.password, loggedIn: loggedIn(req, s),
        live: live.values || {}, liveAt: live.at || null, liveBy: live.by || null,
        config: {
            "targeting.farm": cfg.targeting ? cfg.targeting.farm : null,
            "events.enabled": cfg.events ? cfg.events.enabled !== false : true,
            "hunts.enabled": cfg.hunts ? cfg.hunts.enabled !== false : true,
            "merchantRole.pontyRound.enabled": cfg.merchantRole && cfg.merchantRole.pontyRound ? !!cfg.merchantRole.pontyRound.enabled : false,
            "gearPlan.ladders.weapons": !!(cfg.gearPlan && cfg.gearPlan.ladders && cfg.gearPlan.ladders.weapons !== false),
            policy: (cfg.events && cfg.events.policy) || {},
        },
        leader: cfg.leader || null,
        characters: (acc.characters || []).concat(acc.merchant ? [acc.merchant] : []),
    };
}

// A command from the page -> the command file the bots read. Returns { file, text } or { error }.
export function makeCommand(body, cfg, monsters, gear) {
    const cmd = body && body.cmd;
    const chars = ((cfg.account || {}).characters || []).concat((cfg.account || {}).merchant ? [cfg.account.merchant] : []);
    let c;
    if (cmd === "set") {
        const bad = checkSetting(body.key, body.value, cfg, monsters, gear);
        if (bad) return { error: "set " + body.key + ": " + bad };
        c = { to: "*", cmd: "set", args: [body.key, JSON.stringify(body.value)] };
    } else if (cmd === "clear") {
        if (!isLiveKey(body.key, cfg, gear)) return { error: "clear " + body.key + ": not a live setting" };
        c = { to: "*", cmd: "clear", args: [body.key] };
    } else if (cmd === "manual") {
        if (body.on !== true && body.on !== false) return { error: "manual: on or off" };
        if (!cfg.leader) return { error: "manual: no leader in config.js" };
        c = { to: cfg.leader, cmd: "manual", args: [body.on ? "on" : "off"] };
    } else if (cmd === "ponty") {
        c = { to: "*", cmd: "ponty", args: [] };
    } else if (cmd === "ratereset") {
        c = { to: "*", cmd: "ratereset", args: [] }; // the Overview's Reset of the per-hour numbers (v1.240.108)
    } else if (cmd === "budget") {
        // The gear / ladder pot's + / - / Reset (v1.240.91): the merchant books it (bot/roles/workshop/budget.js adjustPot).
        const merch = (cfg.account || {}).merchant;
        if (!merch) return { error: "budget: no merchant in config.js" };
        if (body.pot !== "gear" && body.pot !== "ladder") return { error: "budget: gear or ladder" };
        if (body.amount !== "reset" && !(Number.isInteger(body.amount) && body.amount !== 0 && Math.abs(body.amount) <= 5e8)) return { error: "budget: a whole number of gold up to 500M, or reset" };
        c = { to: merch, cmd: "budget", args: [body.pot, String(body.amount)] };
    } else if (cmd === "release" || cmd === "take") {
        if (!chars.includes(body.name)) return { error: cmd + ": not one of our characters" };
        c = { to: "*", cmd: cmd, args: [body.name] };
    } else return { error: "unknown command" };
    c.from = "web app";
    return { command: c };
}
export function writeCommand(dir, c) {
    const d = path.join(dir, "commands");
    mkdirSync(d, { recursive: true });
    const file = path.join(d, Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".json");
    writeFileSync(file, JSON.stringify(c));
    return file;
}
