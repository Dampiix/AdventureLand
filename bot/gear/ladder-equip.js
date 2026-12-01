// =====================================================================
// gear/ladder-equip.js - gear plan v3 step 4 (docs/architecture/gear-plan-v3.md 7): the fighter's side of the ladders.
// For a ladder slot that runs (gearPlan.ladders.enabled, the class has a ladder there) the equip pass asks the
// gear evaluation (gear/gear-evaluation.js, the game's own formulas, no target) instead of the guide, the class chains
// and the "better copy" / "empty slot" rules: the bag piece that raises our damage (priest: healing) per second most
// goes on - into the weaker ring / earring of a pair. A stop rung worn (or a later one) is never replaced by anything
// before it, nor by a piece off the ladder. Carried / luck-swap pieces stay off unless they are a rung of our own ladder
// (the priest's Wanderer's pieces); noEquip items stay off.
// Our class wishes for a ladder slot are not sent (the merchant's ladder round decides there); carried ones stay.
// Weapons (v1.240.77, gearPlan.ladders.weapons): the mainhand and a weapon offhand (dual wield) the same way - a weapon
// only into a hand the class may hold it in, no two-hander next to a worn offhand (the game refuses it).
// Part of bot_gear: shares gr with the other parts.
// =====================================================================

const lad = require("./ladders.js");
const createGearEvaluation = require("./gear-evaluation.js");

module.exports = function install(gr, deps) {
    const config = deps.config;
    const util = deps.util;
    const WEARABLE = deps.WEARABLE;
    const plan = function () { return config.gearPlan || {}; };

    let ev = null;
    function evaluation() {
        if (!ev) ev = createGearEvaluation({
            G: G,
            itemProps: function (it, ctype) {
                // The game window's own function first: its clone() takes the game window's G objects (class extras,
                // the Laughing Grimoire - "type not supported" from the CODE frame's copy, 2026-11-27).
                const f = typeof parent !== "undefined" && parent.calculate_item_properties ? parent.calculate_item_properties : calculate_item_properties;
                return f(it, { "class": ctype });
            },
            damageMultiplier: util.damageMultiplier,
        });
        return ev;
    }
    function mainStat() { return (G.classes[character.ctype] || {}).main_stat; }
    function ladders() {
        const out = lad.laddersFor(plan(), character.ctype, mainStat(), character.name);
        const l = plan().ladders;
        if (l && l.weapons === false) { // weapon ladders off: the old weapon rules (books / quivers stay)
            delete out.mainhand;
            if (out.offhand && lad.isWeaponLadder(out.offhand.rungs, G)) delete out.offhand;
        }
        return out;
    }

    // Does the ladder round run for this slot (ladder slot "ring" or character slot "ring1")?
    function ladderRuns(slot) {
        const l = plan().ladders;
        if (!l || !l.enabled || !slot) return false;
        return !!ladders()[lad.ladderSlotOf(slot)];
    }
    // The running ladder slots an item can go to (a weapon: both hands).
    function ladderSlotsOfItem(name) {
        const def = G.items[name], l = plan().ladders;
        if (def && def.type === "weapon" && l && l.weapons === false) return []; // weapon ladders off: the old weapon rules
        return lad.slotsOfItem(def).filter(function (s) { return ladderRuns(s); });
    }
    // May this piece go into this character slot? A weapon only into a hand of our class (dual wield: its offhand types).
    function handOk(item, def, cs) {
        if (def.type !== "weapon") return true;
        const cls = G.classes[character.ctype] || {};
        if (cs === "offhand") return !!(cls.offhand || {})[def.wtype] && !util.isDoublehand(item.name, character.ctype);
        if (cs === "mainhand") return !(util.isDoublehand(item.name, character.ctype) && character.slots && character.slots.offhand);
        return false;
    }
    // A wish of ours (guide or class chain) for a running ladder slot - not sent; carried pieces stay. By item and level:
    // the priest's Wanderer's Shoes are a chain step (+8, the ladder's now) and a luck-swap piece (+0, kept).
    function ladderReplacesWish(w) {
        const ss = ladderSlotsOfItem(w.name);
        if (!ss.length) return false;
        // A carried piece that is no rung of ours (the Lolipops, the Blaster - v1.240.77, weapon ladders): its own wish stays,
        // at any level (carried weapons are wished step by step, gear/wishes.js carryStepLevel).
        const l = ladders();
        const onRung = ss.some(function (s) { return l[s] && l[s].rungs.some(function (r) { return r.name === w.name; }); });
        if (!onRung && gr.isCarry(w.name)) return false;
        const carried = (gr.classChains ? gr.classChains() : []).some(function (steps) {
            return steps && steps.carry && steps.some(function (st) { return st.name === w.name && (st.level || 0) === (w.level || 0); });
        });
        return !carried && !(gr.isCarry(w.name) && !gr.classChains);
    }

    // Our profile now (the live stats; short combat buffs are left out by the evaluation).
    function profileNow() {
        const slots = {};
        Object.keys(character.slots || {}).forEach(function (s) {
            const i = character.slots[s];
            if (i && i.name && s.indexOf("trade") !== 0) slots[s] = { name: i.name, level: i.level || 0, stat_type: i.stat_type, p: i.p };
        });
        const stats = {};
        ["str", "int", "dex", "vit", "for", "attack", "frequency", "crit", "critdamage", "apiercing", "rpiercing", "armor",
            "resistance", "max_hp", "max_mp"].forEach(function (k) { stats[k] = character[k]; });
        return evaluation().profile({ ctype: character.ctype, level: character.level, slots: slots, stats: stats, s: character.s || {} });
    }
    // The rung index of a piece on the slot's ladder (-1: off the ladder) and the last stop rung at or before the worn one.
    function rungOf(rungs, it) {
        let at = -1;
        if (it) rungs.forEach(function (r, i) { if (r.name === it.name) at = i; });
        return at;
    }
    function stopAt(rungs, worn) {
        const w = rungOf(rungs, worn);
        let s = -1;
        for (let i = 0; i <= w; i++) if (rungs[i].stop) s = i;
        return s;
    }

    // The best ladder upgrade in the bag: { num, slot, gain } or null. slotOk: slots the pass may touch.
    function ladderEquip(slotOk) {
        const l = ladders();
        const running = Object.keys(l).filter(function (s) { return ladderRuns(s); });
        if (!running.length) return null;
        let p = null;
        let best = null;
        running.forEach(function (s) {
            const rungs = l[s].rungs;
            lad.slotsOf(s).forEach(function (cs) {
                if (slotOk && !slotOk(cs)) return;
                const worn = character.slots && character.slots[cs];
                const stop = stopAt(rungs, worn);
                character.items.forEach(function (item, num) {
                    const def = item && G.items[item.name];
                    if (!def || !WEARABLE.includes(def.type) || !gr.usable(def) || lad.slotsOfItem(def).indexOf(s) === -1 || !handOk(item, def, cs)) return;
                    if (gr.NO_EQUIP.has(def)) return;
                    // A rung of our own ladder goes on even when a swap set carries it too (the priest's Wanderer's pieces are
                    // rungs and luck-swap pieces); anything else carried or luck-only stays off. minLevel / maxWorn hold for all.
                    if (rungOf(rungs, item) === -1 ? (gr.isCarry(item.name) || gr.equipBlocked(item, cs)) : (gr.belowMin(item) || gr.overMax(item, cs))) return;
                    if (stop !== -1 && rungOf(rungs, item) < stop) return; // never back behind a stop rung (nor off the ladder)
                    if (!p) p = profileNow();
                    const cand = { name: item.name, level: item.level || 0, stat_type: item.stat_type, p: item.p };
                    if (evaluation().compare(p, cs, cand, p.slots[cs] || null) <= 0) return;
                    const slots = Object.assign({}, p.slots);
                    const before = evaluation().value(p, slots).dps;
                    slots[cs] = cand;
                    const gain = before > 0 ? (evaluation().value(p, slots).dps / before - 1) * 100 : 0;
                    if (!best || gain > best.gain) best = { num: num, slot: cs, gain: gain };
                });
            });
        });
        return best;
    }
    // A bag piece the ladder equip would put on now - kept from the merchant until it is on. The supply asks for every
    // bag item: the best piece per ladder slot is worked out once per bag / worn state (and at most every 3 s).
    let wantMemo = { key: "", at: 0, per: {} };
    function ladderWants(item) {
        const ss = item ? ladderSlotsOfItem(item.name) : [];
        if (!ss.length) return false;
        const num = character.items.indexOf(item);
        if (num === -1) return false;
        const key = gr.bagKey() + "|" + JSON.stringify(Object.keys(character.slots || {}).map(function (k) {
            const i = character.slots[k];
            return i ? k + ":" + i.name + ":" + (i.level || 0) : k;
        }));
        if (wantMemo.key !== key || Date.now() - wantMemo.at > 3000) wantMemo = { key: key, at: Date.now(), per: {} };
        return ss.some(function (s) {
            if (!(s in wantMemo.per)) wantMemo.per[s] = ladderEquip(function (cs) { return lad.ladderSlotOf(cs) === s; });
            const up = wantMemo.per[s];
            return !!up && up.num === num;
        });
    }

    // For a look from the console (BOT_CMD_CTX.gear.ladderState()): the running slots, our profile's residuals and what
    // the ladder equip would put on now.
    function ladderState() {
        const l = ladders();
        const up = ladderEquip();
        let res = null;
        try { res = profileNow().res; } catch (e) { res = String(e); }
        return { running: Object.keys(l).filter(ladderRuns), res: res,
            next: up ? { item: character.items[up.num].name + "+" + (character.items[up.num].level || 0), slot: up.slot, gain: up.gain } : null };
    }

    Object.assign(gr, {
        ladderState: ladderState,
        ladderRuns: ladderRuns,
        ladderReplacesWish: ladderReplacesWish,
        ladderEquip: ladderEquip,
        ladderWants: ladderWants,
    });
};
