// =====================================================================
// gear/ladders.js - a class's ladders from gearPlan.ladders (gear plan v3, docs/architecture/gear-plan-v3.md).
// Pure: config in, ladders out - the merchant's round and the fighter's equip pass read the same result.
//   laddersFor(plan, ctype, mainStat) -> { slot: { slot, pair, rungs: [{ name, level, stop }] } }
//     one ladder per slot: the first entry whose `for` matches the class (a class, a group of plan.groups, a list of
//     both; no `for` = every class). "{stat}" becomes the main stat. Rings and earrings are pairs (entry.pair overrides).
//   checkLadders(plan, G, classes) -> [problem, ...]: unknown items, levels above what an item can reach, an entry no
//     class reaches (shadowed by an earlier one), a malformed rung - empty when the config is sound.
//   nextRung(args) -> { index, name, level, stat, gain } | null: the merchant's round for one fighter and slot (plan 5.1).
//   canReach(def, levels, target, buyable): whether our copies (levels) can become one copy at target.
//   slotsOf(slot) -> the character slots of a ladder slot (ring: ring1, ring2); ladderSlotOf(characterSlot).
// =====================================================================

const PAIRS = { ring: true, earring: true };

function members(plan, f) {
    const groups = (plan && plan.groups) || {};
    return (Array.isArray(f) ? f : [f]).reduce(function (out, x) { return out.concat(groups[x] || [x]); }, []);
}
function matches(plan, f, ctype) {
    if (f == null) return true;
    return members(plan, f).indexOf(ctype) !== -1;
}
function rung(r, mainStat) {
    return { name: String(r[0]).replace("{stat}", mainStat || ""), level: r[1], stop: r[2] === true };
}

function laddersFor(plan, ctype, mainStat) {
    const lad = plan && plan.ladders, out = {};
    if (!lad || !lad.slots) return out;
    Object.keys(lad.slots).forEach(function (slot) {
        const entry = (lad.slots[slot] || []).find(function (e) { return matches(plan, e.for, ctype); });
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

function checkLadders(plan, G, classes) {
    const problems = [];
    const lad = plan && plan.ladders;
    if (!lad || !lad.slots) return ["gearPlan.ladders.slots missing"];
    classes = classes || Object.keys(G.classes).filter(function (c) { return c !== "merchant"; });
    Object.keys(lad.slots).forEach(function (slot) {
        const entries = lad.slots[slot] || [];
        const claimed = {};
        entries.forEach(function (e, i) {
            const where = slot + "[" + i + "]";
            const reached = classes.filter(function (c) { return matches(plan, e.for, c) && !claimed[c]; });
            if (!reached.length) problems.push(where + ": no class reaches this entry (an earlier one takes them all)");
            reached.forEach(function (c) { claimed[c] = true; });
            members(plan, e.for == null ? [] : e.for).forEach(function (m) {
                if (e.for != null && !G.classes[m]) problems.push(where + ": unknown class or group " + m);
            });
            if (!Array.isArray(e.ladder) || !e.ladder.length) { problems.push(where + ": empty ladder"); return; }
            const names = reached.length ? reached : classes;
            e.ladder.forEach(function (r, j) {
                if (!Array.isArray(r) || typeof r[0] !== "string" || typeof r[1] !== "number" || (r[2] != null && typeof r[2] !== "boolean")) {
                    problems.push(where + " rung " + j + ": not [item, level, stop?]");
                    return;
                }
                names.forEach(function (c) {
                    const name = r[0].replace("{stat}", G.classes[c].main_stat || "");
                    const def = G.items[name];
                    if (!def) problems.push(where + " rung " + j + " (" + c + "): unknown item " + name);
                    else if (def.type !== slot && !(PAIRS[slot] && def.type === slot) && !(slot === "offhand" && ["quiver", "source", "misc_offhand", "shield"].indexOf(def.type) !== -1))
                        problems.push(where + " rung " + j + " (" + c + "): " + name + " is a " + def.type + ", not a " + slot);
                    else if (r[1] > reachable(def)) problems.push(where + " rung " + j + " (" + c + "): " + name + " cannot reach +" + r[1]);
                });
            });
        });
    });
    return problems;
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
//           (Ponty, buy orders, the farm list), never built from (gear plan v3, player decision 2026-11-26) }
function nextRung(a) {
    const rungs = a.rungs || [];
    const worn = a.worn || null;
    let wornAt = -1;
    if (worn) rungs.forEach(function (r, i) { if (r.name === worn.name) wornAt = i; });
    let stopAt = -1;
    for (let i = 0; i <= wornAt; i++) if (rungs[i].stop) stopAt = i;
    for (let i = rungs.length - 1; i >= Math.max(stopAt, 0); i--) {
        const r = rungs[i];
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
    slotsOf: slotsOf, ladderSlotOf: ladderSlotOf };
