// =====================================================================
// gear/ladders.js - a class's ladders from gearPlan.ladders (gear plan v3, docs/architecture/gear-plan-v3.md).
// Pure: config in, ladders out - the merchant's round and the fighter's equip pass read the same result.
//   laddersFor(plan, ctype, mainStat) -> { slot: { slot, pair, rungs: [{ name, level, stop }] } }
//     one ladder per slot: the first entry whose `for` matches the class (a class, a group of plan.groups, a list of
//     both; no `for` = every class). "{stat}" becomes the main stat. Rings and earrings are pairs (entry.pair overrides).
//   checkLadders(plan, G, classes) -> [problem, ...]: unknown items, levels above what an item can reach, an entry no
//     class reaches (shadowed by an earlier one), a malformed rung - empty when the config is sound.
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

module.exports = { laddersFor: laddersFor, checkLadders: checkLadders };
