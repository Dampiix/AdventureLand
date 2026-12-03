// =====================================================================
// gear/swap-sets.js - swap sets (v1.240.75, player decision 2026-12-01): the pieces a character carries for a swap
// and puts on when its class's rule says so. One place for what used to be spread over classes.<c>.luckSwap.items,
// classes.mage.blaster.names, the warrior's "any splash weapon in the bag" and the carried gear plan wishes / bonus.
//   gearPlan.swapSets: [{ for, rule, slots: { slot: [[item, level, standIn?], ...] }, how: { item: text } }]
//     for:   a class, a group, a character's name or a list (like the ladders; no for = everyone). Per rule the first
//            set that matches a character is its set (a character's own set before its class's: put it first).
//     rule:  RULES below - WHEN the set goes on is the class's code (luck: the priest's luck catch, the mage's kill
//            swap; aoe: the warrior's Agitate splash, the mage's Blaster). A class without the rule only carries it.
//     slots: per ladder slot (mainhand, offhand, helmet, ..., ring, earring) the pieces worst -> best, like a ladder
//            (v1.240.76, player decision 2026-12-01: the same direction everywhere): the best one we hold goes on.
//            level: what the merchant builds it to; null = only if found (kept, never wished). standIn: true = only
//            wished for the missing copies of the next better wished piece (green Lolipop for the orange one).
//            Rings and earrings are pairs: each piece twice; an item in both hands: twice. The same item twice in ONE
//            slot is steps (v1.240.85, player 2026-12-02: Shield M +0 before Shield M +7): the first step not held is
//            wished - the +0 is delivered at once, then the +7 is built and the +0 comes back.
//   The merchant builds / keeps the pieces (chainEntries -> chainsFor: carried wishes, the luck sets as bonus).
// Pure: plan in, lists out. checkSwapSets(plan, G, classes, opts) -> problems (like checkLadders); hints() -> notes.
// =====================================================================

const lad = require("./ladders.js");

const RULES = {
    luck: { label: "Luck", classes: ["priest", "mage"], bonus: true,
        about: "Luck gear for the moment a monster dies: the priest's luck catch, the mage's kill swap." },
    aoe: { label: "AoE", classes: ["warrior", "mage"],
        about: "Weapons for the class's AoE mode: the warrior's Agitate splash, the mage's Blaster." },
};

function sets(plan) { return (plan && Array.isArray(plan.swapSets)) ? plan.swapSets : []; }
// The character's set for a rule: the first one with that rule whose `for` matches.
function setFor(plan, rule, ctype, name) {
    return sets(plan).find(function (s) { return s && s.rule === rule && lad.matches(plan, s.for, ctype, name); }) || null;
}
// Every set of the character, one per rule (the first match each).
function setsOf(plan, ctype, name) {
    const out = [], seen = {};
    sets(plan).forEach(function (s) {
        if (!s || seen[s.rule] || !lad.matches(plan, s.for, ctype, name)) return;
        seen[s.rule] = true;
        out.push(s);
    });
    return out;
}
function slotKeys(set) {
    const slots = (set && set.slots) || {};
    return lad.SLOTS.filter(function (k) { return Array.isArray(slots[k]); }).concat(Object.keys(slots).filter(function (k) { return lad.SLOTS.indexOf(k) === -1; }));
}
// One slot's pieces, best first (stored worst -> best): { name, level (null: only if found), standIn }.
function rungsOf(set, slot, mainStat) {
    return (((set && set.slots) || {})[slot] || []).slice().reverse().map(function (r) {
        return { name: String(r[0]).replace("{stat}", mainStat || ""), level: r[1] == null ? null : r[1], standIn: r[2] === true };
    });
}
// The rule's item names for one slot (or all slots), best first, without repeats.
function names(plan, rule, ctype, name, mainStat, slot) {
    const set = setFor(plan, rule, ctype, name);
    if (!set) return [];
    const out = [];
    (slot ? [slot] : slotKeys(set)).forEach(function (k) {
        rungsOf(set, k, mainStat).forEach(function (r) { if (out.indexOf(r.name) === -1) out.push(r.name); });
    });
    return out;
}
// The luck swap's list (gear/luck-swap.js): per slot best first, a pair slot's piece twice (both rings / earrings).
function luckNames(plan, ctype, name, mainStat) {
    const set = setFor(plan, "luck", ctype, name);
    if (!set) return null;
    const out = [];
    slotKeys(set).forEach(function (k) {
        const seen = {}; // one name per slot (the same item twice in a slot is steps, not two copies)
        rungsOf(set, k, mainStat).forEach(function (r) { if (seen[r.name]) return; seen[r.name] = true; out.push(r.name); if (lad.PAIRS[k]) out.push(r.name); });
    });
    return out;
}

// The carried wish entries of one set, in the old gearPlan.wishes / bonus format (config chainsFor): per item the copies
// (a pair slot 2, each hand 1 - once per slot), its highest level, the first slot, the stand-in's preferred item, how it is
// got; the same item more than once in one slot: its levels as steps (lowest first).
function entriesOf(set, mainStat) {
    const by = {}, order = [];
    slotKeys(set).forEach(function (k) {
        let lead = null; // the next better wished piece that is not a stand-in, in this slot
        const inSlot = {}; // name -> times in this slot
        rungsOf(set, k, mainStat).forEach(function (r) {
            let e = by[r.name];
            if (!e) {
                e = by[r.name] = { slot: k, item: r.name, to: null, count: 0, carry: true, found: true, rule: set.rule, levels: [], stepped: false };
                order.push(r.name);
            }
            inSlot[r.name] = (inSlot[r.name] || 0) + 1;
            if (inSlot[r.name] === 1) e.count += lad.PAIRS[k] ? 2 : 1; else e.stepped = true;
            if (r.level != null) { e.found = false; e.to = Math.max(e.to == null ? 0 : e.to, r.level); if (e.levels.indexOf(r.level) === -1) e.levels.push(r.level); }
            if (r.standIn && lead && !e.insteadOf) e.insteadOf = lead;
            if (!r.standIn && r.level != null) lead = r.name;
        });
    });
    return order.map(function (n) {
        const e = by[n];
        const raw = Object.keys((set && set.how) || {}).find(function (h) { return String(h).replace("{stat}", mainStat || "") === n; });
        const out = { slot: e.slot, item: e.item, to: e.to == null ? 0 : e.to, carry: true, rule: e.rule };
        if (e.count > 1) out.count = e.count;
        if (e.stepped && e.levels.length > 1) out.steps = e.levels.slice().sort(function (a, b) { return a - b; }).map(function (l) { return [e.item, l]; });
        if (e.insteadOf) out.insteadOf = e.insteadOf;
        if (e.found) out.found = true;
        if (set.rule && RULES[set.rule] && RULES[set.rule].bonus) out.bonus = true;
        if (raw) out.how = set.how[raw];
        if (set.for != null) out.for = set.for;
        return out;
    });
}
// Every carried entry of the character's sets.
function chainEntries(plan, ctype, mainStat, name) {
    return setsOf(plan, ctype, name).reduce(function (out, s) { return out.concat(entriesOf(s, mainStat)); }, []);
}
// Class wish chains for one character ({ name, level } or { steps: [...], replace, anytime, ... }): the plan's own wishes
// and bonus for its class, then the carried pieces of its swap sets (chainEntries). Used by gear/wishes.js and the
// workshop's ladders. (v1.240.105: moved here from config.js - the settings file held this logic.)
function chainsFor(plan, ctype, mainStat, name) {
    const groups = (plan && plan.groups) || {};
    const inGroup = function (f) {
        if (!f) return true;
        return (Array.isArray(f) ? f : [f]).some(function (x) { return x === ctype || (groups[x] || []).includes(ctype); });
    };
    const res = function (n) { return n.replace("{stat}", mainStat || ""); };
    const own = ((plan && plan.wishes) || []).concat((plan && plan.bonus) || []).filter(function (w) { return inGroup(w.for); });
    return own.concat(chainEntries(plan, ctype, mainStat, name)).map(function (w) {
        if (w.single) return { name: res(w.item), level: w.to };
        let steps;
        if (w.steps) steps = w.steps.map(function (st) { return { name: res(st[0]), level: st[1] }; });
        else {
            steps = [];
            for (let l = (w.from != null ? w.from : w.to); l <= w.to; l++) steps.push({ name: res(w.item), level: l });
        }
        const e = { steps: steps };
        if (w.replace) e.replace = true;
        if (w.anytime) e.anytime = true;
        const alts = (w.alts || []).filter(function (x) { return inGroup(x.for); }).map(function (x) { return x.item; });
        if (alts.length) e.alts = alts;
        if (w.carry) e.carry = true;
        if (w.count) e.count = w.count;
        if (w.insteadOf) e.insteadOf = w.insteadOf;
        if (w.slots) e.slots = w.slots;
        if (w.found) e.found = true;
        if (w.rule) e.rule = w.rule;
        return e;
    });
}
// Every set's entries with the set's own `for` and "{stat}" unresolved (the gear plan PDF, scripts).
function allEntries(plan) {
    return sets(plan).reduce(function (out, s) { return out.concat(entriesOf(s, null).map(function (e) { return e; })); }, []);
}

// Problems of plan.swapSets (an empty list when it is sound). opts.chars: { name: ctype or null } a `for` may name;
// opts.shadow (default on): a set nobody gets (an earlier set of the same rule takes them all).
function checkSwapSets(plan, G, classes, opts) {
    opts = opts || {};
    const chars = opts.chars || {};
    const problems = [];
    const list = plan && plan.swapSets;
    if (list == null) return problems;
    if (!Array.isArray(list)) return ["gearPlan.swapSets is not a list"];
    if (list.length > 40) problems.push("more than 40 swap sets");
    classes = classes || Object.keys(G.classes).filter(function (c) { return c !== "merchant"; });
    const claimed = {};
    list.forEach(function (s, i) {
        const where = "set " + i;
        if (!s || typeof s !== "object" || Array.isArray(s)) { problems.push(where + ": not a set"); return; }
        if (!RULES[s.rule]) { problems.push(where + ": unknown rule " + s.rule); return; }
        lad.unknownMembers(plan, s.for, G, chars).forEach(function (m) { problems.push(where + ": unknown class, group or character " + m); });
        const reached = [];
        classes.forEach(function (c) { const k = s.rule + ":c:" + c; if (!claimed[k] && lad.matches(plan, s.for, c, null)) reached.push({ key: k, ctype: c }); });
        Object.keys(chars).forEach(function (n) { const k = s.rule + ":n:" + n; if (!claimed[k] && lad.matches(plan, s.for, chars[n], n)) reached.push({ key: k, ctype: chars[n] }); });
        if (opts.shadow !== false && !reached.length) problems.push(where + " (" + s.rule + "): nobody gets this set (an earlier " + s.rule + " set takes them all)");
        reached.forEach(function (t) { claimed[t.key] = true; });
        if (s.how != null && (typeof s.how !== "object" || Array.isArray(s.how))) problems.push(where + ": how is not { item: text }");
        const slots = s.slots;
        if (!slots || typeof slots !== "object" || Array.isArray(slots) || !Object.keys(slots).length) { problems.push(where + ": no slots"); return; }
        const stats = ["str", "int", "dex"];
        Object.keys(slots).forEach(function (k) {
            if (lad.SLOTS.indexOf(k) === -1) { problems.push(where + ": " + k + " is not a slot"); return; }
            const rungs = slots[k];
            if (!Array.isArray(rungs) || !rungs.length) { problems.push(where + " " + k + ": empty"); return; }
            if (rungs.length > 12) problems.push(where + " " + k + ": more than 12 pieces");
            rungs.forEach(function (r, j) {
                const at = where + " " + k + " " + j;
                if (!Array.isArray(r) || r.length < 2 || r.length > 3 || typeof r[0] !== "string" ||
                    !(r[1] === null || (typeof r[1] === "number" && r[1] >= 0 && Math.floor(r[1]) === r[1])) || (r[2] != null && typeof r[2] !== "boolean")) {
                    problems.push(at + ": not [item, level or null, standIn?]");
                    return;
                }
                if (r[2] === true && !rungs.slice(j + 1).some(function (x) { return Array.isArray(x) && x[1] != null && x[2] !== true; }))
                    problems.push(at + ": a stand-in needs a better wished piece after it");
                const seen = {};
                (r[0].indexOf("{stat}") === -1 ? [""] : stats).forEach(function (st) {
                    const n = r[0].replace("{stat}", st);
                    if (seen[n]) return;
                    seen[n] = true;
                    const def = G.items[n];
                    if (!def) problems.push(at + ": unknown item " + n);
                    else if (!lad.fitsSlot(def, k)) problems.push(at + ": " + n + " is a " + def.type + ", not a " + k);
                    else if (r[1] != null && r[1] > lad.reachable(def)) problems.push(at + ": " + n + " cannot reach +" + r[1]);
                });
            });
        });
    });
    return problems;
}
// Notes for the web app: sets whose rule a target's class does not use (they are only carried). chars: { name: ctype }.
function hints(plan, chars) {
    return sets(plan).map(function (s, i) {
        const r = s && RULES[s.rule];
        if (!r) return null;
        const groups = (plan && plan.groups) || {};
        const targets = s.for == null ? [] : (Array.isArray(s.for) ? s.for : [s.for]).reduce(function (o, x) { return o.concat(groups[x] || [x]); }, []);
        const without = targets.filter(function (t) { return r.classes.indexOf((chars && chars[t]) || t) === -1; });
        return without.length ? { set: i, rule: s.rule, without: without } : null;
    }).filter(Boolean);
}
// The item names a swap-set list mentions ("{stat}" for all three) - the sell protection after an edit.
function itemNames(list) {
    const out = {};
    (Array.isArray(list) ? list : []).forEach(function (s) {
        Object.keys((s && s.slots) || {}).forEach(function (k) {
            (Array.isArray(s.slots[k]) ? s.slots[k] : []).forEach(function (r) {
                if (!Array.isArray(r) || typeof r[0] !== "string") return;
                (r[0].indexOf("{stat}") === -1 ? [""] : ["str", "int", "dex"]).forEach(function (st) { out[r[0].replace("{stat}", st)] = true; });
            });
        });
    });
    return Object.keys(out);
}

module.exports = {
    chainsFor: chainsFor, RULES: RULES, setFor: setFor, setsOf: setsOf, rungsOf: rungsOf, names: names, luckNames: luckNames,
    chainEntries: chainEntries, allEntries: allEntries, entriesOf: entriesOf, checkSwapSets: checkSwapSets, hints: hints,
    itemNames: itemNames };
