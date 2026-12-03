// =====================================================================
// roles/workshop/ladders.js - gear plan v3 (docs/architecture/gear-plan-v3.md, step 3): the merchant's ladder round.
// Per fighter and ladder slot the next improvement (gear/ladders.js nextRung: from the back of the class's ladder, the
// first rung that beats what the fighter wears now - gear/gear-evaluation.js, the game's own formulas, no target) becomes
// one wish { name, level, stat, ladder: slot, gain, full }. It runs through the usual wish pipeline (wishList: develop,
// budget, earmarks, Ponty, delivery); the fighter's own wishes for that slot are dropped, carried / bonus items stay.
// Switch: gearPlan.ladders.enabled (a kill switch since step 6: the old chains / armor goals are gone).
// Kept for the ladders: copies of an item on a team fighter's ladder up to the rung's max (bases for later steps) - not
// past a stop rung the fighter already wears, upgrade items only as many as fighters need it (+1 to build from).
// The fighter sends its stats with the wishes (gear/wishes.js); without them its ladder slots wait.
// Weapons (v1.240.77, gearPlan.ladders.weapons): the mainhand ladder and a weapon ladder in the offhand (dual wield) run
// like the armor - one weapon wish per fighter at a time (the hand that gains most); weapons made from a material are
// skipped here (the material goals build them, from the same ladders); weapon copies keep their old sell rules.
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
            // The game window's own function (2026-11-27): an item with class extras (the Laughing Grimoire) is cloned by
            // calculate_item_properties, and the CODE frame's copy of clone() rejects the game window's G objects ("type
            // not supported") - the merchant's work rounds all failed.
            itemProps: function (it, ctype) {
                const f = typeof parent !== "undefined" && parent.calculate_item_properties ? parent.calculate_item_properties : calculate_item_properties;
                return f(it, { "class": ctype });
            },
            damageMultiplier: util.damageMultiplier,
        });
        return ev;
    }

    function laddersEnabled() { return !!(plan().ladders && plan().ladders.enabled); }
    function weaponsOn() { return laddersEnabled() && plan().ladders.weapons !== false; }
    // Does the ladder round run for this ladder slot (helmet, ring, ...) or character slot (ring1)?
    function ladderOn(slot) {
        if (!laddersEnabled() || !slot) return false;
        if (lad.ladderSlotOf(slot) === "mainhand" && !weaponsOn()) return false;
        return !!(plan().ladders.slots || {})[lad.ladderSlotOf(slot)];
    }
    // Does the ladder round run for this fighter's slot (its class has a ladder there and the slot is on)?
    function ladderRuns(f, slot) {
        return ladderOn(slot) && !!laddersOf(f)[lad.ladderSlotOf(slot)];
    }
    // The running ladder slots an item belongs to (offhand pieces: quiver, source, shield ...; a weapon both hands).
    function ladderSlotsOfItem(name) {
        const def = G.items[name];
        if (def && def.type === "weapon" && !weaponsOn()) return []; // weapon ladders off: weapons keep the old rules
        return lad.slotsOfItem(def).filter(function (s) { return ladderOn(s); });
    }
    // The first of them (older callers).
    function ladderSlotOfItem(name) { return ladderSlotsOfItem(name)[0] || null; }
    // A fighter's weapon ladder in this hand: its rungs, or null (none, weapons off, or the offhand holds no weapons -
    // the priest's books, the ranger's quivers). The old weapon planners leave such a hand alone.
    function weaponLadder(f, slot) {
        if (!weaponsOn() || !ladderOn(slot)) return null;
        const l = laddersOf(f)[slot];
        return l && lad.isWeaponLadder(l.rungs, G) ? l.rungs : null;
    }
    function mainStat(f) {
        const c = wks.classes[f];
        return c && G.classes[c] ? G.classes[c].main_stat : null;
    }
    function laddersOf(f) {
        const c = wks.classes[f];
        if (!c || !G.classes[c]) return {};
        const out = lad.laddersFor(plan(), c, mainStat(f), f);
        if (!weaponsOn()) { // weapon ladders off: the old weapon system (an offhand of books / quivers stays)
            delete out.mainhand;
            if (out.offhand && lad.isWeaponLadder(out.offhand.rungs, G)) delete out.offhand;
        }
        return out;
    }

    // Carried items of the fighter (its swap sets, gearPlan.chainsFor): their wishes stay.
    function carriedNames(f) {
        const c = wks.classes[f];
        if (!c || !plan().chainsFor) return {};
        const out = {};
        plan().chainsFor(c, mainStat(f), f).forEach(function (e) {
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
    // A base we can get without a drop: the NPC shop, or a craft whose ingredients we can get (player decision
    // 2026-11-27: everything craftable is crafted - the wish's develop crafts it, as before the ladders). Not a box
    // (2026-11-26: an armor box is no base - what comes out is chance); a Rugged piece we hold no copy of is hunted.
    function buyable(name) {
        return !!(wks.sellerOf(name) || craftReady(name).ready);
    }
    // A recipe we can craft now (crafting.js craftItem's own rules): every ingredient held (stack quantity, or a copy at
    // its level), an NPC-sold +0 ingredient (bought on the way), or a leveled one we can build from a lower copy (the
    // Scribe Orb's Book of Knowledge +3). missing: what we can only farm or find - for the farm list. A material kept for
    // a higher priority (materialHold: fire weapons first, workshop.materialOrder) is not ready either.
    function craftReady(name) {
        const recipe = G.craft && G.craft[name];
        if (!recipe || !wks.crafterOf || !wks.crafterOf(name)) return { ready: false, missing: [], recipe: false };
        // An ingredient on the hold list (v1.240.94): no craft - and nothing to farm for it.
        const listed = wks.heldIngredient && wks.heldIngredient(name);
        if (listed) return { ready: false, missing: [], recipe: true, hold: listed + " is on the hold list" };
        const missing = [];
        (recipe.items || []).forEach(function (it) {
            const q = it[0], ing = it[1], level = it[2] || 0;
            if (wks.ingredientCount(ing, level) >= q) return;
            if (level === 0 && wks.sellerOf(ing)) return;
            if (wks.ingredientBuildable && wks.ingredientBuildable(ing, level)) return;
            missing.push({ name: ing, level: level, need: q, have: wks.ingredientCount(ing, level) });
        });
        if (missing.length) return { ready: false, missing: missing, recipe: true };
        let hold = null;
        try { hold = wks.materialHold ? wks.materialHold(name, recipe) : null; } catch (e) { hold = null; }
        return { ready: !hold, missing: [], recipe: true, hold: hold };
    }

    // The ladder wishes of a fighter (cached for a few seconds: wishList runs many times per round), and its hunts:
    // better rungs we cannot build yet - looked for at Ponty, on players' stands and with buy orders, drops noted for the
    // farm list (player decision 2026-11-26, the warrior's Rugged / Heavy helmet example). Every such rung, in parallel.
    const memo = {}; // fighter -> { at, list, hunts }
    const logged = {}; // "fighter|slot" -> "name+level" last logged
    const huntLogged = {}; // fighter -> hunts last logged
    function ladderWishes(f) { return ladderRound(f).list; }
    function ladderHunts(f) { return ladderRound(f).hunts; }
    function ladderRound(f) {
        if (!laddersEnabled()) return { list: [], hunts: [] };
        const m = memo[f];
        if (m && Date.now() - m.at < 3000) return m;
        // While this round runs, a nested wishList (materialHold asks every fighter's wishes) gets the last result or
        // nothing - never this round again (it would loop).
        memo[f] = m ? Object.assign({}, m, { at: Date.now() }) : { at: Date.now(), list: [], hunts: [] };
        const list = [], hunts = [];
        const p = profileOf(f);
        // Weapons made from a material (fire, of the Dead): the material goals build them from the same ladders.
        const material = weaponsOn() && wks.materialItems ? wks.materialItems() : [];
        const skipFor = function (s) { return s === "mainhand" || s === "offhand" ? function (n) { return material.indexOf(n) !== -1; } : null; };
        if (p) {
            const ladders = laddersOf(f);
            Object.keys(ladders).forEach(function (s) {
                if (!ladderOn(s)) return;
                try { slotRound(s); } catch (e) {
                    // One slot's trouble (an item the evaluation can't read) never stops the merchant's work round.
                    const k = f + "|" + s + "|err";
                    if (logged[k] !== util.errReason(e)) { logged[k] = util.errReason(e); util.log("workshop", "ladder " + util.shortName(f) + " " + s + " skipped: " + util.errReason(e), "red"); }
                }
            });
            function slotRound(s) {
                let best = null;
                const slotHunts = {};
                lad.slotsOf(s).forEach(function (cs) {
                    const h = [];
                    const job = lad.nextRung({ ev: evaluation(), profile: p, slot: cs, rungs: ladders[s].rungs, worn: p.slots[cs] || null,
                        mainStat: mainStat(f), G: G, copies: function (n) { return copiesFor(f, n); },
                        fixed: function (n) { return copiesFor(f, n, true); }, buyable: buyable, hunts: h, skip: skipFor(s) });
                    if (job && (!best || job.gain > best.gain)) best = Object.assign({ charSlot: cs }, job);
                    // a pair: one hunt per item, the highest level either slot asks for
                    h.forEach(function (x) { if (!slotHunts[x.name] || x.level > slotHunts[x.name].level) slotHunts[x.name] = x; });
                });
                Object.keys(slotHunts).forEach(function (n) {
                    const x = slotHunts[n];
                    hunts.push({ name: x.name, level: x.level, stat: x.stat, ladder: s, gain: Math.round(x.gain * 100) / 100 });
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
            }
        }
        // Dual wield: one weapon wish at a time - the hand that gains most (the next round does the other one).
        const hands = list.filter(function (w) { return (w.ladder === "mainhand" || w.ladder === "offhand") && G.items[w.name] && G.items[w.name].type === "weapon"; });
        if (hands.length > 1) {
            const keep = hands.reduce(function (a, b) { return b.gain > a.gain ? b : a; });
            hands.forEach(function (w) { if (w !== keep) list.splice(list.indexOf(w), 1); });
        }
        const hk = hunts.map(function (x) { return x.name + "+" + x.level; }).join(", ");
        if (huntLogged[f] !== hk) {
            huntLogged[f] = hk;
            if (hk) util.log("workshop", "ladder " + util.shortName(f) + " looking for: " + hk, "white");
            // Drops we can only farm go on the farm list (as a failed wish did before the ladders) - for fighters playing now;
            // a craft's missing ingredients too (2026-11-27: magical feathers for Winged Boots, bat wings for the Scribe Orb ...).
            if (wks.fighters && wks.fighters().indexOf(f) !== -1) hunts.forEach(function (x) {
                const cr = craftReady(x.name);
                if (cr.recipe) {
                    cr.missing.forEach(function (mi) { wks.noteIngredientShortage(mi.name, mi.level, mi.need, x.name); });
                    return;
                }
                if (!wks.sellerOf(x.name) && !(wks.tokenOffer && wks.tokenOffer(x.name)) && !(wks.heldBoxFor && wks.heldBoxFor(x.name))) wks.noteShortage(x.name, 0);
            });
        }
        memo[f] = { at: Date.now(), list: list, hunts: hunts };
        return memo[f];
    }

    // Ponty and buy orders for a ladder item (player decision 2026-11-26): an item on a running ladder of a team fighter,
    // and how many base copies below its target we keep - one per fighter slot that needs it, plus one (upgrade items;
    // compound items need three of a level and keep their own rule).
    function isLadderItem(name) {
        return ladderSlotsOfItem(name).some(function (s) {
            return ((config.team && config.team.fighters) || []).some(function (f) {
                const l = laddersOf(f)[s];
                return !!l && l.rungs.some(function (r) { return r.name === name; });
            });
        });
    }
    function ladderBaseLimit(name) {
        const ss = ladderSlotsOfItem(name);
        if (!ss.length || !G.items[name] || G.items[name].compound) return Infinity;
        const need = ss.reduce(function (n, s) { return n + ladderNeed(name, 0, s); }, 0);
        return need ? need + 1 : 0;
    }

    // A fighter's own wish that the ladders replace: an item of a ladder slot that runs, unless the class carries it.
    function replacedByLadder(f, w) {
        if (!laddersEnabled() || w.ladder) return false;
        if (!ladderSlotsOfItem(w.name).some(function (s) { return ladderRuns(f, s); })) return false;
        return !carriedNames(f)[w.name];
    }

    // Kept as a base for a later ladder step (never sold): the item is on a team fighter's ladder, the fighter has not
    // passed a stop rung after it, and (upgrade items) the copy is among the best we need - one per such fighter slot,
    // plus one to build from. A copy above the rung's max is kept too: it is delivered as it is.
    function isLadderStock(item) {
        if (!laddersEnabled() || !item || !G.items[item.name]) return false;
        const ss = ladderSlotsOfItem(item.name);
        if (!ss.length) return false;
        const lvl = item.level || 0;
        const need = ss.reduce(function (n, s) { return n + ladderNeed(item.name, lvl, s); }, 0);
        if (!need) return false;
        if (G.items[item.name].compound) return true;
        // The best need + 1 copies - equal levels count one by one (2026-11-26: seven Wanderer's Attire +0 were all kept).
        const levels = wks.unlockedCopies(item.name);
        const better = levels.filter(function (l) { return l > lvl; }).length;
        if (better >= need + 1) return false;
        const equal = levels.filter(function (l) { return l === lvl; }).length;
        if (better + equal <= need + 1) return true;
        return better + equalRank(item) < need + 1;
    }
    // This copy's place among our copies of the same item and level: the bag first (in bag order), then the bank.
    function equalRank(item) {
        const lvl = item.level || 0;
        const same = function (x) { return x && x.name === item.name && (x.level || 0) === lvl && !x.l && !x.p; };
        const bag = character.items.filter(same);
        const i = bag.indexOf(item);
        if (i !== -1) return i;
        const bank = (wks.bankSnapshot ? wks.bankSnapshot.items : []).filter(same);
        const j = bank.indexOf(item);
        return bag.length + (j === -1 ? bank.length : j);
    }
    // Fighter slots this item can still bring further (player decision 2026-11-26): the slot holds an earlier rung (or
    // nothing, or a piece off the ladder), or this item below its rung's max, or a later rung below its max with no stop
    // rung in between (the leapfrog: a shop helmet +7 back from the warrior is the base of the next step over Rugged +7).
    // A fighter wearing it at the max (the priest's Wanderer's pieces +8), a later rung at its max or a stop rung after it
    // needs no more copies.
    function ladderNeed(name, lvl, s) {
        let need = 0;
        ((config.team && config.team.fighters) || []).forEach(function (f) {
            const l = laddersOf(f)[s];
            if (!l) return;
            const names = l.rungs.map(function (r) { return r.name; });
            const at = names.lastIndexOf(name);
            if (at === -1) return;
            const eq = wks.worn[f] || {};
            lad.slotsOf(s).forEach(function (cs) {
                const w = eq[cs];
                const wi = w ? names.lastIndexOf(w.name) : -1;
                if (wi === at) { if ((w.level || 0) < l.rungs[at].level) need++; return; }
                if (wi > at) { // a later rung worn: still a base while that one can go up and no stop rung is passed
                    const stopped = l.rungs.some(function (r, i) { return r.stop && i > at && i <= wi; });
                    if (!stopped && (w.level || 0) < l.rungs[wi].level) need++;
                    return;
                }
                need++;              // an earlier rung, nothing, or a piece off the ladder
            });
        });
        return need;
    }

    // For a look from the console (BOT_CMD_CTX.workshop.ladderState()): per fighter its stats' age, the profile's
    // residuals and the ladder wishes now.
    function ladderState() {
        const out = { enabled: laddersEnabled(), fighters: {} };
        Object.keys(wks.classes).forEach(function (f) {
            const st = wks.fighterStats && wks.fighterStats[f];
            const p = profileOf(f);
            out.fighters[f] = {
                ctype: wks.classes[f], statsAgeS: st ? Math.round((Date.now() - st.at) / 1000) : null,
                res: p ? p.res : null, wishes: ladderWishes(f), hunts: ladderHunts(f),
                running: Object.keys(laddersOf(f)).filter(function (s) { return ladderRuns(f, s); }),
            };
        });
        return out;
    }

    // Armor on a ladder that no fighter needs any more (gear plan v3 step 6 - replaces the old orphan-stat, done-box-armor
    // and outgrown-goal rules): an upgrade item on some team fighter's ladder that is not ladder stock. Jewelry (compound
    // items) keeps its own rules (auto-compound, sellTo).
    function isLadderSpare(item) {
        if (!laddersEnabled() || !item || !G.items[item.name] || G.items[item.name].compound) return false;
        // Weapons keep their old sell rules (v1.240.77): fire copies are parked for a Primling, swords of the Dead never go.
        if (G.items[item.name].type === "weapon") return false;
        const ss = ladderSlotsOfItem(item.name);
        if (!ss.length) return false;
        const onLadder = ss.some(function (s) { return ((config.team && config.team.fighters) || []).some(function (f) {
            const l = laddersOf(f)[s];
            return !!l && l.rungs.some(function (r) { return r.name === item.name; });
        }); });
        return onLadder && !isLadderStock(item);
    }

    Object.assign(wks, {
        ladderState: ladderState,
        isLadderSpare: isLadderSpare,
        laddersEnabled: laddersEnabled,
        ladderOn: ladderOn,
        ladderRuns: ladderRuns,
        ladderSlotOfItem: ladderSlotOfItem,
        ladderSlotsOfItem: ladderSlotsOfItem,
        weaponLadder: weaponLadder,
        weaponsOn: weaponsOn,
        laddersOf: laddersOf,
        ladderWishes: ladderWishes,
        ladderHunts: ladderHunts,
        ladderCraftReady: craftReady,
        isLadderItem: isLadderItem,
        ladderBaseLimit: ladderBaseLimit,
        replacedByLadder: replacedByLadder,
        isLadderStock: isLadderStock,
        ladderEvaluation: evaluation,
        ladderProfile: profileOf,
    });
};
