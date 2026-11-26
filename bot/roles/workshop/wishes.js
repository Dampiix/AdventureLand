// =====================================================================
// roles/workshop/wishes.js - the fighters' wishes and deliveries: wish list, delivered marks, earmarks, delivery, the merchant's own wishes, shortage notes (the drop report: material-goals.js reportDrops).
// Part of bot_workshop (module plan, stage 6): moved verbatim from the old single-file roles/workshop.js. The parts
// share one internal state (wks: wishes, bank snapshot, budgets, blocks, caches) and call each other through wks;
// outside dependencies come in deps (config, util, comms).
// =====================================================================

module.exports = function install(wks, deps) {
    const config = deps.config;
    const util = deps.util;
    const cfg = config.workshop;

    function loadDelivered() {
        try { return get(wks.DELIVERED_KEY) || {}; } catch (e) { return {}; }
    }
    function deliveredKey(fighter, w) {
        return fighter + ":" + w.name + ":" + (w.level || 0) + ":" + (w.stat || "");
    }
    function markDelivered(fighter, w) {
        wks.delivered[deliveredKey(fighter, w)] = Date.now();
        try { set(wks.DELIVERED_KEY, wks.delivered); } catch (e) { /* storage unavailable – only this session remembers */ }
    }
    // A ladder wish (gear plan v3) comes from what the fighter wears now: after a delivery it waits only until the fighter
    // reported the piece on (it reports right after each equip) - the 6 h pause held back a Loaded Die the player had
    // taken off for a test (2026-11-26, delivered 3 h before).
    function recentlyDelivered(fighter, w) {
        const ms = w && w.ladder ? (cfg.ladderRedeliverAfterMs || 15 * 60 * 1000) : cfg.redeliverAfterMs;
        return Date.now() - (wks.delivered[deliveredKey(fighter, w)] || 0) < ms;
    }

    function key(fighter, w) { return fighter + ":" + w.name + ":" + w.level; }

    // Guide wishes plus fixed wishes from config.workshop.wishes, minus recent deliveries.
    function wishList(fighter) {
        // Weapon wishes only of the types our gear plan names for the class (plus worn ones):
        // the guide wished a Ghastly Battle Axe +5 for the dual-wielding warrior and a 1M buy
        // order went up (player decision 2026-11-20: plans change through our list, not the guide).
        const used = wks.usedWeaponTypes(fighter, wks.fighterClass(fighter));
        const list = (wks.wishes[fighter] || []).filter(function (w) {
            const def = G.items[w.name];
            if (wks.replacedByLadder(fighter, w)) return false; // gear plan v3: the ladder round decides this slot
            return !used || !def || def.type !== "weapon" || !!used[def.wtype];
        });
        wks.ladderWishes(fighter).forEach(function (w) { list.push(w); });
        ((cfg.wishes || {})[fighter] || []).forEach(function (w) {
            if (G.items[w.name] && !list.some(function (x) { return x.name === w.name && x.level >= w.level; })) list.push(w);
        });
        return list.map(function (w) { return w.ladder ? w : wks.withMainStat(fighter, w); })
            // Rings and earrings come in pairs: the second copy is not held back by the
            // 6 h redelivery pause (player decision 2026-11-17).
            .filter(function (w) {
                const t = G.items[w.name] && G.items[w.name].type;
                return t === "ring" || t === "earring" || (w.count || 1) > 1 || !recentlyDelivered(fighter, w);
            });
    }
    function saveEarmarks() {
        try { set(wks.EARMARK_KEY, wks.earmarks); } catch (e) { /* storage unavailable */ }
    }
    function activeEarmarks() {
        const now = Date.now();
        return Object.keys(wks.earmarks).filter(function (k) {
            if (now - wks.earmarks[k].at < wks.EARMARK_MS && config.characters[wks.earmarks[k].fighter]) return true;
            delete wks.earmarks[k];
            return false;
        }).map(function (k) { return wks.earmarks[k]; });
    }
    function earmark(fighter, name, level, stat) {
        const k = fighter + "|" + name;
        if (wks.earmarks[k] && wks.earmarks[k].level >= level && (wks.earmarks[k].stat || null) === (stat || null)) return;
        wks.earmarks[k] = { fighter: fighter, name: name, level: level, stat: stat || null, at: Date.now() };
        saveEarmarks();
    }

    // A bag copy that fulfils a wish/earmark: at least `level`, with the wished stat
    // (str/int/dex scroll) if one is asked for. Smallest such level first.
    // A copy whose stat another fighter wishes for is that fighter's: re-scrolling it ping-ponged
    // one pair of pants between STR (warrior) and INT (priest) at 8k a scroll (2026-11-19).
    function statReserved(stat, name, fighter) {
        if (!stat) return false;
        return wks.allFighters().some(function (f) {
            return f !== fighter && wishList(f).some(function (w) { return w.name === name && w.stat === stat; });
        });
    }
    // Restat candidate for a wish: no stat yet, or a stat nobody else wishes on this item.
    function restatOk(it, w, fighter) {
        return it.stat_type !== w.stat && !statReserved(it.stat_type, it.name, fighter);
    }

    // The copy a wish gets: the BEST that fits (player decision 2026-11-21) - weapons, chain pieces and
    // jewelry alike: a fighter wearing a +1 ring and wishing +2 gets our +3 at once instead of the +2 now and
    // the +3 on the next round (two Swords of the Dead +5/+6, a Staff of the Dead +6/+7 ...). Was: the
    // lowest that fits. The wish level only stops further upgrading once a copy reaches it.
    function wishIndex(w, level) {
        let best = -1;
        character.items.forEach(function (item, i) {
            if (!item || item.name !== w.name || (item.level || 0) < level) return;
            if (w.stat && item.stat_type !== w.stat) return;
            if (best === -1 || (item.level || 0) > (character.items[best].level || 0)) best = i;
        });
        return best;
    }

    // Items reserved for a fighter must not be sold or banked.
    // Every ingredient of a recipe in stock (bag + bank) - crafting from what we hold, never a
    // reason to send the team farming (gearPlan.craftFromStock, player decision 2026-11-19).
    function craftableFromStock(name) {
        const r = G.craft[name];
        if (!r || !((config.gearPlan || {}).craftFromStock || []).includes(name)) return false;
        return r.items.every(function (it) { return wks.ingredientCount(it[1], 0) >= it[0]; });
    }
    function isReserved(item) {
        if (activeEarmarks().some(function (e) { return e.name === item.name && (item.level || 0) >= e.level; })) return true;
        return wks.allFighters().some(function (f) {
            return wishList(f).some(function (w) { return w.name === item.name; });
        });
    }

    // ---- delivery -------------------------------------------------------

    // A copy of name at level or higher in the bag or the bank.
    function copyAtLeast(name, level) {
        if (character.items.some(function (it) { return it && it.name === name && (it.level || 0) >= level; })) return true;
        return !!(wks.bankSnapshot && wks.bankSnapshot.items.some(function (b) { return b.name === name && b.level >= level; }));
    }

    // Wishes we can fulfil from the bag now, plus earmarked items waiting in the bag.
    function readyFor(fighter) {
        const list = wishList(fighter).filter(function (w) { return wishIndex(w, wks.targetLevel(fighter, w)) !== -1; });
        activeEarmarks().forEach(function (e) {
            if (e.fighter !== fighter || list.some(function (w) { return w.name === e.name; })) return;
            if (wishIndex(e, e.level) !== -1) list.push({ name: e.name, level: e.level, stat: e.stat || null });
        });
        return list;
    }

    // An item with a stat slot that still lacks the fighter's main stat stays here until statBeforeDelivery put it on.
    function lacksMainStat(fighter, item) {
        if ((cfg.statOnDelivery || {}).enabled === false) return false;
        const def = item && G.items[item.name];
        const main = wks.classes[fighter] && G.classes[wks.classes[fighter]] && G.classes[wks.classes[fighter]].main_stat;
        return !!(def && def.stat && main && item.stat_type !== main);
    }
    async function handOver(fighter) {
        for (const w of readyFor(fighter)) {
            const index = wishIndex(w, wks.targetLevel(fighter, w));
            if (index === -1) continue;
            const item = character.items[index];
            if (lacksMainStat(fighter, item)) continue;
            await send_item(fighter, index, 1);
            util.log("workshop", "delivered " + item.name + " +" + (item.level || 0) + " to " + fighter, "green");
            markDelivered(fighter, w);
            if (G.items[item.name]) wks.filledAt[fighter + "|" + G.items[item.name].type] = Date.now();
            if (wks.earmarks[fighter + "|" + w.name]) delete wks.earmarks[fighter + "|" + w.name];
            else delete wks.earmarks[fighter + "|" + w.name + "|2"]; // the second copy of a weapon pair
            saveEarmarks();
            wks.wishes[fighter] = (wks.wishes[fighter] || []).filter(function (x) { return x !== w; });
        }
        // Finished gear-goal copies (indexes stay valid: sending only empties a slot).
        for (const a of wks.goalReadyFor(fighter)) {
            const item = character.items[a.index];
            if (!item || item.name !== a.need.name || lacksMainStat(fighter, item)) continue;
            await send_item(fighter, a.index, 1);
            wks.goalSentAt[fighter + ":" + a.need.slot] = Date.now();
            util.log("workshop", "delivered " + item.name + " +" + (item.level || 0) + " to " + fighter + " (gear goal)", "green");
        }
    }
    function saveShortages() {
        try { set(wks.SHORT_KEY, wks.shortages); } catch (e) { /* storage unavailable */ }
    }

    // ---- the merchant's own wishes (config.merchantRole.ownWishes) --------------------
    function ownHas(name) {
        if (Object.values(character.slots || {}).some(function (s) { return s && s.name === name; })) return true;
        if (character.items.some(function (i) { return i && i.name === name; })) return true;
        return !!(wks.bankSnapshot && wks.bankSnapshot.items.some(function (b) { return b.name === name; }));
    }
    function isOwnWish(name) {
        return (config.merchantRole.ownWishes || []).some(function (w) { return w.name === name; });
    }
    // One missing own wish per round: bought, crafted, or its missing drop ingredient is
    // reported as a shortage (the drop system sends a fighter for it). Returns true if done.
    async function workOwnWishes() {
        const now = Date.now();
        for (const w of config.merchantRole.ownWishes || []) {
            const def = G.items[w.name];
            if (!def || ownHas(w.name)) continue;
            const k = "_own:" + w.name;
            if (wks.blockedUntil[k] > now) continue;
            if (character.esize < 2) return false;
            try {
                const seller = wks.sellerOf(w.name);
                if (seller) {
                    if (!wks.canSpend(k, def.g)) throw { reason: "budget" };
                    util.status("buy " + w.name, "orange");
                    await wks.goTo(seller);
                    await buy(w.name, 1);
                    wks.pay(k, def.g);
                    util.log("workshop", "bought my own " + def.name + " for " + def.g, "green");
                    return true;
                }
                if (wks.crafterOf(w.name)) {
                    util.status("craft " + w.name, "orange");
                    const r = await wks.craftItem(k, w.name);
                    if (r.ok) return true;
                    util.log("workshop", "can't craft my " + def.name + " yet - missing " +
                        r.missing.map(function (m) { return (m.need - m.have) + "x " + m.name; }).join(", "), "orange");
                    r.missing.forEach(function (m) { noteIngredientShortage(m.name, m.level, m.need, w.name); });
                } else {
                    noteShortage(w.name, 0);
                }
                wks.blockedUntil[k] = now + cfg.giveUpForMs;
            } catch (e) {
                util.log("workshop", "my " + w.name + ": " + util.errReason(e), "orange");
                wks.blockedUntil[k] = now + wks.pauseAfter(k, util.errReason(e));
            }
        }
        return false;
    }

    function noteShortage(name, level) {
        wks.shortages[name] = { level: level, at: Date.now() };
        saveShortages();
    }

    // A craft ingredient we lack: `need` in total, for the wished item `forItem`.
    function noteIngredientShortage(name, level, need, forItem) {
        wks.shortages[name] = { level: level, at: Date.now(), need: need, forItem: forItem };
        saveShortages();
    }

    Object.assign(wks, {
        loadDelivered: loadDelivered,
        deliveredKey: deliveredKey,
        markDelivered: markDelivered,
        recentlyDelivered: recentlyDelivered,
        key: key,
        wishList: wishList,
        saveEarmarks: saveEarmarks,
        activeEarmarks: activeEarmarks,
        earmark: earmark,
        statReserved: statReserved,
        restatOk: restatOk,
        wishIndex: wishIndex,
        craftableFromStock: craftableFromStock,
        isReserved: isReserved,
        copyAtLeast: copyAtLeast,
        readyFor: readyFor,
        lacksMainStat: lacksMainStat,
        handOver: handOver,
        saveShortages: saveShortages,
        ownHas: ownHas,
        isOwnWish: isOwnWish,
        workOwnWishes: workOwnWishes,
        noteShortage: noteShortage,
        noteIngredientShortage: noteIngredientShortage,
    });
};
