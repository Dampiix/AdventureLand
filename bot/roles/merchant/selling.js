// =====================================================================
// roles/merchant/selling.js - selling junk to NPCs and restocking the potions the fighters use.
// Part of bot_merchant (module plan, stage 6b): moved verbatim from the old single-file roles/merchant.js. The parts
// share one internal state (mer: pickup requests, trips, the stand, timers) and call each other through mer;
// outside dependencies come in deps (config, util, comms, workshop).
// =====================================================================

const liveSettings = require("../../caracal/live-settings.js");

module.exports = function install(mer, deps) {
    const config = deps.config;
    const util = deps.util;
    const m = config.merchantRole;
    const workshop = deps.workshop;

    // sellList entries: "name" (only +0) or { name, maxLevel, keep } - keep: this many copies (bag + bank) are never
    // sold (v1.240.48: one Ornament Staff stays for the priest's Holiday set). The web app's entries (sellLive, v1.240.90)
    // lie over it.
    function sellRule(name) { return liveSettings.sellRuleOf(m, name); }
    function aboveKeep(name, keep) {
        if (!keep) return true;
        const owned = workshop.ownedCount ? workshop.ownedCount(name) : Infinity;
        return owned > keep;
    }

    // config.merchantRole.sellBuyable: don't store what a shop sells anyway.
    function isBuyableJunk(item) {
        const rule = m.sellBuyable;
        if (!rule || !rule.enabled || !mer.npcSold.has(item.name)) return false;
        const def = G.items[item.name];
        if (!def || rule.exceptTypes.includes(def.type) || m.bank.keep.includes(item.name)) return false;
        return (item.level || 0) <= rule.maxLevel;
    }

    // Pieces a web app gear edit dropped off the plan (v1.240.75): kept 24 h, so a wrong edit can be undone. The store is
    // read at most every 10 s.
    let liveStore = null, liveStoreAt = 0;
    function gearEditProtected(name) {
        if (Date.now() - liveStoreAt > 10000) {
            liveStoreAt = Date.now();
            try { liveStore = get(liveSettings.STORE_KEY); } catch (e) { liveStore = null; }
        }
        return liveSettings.recentlyRemoved(liveStore, name);
    }

    // May this copy leave us - to the NPC, through a stand sell order or into a player's buy order (v1.240.102, repo
    // review 2026-12-03: "never sell", the 24 h gear edit protection, wishes, the ladders' and the gear goals' stock
    // stopped only NPC sales). Not locked, not shiny/titled (an NPC sale may allow a listed title, isSellable).
    function nameBlocked(name) {
        return liveSettings.sellBlocked(m, name) || gearEditProtected(name);
    }
    function mayLeave(item) {
        if (!item || item.l || item.p || nameBlocked(item.name)) return false;
        if (workshop.isReserved(item)) return false;
        if (workshop.isLadderStock && workshop.isLadderStock(item)) return false;
        return !workshop.isGoalStock(item);
    }
    function isSellable(item) { return sellVerdict(item).sell; }
    // The NPC sell decision with the rule that made it (v1.240.110: "/why <item>" names the rule that keeps a copy;
    // isSellable is this, so the answer can't drift from what the merchant does).
    function sellVerdict(item) {
        const no = function (why) { return { sell: false, why: why }; }, yes = function (why) { return { sell: true, why: why }; };
        if (item.l) return no("locked");
        if (liveSettings.sellBlocked(m, item.name)) return no("never sell in the web app, or its sell entry changed in the last 10 min");
        if (gearEditProtected(item.name)) return no("dropped off the gear plan in the web app within 24 h (unprotect lifts it)");
        // Shiny / titled never - unless its sell entry lists that title (v1.240.54: "cavefound" Reed Scythes, Locktooth).
        if (item.p) { const r = sellRule(item.name); if (!r || !r.titles.includes(item.p)) return no("titled (" + item.p + ")"); }
        if (workshop.isReserved(item)) return no("a fighter wishes for it (wish or earmark)");
        if (workshop.isLadderStock && workshop.isLadderStock(item)) return no("ladder stock: a base for a later ladder step");
        if (workshop.fillsEmptySlot(item)) return no("a team fighter has that slot empty"); // before the spares (v1.240.102)
        // A sell entry's keep is a floor for every rule below (v1.240.102: spare armor, joy rings, outgrown copies,
        // potions and shop items went below it).
        const kept = sellRule(item.name);
        if (kept && kept.keep && !aboveKeep(item.name, kept.keep)) return no("its sell entry keeps " + kept.keep);
        if (workshop.isLadderSpare && workshop.isLadderSpare(item)) return yes("ladder armor no fighter needs any more");
        if (workshop.isSpareJoyRing(item)) return yes("spare Ring of Small Joys");
        if (workshop.isGoalStock(item)) return no("gear-goal copy (a worn piece, level 1+)");
        if (workshop.isOutgrownGoalCopy(item)) return yes("shop gear below a finished gear goal");
        const rule = sellRule(item.name);
        if (rule && (item.level || 0) <= rule.maxLevel && aboveKeep(item.name, rule.keep)) return yes("sell list (up to +" + rule.maxLevel + ")");
        // Leftover grace fodder (any level) has done its job.
        if (config.workshop.grace && item.name === config.workshop.grace.fodder) return yes("grace fodder");
        if (isOutgrownPotion(item)) return yes("outgrown potion");
        if (isBuyableJunk(item)) return yes("a shop sells it anyway");
        return no(rule ? "above the sell list's level (up to +" + rule.maxLevel + ")" : "not on the sell list");
    }
    // "/why <item>" (v1.240.110): every copy we hold (bag, bank as last seen), grouped by level and title, with the rule.
    function sellWhy(name) {
        const groups = {};
        const add = function (it, where) {
            if (!it || it.name !== name) return;
            const v = sellVerdict(it);
            const k = "+" + (it.level || 0) + (it.p ? " " + it.p : "") + (it.l ? " locked" : "") + " (" + where + ")";
            const g = groups[k] = groups[k] || { n: 0, v: v };
            g.n += it.q || 1;
        };
        character.items.forEach(function (it) { add(it, "bag"); });
        ((workshop.bankSnapshot && workshop.bankSnapshot()) || { items: [] }).items.forEach(function (it) { add(it, "bank"); });
        const keys = Object.keys(groups);
        const out = keys.length ? keys.map(function (k) { const g = groups[k]; return g.n + "x " + k + ": " + (g.v.sell ? "SOLD - " : "kept - ") + g.v.why; }).join("; ") : "none held";
        util.log("merchant", "why " + name + ": " + out, "yellow");
        return out;
    }

    // How many of this bag stack go (v1.240.66): all of it, but a stack under a sell rule with "keep" (Hot Chocolate: keep
    // 20) only down to the kept count - the whole stack was sold before, keep worked for single items only.
    function sellQuantity(item) {
        const q = item.q || 1;
        const rule = sellRule(item.name);
        if (q <= 1 || !rule || !rule.keep) return q;
        const owned = workshop.ownedCount ? workshop.ownedCount(item.name) : q;
        return Math.max(0, Math.min(q, owned - rule.keep));
    }
    async function sellJunk() {
        let sold = 0;
        for (;;) {
            const index = util.findItemIndex(isSellable);
            if (index === -1) break;
            const item = character.items[index];
            const qty = sellQuantity(item);
            if (qty <= 0) break;
            await sell(index, qty);
            sold++;
        }
        if (sold) util.log("merchant", "sold " + sold + " junk stacks", "green");
    }

    // Fighters ask for their current potion sizes with every pickup (at least every
    // 15 min). A size nobody asked for within an hour is outgrown: no restocking,
    // and our leftovers of it are sold.
    function isWantedPotion(name) {
        return mer.stocked.has(name) && Date.now() - mer.stocked.get(name) < 60 * 60 * 1000;
    }
    function isOutgrownPotion(item) {
        return /^(hpot|mpot)\d+$/.test(item.name) && Date.now() - mer.startedAt > 60 * 60 * 1000 && !isWantedPotion(item.name);
    }

    // Fighters that asked for this potion size within the last hour.
    function userCount(name) {
        const u = mer.users.get(name);
        if (!u) return 0;
        let n = 0;
        u.forEach(function (at) { if (Date.now() - at < 60 * 60 * 1000) n++; });
        return n;
    }

    // With `wanted` (a delivery): buy what this delivery needs. Without (chores):
    // build a stock of potions.target per fighter using the size (max stockPerPotion) –
    // but only while we have stockFromGold, so equipment wishes get the gold first.
    async function restock(wanted) {
        Object.keys(wanted || {}).forEach(function (name) { if (G.items[name] && G.items[name].type === "pot") mer.stocked.set(name, Date.now()); });
        if (!wanted && character.gold < (m.stockFromGold || 0)) return;
        for (const name of mer.stocked.keys()) {
            if (!isWantedPotion(name)) continue; // nobody drinks this size any more
            const target = wanted
                ? (wanted[name] || 0)
                : Math.min(m.stockPerPotion, Math.max(1, userCount(name)) * config.potions.target);
            const missing = target - util.countItem(name);
            if (missing <= 0) continue;
            const price = G.items[name].g;
            const affordable = Math.floor(Math.max(0, character.gold - util.goldAmount(m.goldReserve)) / price);
            const amount = Math.min(missing, affordable);
            if (amount <= 0) {
                if (Date.now() - (mer.poorLogged[name] || 0) > 10 * 60 * 1000) {
                    mer.poorLogged[name] = Date.now();
                    util.log("merchant", "not enough gold above the reserve for " + name + " - fighters buy their own", "orange");
                }
                continue;
            }
            if (character.esize < 1 && util.countItem(name) === 0) {
                util.log("merchant", "bag full - cannot buy " + name, "red");
                continue;
            }
            await buy(name, amount);
            util.log("merchant", "bought " + amount + " " + name, "green");
        }
    }

    Object.assign(mer, {
        sellRule: sellRule,
        nameBlocked: nameBlocked,
        mayLeave: mayLeave,
        isBuyableJunk: isBuyableJunk,
        isSellable: isSellable,
        sellVerdict: sellVerdict,
        sellWhy: sellWhy,
        sellQuantity: sellQuantity,
        sellJunk: sellJunk,
        isWantedPotion: isWantedPotion,
        isOutgrownPotion: isOutgrownPotion,
        userCount: userCount,
        restock: restock,
    });
};
