// =====================================================================
// gear/ladders.js - a class's ladders from gearPlan.ladders (gear plan v3, docs/architecture/gear-plan-v3.md).
// Pure: config in, ladders out - the merchant's round and the fighter's equip pass read the same result.
//   laddersFor(plan, ctype, mainStat, name) -> { slot: { slot, pair, rungs: [{ name, level, stop }] } }
//     one ladder per slot: the first entry whose `for` matches the character (a class, a group of plan.groups, a
//     character's name - v1.240.75, the web app's Gear page -, a list of them; no `for` = everyone). "{stat}" becomes
//     the main stat. Rings and earrings are pairs (entry.pair overrides).
//   checkLadders(plan, G, classes, opts) -> [problem, ...]: unknown items, levels above what an item can reach, a
//     malformed rung, an unknown class / group / character - and (opts.shadow, default on) an entry nobody reaches
//     (an earlier one takes them all). opts.chars: { name: ctype or null } - the characters a `for` may name.
//   nextRung(args) -> { index, name, level, stat, gain } | null: the merchant's round for one fighter and slot (plan 5.1).
//   canReach(def, levels, target, buyable): whether our copies (levels) can become one copy at target.
//   slotsOf(slot) -> the character slots of a ladder slot (ring: ring1, ring2); ladderSlotOf(characterSlot).
//   matches(plan, f, ctype, name), reachable(def), fitsSlot(def, slot), unknownMembers, SLOTS: shared with
//   gear/swap-sets.js. slotsOfItem(def): the ladder slots an item can go to (a weapon: mainhand and offhand - weapon
//   ladders, v1.240.77); isWeaponLadder(rungs, G): a ladder with weapons on it (the warrior's dual-wield offhand).
// =====================================================================

const PAIRS = { ring: true, earring: true };
// The ladder slots (character slots without the pair number); offhand takes shields, quivers, sources, misc offhands.
const SLOTS = ["helmet", "chest", "pants", "gloves", "shoes", "cape", "mainhand", "offhand", "orb", "ring", "earring", "amulet", "belt"];

function members(plan, f) {
    const groups = (plan && plan.groups) || {};
    return (Array.isArray(f) ? f : [f]).reduce(function (out, x) { return out.concat(groups[x] || [x]); }, []);
}
function matches(plan, f, ctype, name) {
    if (f == null) return true;
    const m = members(plan, f);
    return (ctype != null && m.indexOf(ctype) !== -1) || (name != null && m.indexOf(name) !== -1);
}
function rung(r, mainStat) {
    return { name: String(r[0]).replace("{stat}", mainStat || ""), level: r[1], stop: r[2] === true };
}

function laddersFor(plan, ctype, mainStat, name) {
    const lad = plan && plan.ladders, out = {};
    if (!lad || !lad.slots) return out;
    Object.keys(lad.slots).forEach(function (slot) {
        const entry = (lad.slots[slot] || []).find(function (e) { return matches(plan, e.for, ctype, name); });
        if (!entry) return;
        out[slot] = {
            slot: slot,
            pair: entry.pair != null ? !!entry.pair : !!PAIRS[slot],
            rungs: (entry.ladder || []).map(function (r) { return rung(r, mainStat); }),
        };
    });
    return out;
}

// The highest level an item can reach: upgrade items to 12, compound items to 7 (the game's caps), else 0.
function reachable(def) {
    if (!def) return -1;
    if (def.upgrade) return 12;
    if (def.compound) return 7;
    return 0;
}
// Does an item of this definition go into this ladder slot?
function fitsSlot(def, slot) {
    if (!def) return false;
    if (slot === "mainhand") return def.type === "weapon";
    if (slot === "offhand") return ["weapon", "quiver", "source", "misc_offhand", "shield"].indexOf(def.type) !== -1;
    return def.type === slot;
}
// The main stats a target can have: a class its own, a character of unknown class all three ("{stat}" must exist for each).
function statsOf(G, ctype) {
    if (ctype && G.classes[ctype]) return [G.classes[ctype].main_stat || ""];
    return ["str", "int", "dex"];
}
// Unknown members of a `for`: neither a class, nor a group of classes, nor one of chars ({ name: ctype or null }).
function unknownMembers(plan, f, G, chars) {
    const groups = (plan && plan.groups) || {};
    if (f == null) return [];
    return (Array.isArray(f) ? f : [f]).filter(function (x) {
        if (typeof x !== "string") return true;
        if (groups[x]) return groups[x].some(function (c) { return !G.classes[c]; });
        return !G.classes[x] && !Object.prototype.hasOwnProperty.call(chars || {}, x);
    });
}

function checkLadders(plan, G, classes, opts) {
    opts = opts || {};
    const chars = opts.chars || {};
    const shadow = opts.shadow !== false;
    const problems = [];
    const lad = plan && plan.ladders;
    if (!lad || !lad.slots) return ["gearPlan.ladders.slots missing"];
    classes = classes || Object.keys(G.classes).filter(function (c) { return c !== "merchant"; });
    Object.keys(lad.slots).forEach(function (slot) {
        if (SLOTS.indexOf(slot) === -1) { problems.push(slot + ": not a ladder slot"); return; }
        const entries = lad.slots[slot];
        if (!Array.isArray(entries)) { problems.push(slot + ": not a list of entries"); return; }
        // Targets: every class and every known character; a character is claimed by an entry for it or for its class.
        const claimed = {};
        entries.forEach(function (e, i) {
            const where = slot + "[" + i + "]";
            if (!e || typeof e !== "object") { problems.push(where + ": not an entry"); return; }
            unknownMembers(plan, e.for, G, chars).forEach(function (m) { problems.push(where + ": unknown class, group or character " + m); });
            const reached = [];
            classes.forEach(function (c) { if (!claimed["c:" + c] && matches(plan, e.for, c, null)) reached.push({ key: "c:" + c, ctype: c }); });
            Object.keys(chars).forEach(function (n) { if (!claimed["n:" + n] && matches(plan, e.for, chars[n], n)) reached.push({ key: "n:" + n, ctype: chars[n] }); });
            if (shadow && !reached.length) problems.push(where + ": nobody reaches this entry (an earlier one takes them all)");
            reached.forEach(function (t) { claimed[t.key] = true; });
            if (!Array.isArray(e.ladder) || !e.ladder.length) { problems.push(where + ": empty ladder"); return; }
            const stats = [];
            (reached.length ? reached.map(function (t) { return t.ctype; }) : classes).forEach(function (c) {
                statsOf(G, c).forEach(function (s) { if (stats.indexOf(s) === -1) stats.push(s); });
            });
            e.ladder.forEach(function (r, j) {
                if (!Array.isArray(r) || r.length < 2 || r.length > 3 || typeof r[0] !== "string" || typeof r[1] !== "number" ||
                    r[1] < 0 || Math.floor(r[1]) !== r[1] || (r[2] != null && typeof r[2] !== "boolean")) {
                    problems.push(where + " rung " + j + ": not [item, level, stop?]");
                    return;
                }
                const seen = {};
                stats.forEach(function (st) {
                    const name = r[0].replace("{stat}", st);
                    if (seen[name]) return;
                    seen[name] = true;
                    const def = G.items[name];
                    if (!def) problems.push(where + " rung " + j + ": unknown item " + name);
                    else if (!fitsSlot(def, slot)) problems.push(where + " rung " + j + ": " + name + " is a " + def.type + ", not a " + slot);
                    else if (r[1] > reachable(def)) problems.push(where + " rung " + j + ": " + name + " cannot reach +" + r[1]);
                });
            });
        });
    });
    return problems;
}

// The ladder slots an item can go to: a weapon both hands (dual wield; the class decides which it may hold), an
// offhand piece the offhand, anything else its own type.
function slotsOfItem(def) {
    if (!def) return [];
    if (def.type === "weapon") return ["mainhand", "offhand"];
    if (["quiver", "source", "misc_offhand", "shield"].indexOf(def.type) !== -1) return ["offhand"];
    return [def.type];
}
function isWeaponLadder(rungs, G) {
    return (rungs || []).some(function (r) { const d = G.items[r.name || r[0]]; return !!(d && d.type === "weapon"); });
}
function slotsOf(slot) { return PAIRS[slot] ? [slot + "1", slot + "2"] : [slot]; }
function ladderSlotOf(charSlot) { return String(charSlot).replace(/[12]$/, ""); }

// Can our copies (unlocked, not worn, not earmarked for someone else) become one copy at target? An upgrade item needs
// one copy (or a base to buy); a compound item needs three of a level for the next: in +0 units 3^target, a copy at
// level l counts 3^l (bases bought add +0 copies). Failures on the way are the scroll choice's risk, not counted here.
function canReach(def, levels, target, buyable) {
    if (!def) return false;
    if ((levels || []).some(function (l) { return l >= target; })) return true;
    if (!def.compound) return buyable || (levels || []).length > 0;
    if (buyable) return true;
    const units = (levels || []).reduce(function (sum, l) { return sum + Math.pow(3, l); }, 0);
    return units >= Math.pow(3, target);
}

// The merchant's round for one fighter and slot (gear plan v3, 5.1): from the back of the ladder to the last stop rung
// at or before the worn piece, the first rung whose item at some level <= its max beats what is worn - and that our
// copies (or a bought / crafted base) can reach. Same item as worn: a higher copy of it.
//   args: { ev, profile, slot: the character slot ("helmet", "ring2"), rungs (laddersFor), worn: item or null,
//           mainStat, copies(name) -> levels, buyable(name) -> bool, G,
//           fixed(name) -> levels of copies we deliver as they are but never work on (marked "p", e.g. cavefound),
//           hunts: optional array - every rung behind the job (or all, without a job) that would beat what is worn but
//           cannot be reached with what we hold goes in as { index, name, level, stat, gain }: what to look for
//           (Ponty, buy orders, the farm list), never built from (gear plan v3, player decision 2026-11-26),
//           skip(name): optional - rungs another worker builds (weapons made from a material: the material goals) }
function nextRung(a) {
    const rungs = a.rungs || [];
    const worn = a.worn || null;
    let wornAt = -1;
    if (worn) rungs.forEach(function (r, i) { if (r.name === worn.name) wornAt = i; });
    let stopAt = -1;
    for (let i = 0; i <= wornAt; i++) if (rungs[i].stop) stopAt = i;
    for (let i = rungs.length - 1; i >= Math.max(stopAt, 0); i--) {
        const r = rungs[i];
        if (a.skip && a.skip(r.name)) continue;
        const def = a.G.items[r.name];
        if (!def) continue;
        const stat = def.stat && a.mainStat ? a.mainStat : undefined;
        const item = { name: r.name, level: 0, stat_type: stat };
        const level = a.ev.firstBetterLevel(a.profile, a.slot, item, r.level);
        if (level === null) continue;
        const asIs = (a.fixed ? a.fixed(r.name) : []).some(function (l) { return l >= level; });
        const slots = Object.assign({}, a.profile.slots);
        const before = a.ev.value(a.profile, slots).dps;
        slots[a.slot] = Object.assign({}, item, { level: level });
        const after = a.ev.value(a.profile, slots).dps;
        const found = { index: i, name: r.name, level: level, stat: stat || null, gain: before > 0 ? (after / before - 1) * 100 : 0 };
        if (!asIs && !canReach(def, a.copies(r.name), level, !!a.buyable(r.name))) {
            if (a.hunts) a.hunts.push(found);
            continue;
        }
        return found;
    }
    return null;
}

module.exports = { laddersFor: laddersFor, checkLadders: checkLadders, nextRung: nextRung, canReach: canReach,
    slotsOf: slotsOf, ladderSlotOf: ladderSlotOf, matches: matches, reachable: reachable, fitsSlot: fitsSlot,
    unknownMembers: unknownMembers, SLOTS: SLOTS, PAIRS: PAIRS, slotsOfItem: slotsOfItem, isWeaponLadder: isWeaponLadder };
