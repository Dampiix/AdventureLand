// =====================================================================
// roles/workshop/ladders.js - gear plan v3 (docs/architecture/gear-plan-v3.md, step 3): the merchant's ladder round.
// Per fighter and ladder slot the next improvement (gear/ladders.js nextRung: from the back of the class's ladder, the
// first rung that beats what the fighter wears now - gear/gear-evaluation.js, the game's own formulas, no target) becomes
// one wish { name, level, stat, ladder: slot, gain, full }. It runs through the usual wish pipeline (wishList: develop,
// budget, earmarks, Ponty, delivery); the fighter's own wishes for that slot are dropped, carried / bonus items stay.
// Switch: gearPlan.ladders.enabled and gearPlan.ladders.onSlots (the slots it runs for; missing = all).
// Kept for the ladders: copies of an item on a team fighter's ladder up to the rung's max (bases for later steps) - not
// past a stop rung the fighter already wears, upgrade items only as many as fighters need it (+1 to build from).
// The fighter sends its stats with the wishes (gear/wishes.js); without them its ladder slots wait.
// =====================================================================

const lad = require("../../gear/ladders.js");
const createGearEvaluation = require("../../gear/gear-evaluation.js");

module.exports = function install(wks, deps) {
    const config = deps.config;
    const util = deps.util;
    const plan = function () { return config.gearPlan || {}; };

    let ev = null;
    function evaluation() {
        if (!ev) ev = createGearEvaluation({
            G: G,
            itemProps: function (it, ctype) { return calculate_item_properties(it, { "class": ctype }); },
            damageMultiplier: util.damageMultiplier,
        });
        return ev;
    }

    function laddersEnabled() { return !!(plan().ladders && plan().ladders.enabled); }
    // Does the ladder round run for this ladder slot (helmet, ring, ...) or character slot (ring1)?
    function ladderOn(slot) {
        if (!laddersEnabled() || !slot) return false;
        const s = lad.ladderSlotOf(slot);
        const on = plan().ladders.onSlots;
        return !!(plan().ladders.slots || {})[s] && (!on || on.indexOf(s) !== -1);
    }
    // Does the ladder round run for this fighter's slot (its class has a ladder there and the slot is on)?
    function ladderRuns(f, slot) {
        return ladderOn(slot) && !!laddersOf(f)[lad.ladderSlotOf(slot)];
    }
    // The ladder slot an item belongs to (offhand pieces: quiver, source, shield ...).
    function ladderSlotOfItem(name) {
        const def = G.items[name];
        if (!def) return null;
        if (["quiver", "source", "misc_offhand", "shield"].indexOf(def.type) !== -1) return "offhand";
        return def.type;
    }
    function mainStat(f) {
        const c = wks.classes[f];
        return c && G.classes[c] ? G.classes[c].main_stat : null;
    }
    function laddersOf(f) {
        const c = wks.classes[f];
        return c && G.classes[c] ? lad.laddersFor(plan(), c, mainStat(f)) : {};
    }

    // Carried / bonus items of the fighter's class (gearPlan wishes and bonus with carry): their wishes stay.
    function carriedNames(f) {
        const c = wks.classes[f];
        if (!c || !plan().chainsFor) return {};
        const out = {};
        plan().chainsFor(c, mainStat(f)).forEach(function (e) {
            if (e && e.carry) (e.steps || []).forEach(function (st) { out[st.name] = true; });
        });
        return out;
    }

    // The fighter's profile from its last stats report (cached until a new report or worn change).
    const profiles = {}; // fighter -> { key, p }
    function profileOf(f) {
        const st = wks.fighterStats && wks.fighterStats[f];
        const eq = wks.worn[f];
        if (!st || !eq || !wks.classes[f]) return null;
        const slots = {};
        Object.keys(eq).forEach(function (s) {
            const w = eq[s];
            if (w && G.items[w.name]) slots[s] = { name: w.name, level: w.level || 0, stat_type: w.stat || undefined, p: w.p || undefined };
        });
        const key = JSON.stringify([st.at, slots]);
        if (profiles[f] && profiles[f].key === key) return profiles[f].p;
        let p = null;
        try {
            p = evaluation().profile({ ctype: wks.classes[f], level: st.level, slots: slots, stats: st.stats || {}, s: st.s || {} });
        } catch (e) {
            util.log("workshop", "ladder profile for " + f + " failed: " + util.errReason(e), "red");
        }
        profiles[f] = { key: key, p: p };
        return p;
    }

    // Our copies of an item for a fighter: bag + bank, unlocked, not earmarked for another fighter. fixed: copies marked
    // "p" (shiny, cavefound ...) - never worked on, but delivered as they are (the player's Loaded Die test, 2026-11-26:
    // a cavefound die in the bag and the round asked for an Orb of Intelligence).
    function copiesFor(f, name, fixed) {
        const levels = [];
        character.items.forEach(function (it) { if (it && it.name === name && !it.l && !it.p === !fixed) levels.push(it.level || 0); });
        (wks.bankSnapshot ? wks.bankSnapshot.items : []).forEach(function (b) { if (b.name === name && !b.p === !fixed) levels.push(b.level || 0); });
        wks.activeEarmarks().forEach(function (e) {
            if (e.fighter === f || e.name !== name) return;
            const i = levels.indexOf(Math.max.apply(null, levels.filter(function (l) { return l >= e.level; }).concat([-1])));
            if (i !== -1) levels.splice(i, 1);
        });
        return levels;
    }
    function buyable(name) {
        return !!(wks.sellerOf(name) || wks.craftableFromStock(name));
    }

    // The ladder wishes of a fighter (cached for a few seconds: wishList runs many times per round).
    const memo = {}; // fighter -> { at, list }
    const logged = {}; // "fighter|slot" -> "name+level" last logged
    function ladderWishes(f) {
        if (!laddersEnabled()) return [];
        const m = memo[f];
        if (m && Date.now() - m.at < 3000) return m.list;
        const list = [];
        const p = profileOf(f);
        if (p) {
            const ladders = laddersOf(f);
            Object.keys(ladders).forEach(function (s) {
                if (!ladderOn(s)) return;
                let best = null;
                lad.slotsOf(s).forEach(function (cs) {
                    const job = lad.nextRung({ ev: evaluation(), profile: p, slot: cs, rungs: ladders[s].rungs, worn: p.slots[cs] || null,
                        mainStat: mainStat(f), G: G, copies: function (n) { return copiesFor(f, n); },
                        fixed: function (n) { return copiesFor(f, n, true); }, buyable: buyable });
                    if (job && (!best || job.gain > best.gain)) best = Object.assign({ charSlot: cs }, job);
                });
                if (!best) return;
                const w = { name: best.name, level: best.level, ladder: s, gain: Math.round(best.gain * 100) / 100, full: true };
                if (best.stat) w.stat = best.stat;
                list.push(w);
                const k = f + "|" + s, what = best.name + "+" + best.level;
                if (logged[k] !== what) {
                    logged[k] = what;
                    const worn = p.slots[best.charSlot];
                    util.log("workshop", "ladder " + util.shortName(f) + " " + s + ": " + what + " beats " +
                        (worn ? worn.name + "+" + (worn.level || 0) : "nothing") + " (+" + w.gain + " % dps)", "white");
                }
            });
        }
        memo[f] = { at: Date.now(), list: list };
        return list;
    }

    // A fighter's own wish that the ladders replace: an item of a ladder slot that runs, unless the class carries it.
    function replacedByLadder(f, w) {
        if (!laddersEnabled() || w.ladder) return false;
        const s = ladderSlotOfItem(w.name);
        if (!s || !ladderRuns(f, s)) return false;
        return !carriedNames(f)[w.name];
    }

    // Kept as a base for a later ladder step (never sold): the item is on a team fighter's ladder for a running slot, the
    // copy is not above that rung's max, the fighter has not passed a stop rung after it, and (upgrade items) it is
    // among the best copies we need - one per such fighter, plus one to build from.
    function isLadderStock(item) {
        if (!laddersEnabled() || !item || !G.items[item.name]) return false;
        const s = ladderSlotOfItem(item.name);
        if (!s || !ladderOn(s)) return false;
        const lvl = item.level || 0;
        let need = 0;
        ((config.team && config.team.fighters) || []).forEach(function (f) {
            const l = laddersOf(f)[s];
            if (!l) return;
            const at = l.rungs.map(function (r) { return r.name; }).lastIndexOf(item.name);
            if (at === -1 || lvl > l.rungs[at].level) return;
            const eq = wks.worn[f] || {};
            const passed = lad.slotsOf(s).every(function (cs) {
                const w = eq[cs];
                if (!w) return false;
                const wi = l.rungs.map(function (r) { return r.name; }).lastIndexOf(w.name);
                return l.rungs.some(function (r, i) { return r.stop && i > at && i <= wi; });
            });
            if (!passed) need += lad.slotsOf(s).length;
        });
        if (!need) return false;
        if (G.items[item.name].compound) return true;
        const better = wks.unlockedCopies(item.name).filter(function (l) { return l > lvl; }).length;
        return better < need + 1;
    }

    // For a look from the console (BOT_CMD_CTX.workshop.ladderState()): per fighter its stats' age, the profile's
    // residuals and the ladder wishes now.
    function ladderState() {
        const out = { enabled: laddersEnabled(), onSlots: (plan().ladders || {}).onSlots || null, fighters: {} };
        Object.keys(wks.classes).forEach(function (f) {
            const st = wks.fighterStats && wks.fighterStats[f];
            const p = profileOf(f);
            out.fighters[f] = {
                ctype: wks.classes[f], statsAgeS: st ? Math.round((Date.now() - st.at) / 1000) : null,
                res: p ? p.res : null, wishes: ladderWishes(f),
                running: Object.keys(laddersOf(f)).filter(function (s) { return ladderRuns(f, s); }),
            };
        });
        return out;
    }

    Object.assign(wks, {
        ladderState: ladderState,
        laddersEnabled: laddersEnabled,
        ladderOn: ladderOn,
        ladderRuns: ladderRuns,
        ladderSlotOfItem: ladderSlotOfItem,
        ladderWishes: ladderWishes,
        replacedByLadder: replacedByLadder,
        isLadderStock: isLadderStock,
        ladderEvaluation: evaluation,
        ladderProfile: profileOf,
    });
};
