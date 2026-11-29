// =====================================================================
// roles/workshop/savings.js - the savings pot (upgrade strategy R5, docs/architecture/upgrade-strategy.md).
// Player decisions 2026-11-27/28: pot money (gear + ladder share of the income) that is still unspent after 24 h moves
// into the savings pot instead of dropping out of the pots' sliding window. Spends and consumables use the oldest pot
// money first (FIFO). Only the leftovers feed it (not the unassigned income share), it has no cap, and it pays only
// single purchases a day's gear pot can never pay (today: the Legendary scroll at Crun) - first come, first served.
// The reserve never exceeds the merchant's real gold (the player may spend by hand).
// =====================================================================

module.exports = function install(wks, deps) {
    const config = deps.config;
    const util = deps.util;
    const cfg = config.workshop;
    const SAVINGS = "savings"; // spend key in wks.income.spends: neither gear pot nor consumables
    const CLAIM_MS = 6 * 60 * 60 * 1000; // a waiting purchase not asked for again within 6 h has gone away

    function storageKey() { return "workshop_savings:" + character.name; }
    function load() {
        let s = null;
        try { s = get(storageKey()); } catch (e) { /* storage unavailable */ }
        if (!s || typeof s.balance !== "number" || !Array.isArray(s.packets)) s = { balance: 0, packets: [], claims: [], since: Date.now() };
        if (!Array.isArray(s.claims)) s.claims = [];
        return s;
    }
    function save() { try { set(storageKey(), wks.savings); } catch (e) { /* storage unavailable */ } }
    // The pots' share of the income: the gear pot plus the ladder pot.
    function potShare() {
        return ((cfg.gearGoals.budget && cfg.gearGoals.budget.incomeShare) || 0) + ((cfg.bruteForce && cfg.bruteForce.incomeShare) || 0);
    }
    // What the gear pot gets in a day: its share of the last 24 h income (scaled up while less than 24 h are booked).
    function dayCapacity() {
        const gb = wks.goalBudget();
        const share = (cfg.gearGoals.budget && cfg.gearGoals.budget.incomeShare) || 0;
        const hours = Math.max(1, gb.hours || 0);
        // A running player extra (gearGoals.budget.extra) is part of what the gear pot can pay in this day (v1.240.14):
        // with 50M granted, a 9M Rare compound scroll is no savings-pot purchase.
        const ex = cfg.gearGoals.budget && cfg.gearGoals.budget.extra;
        const extra = ex && ex.amount && Date.now() < Date.parse(ex.until) ? ex.amount : 0;
        return gb.earned * share * (hours < 24 ? 24 / hours : 1) + extra;
    }
    // Only with a known income: right after a pot reset (nothing booked yet) every purchase just waits for its pot.
    function isBig(amount) { const cap = dayCapacity(); return cap > 0 && amount > cap; }

    // Book the gold flow since the last call: new income becomes pot packets, pot spends and the pots' part of the
    // consumables take the oldest packets, packets older than 24 h move into the savings pot.
    function tick() {
        const s = wks.savings, now = Date.now(), inc = wks.income;
        const share = potShare();
        let dIn = 0, dOut = 0, allSpends = 0, potSpends = 0;
        (inc.flow || []).forEach(function (b) {
            const din = (b.in || 0) - (b.svIn || 0);
            if (din > 0) { s.packets.push({ t: b.t, a: din * share }); dIn += din; } // dated by its 10-min bucket
            dOut += (b.out || 0) - (b.svOut || 0);
            b.svIn = b.in || 0;
            b.svOut = b.out || 0;
        });
        s.packets.sort(function (a, b) { return a.t - b.t; });
        (inc.spends || []).forEach(function (x) {
            if (x.sv) return;
            x.sv = 1;
            allSpends += x.a || 0;
            if (!x.k || x.k === wks.LADDER) potSpends += x.a || 0; // gear pot (no key) and ladder pot
        });
        const consumables = Math.max(0, dOut - allSpends);
        let use = potSpends + consumables * share;
        while (use > 0 && s.packets.length) {
            const p = s.packets[0];
            const take = Math.min(p.a, use);
            p.a -= take;
            use -= take;
            if (p.a <= 0.5) s.packets.shift();
        }
        // A pot reset (gearGoals.budget.resetAt): pot money from before it is gone, not saved.
        const mark = wks.resetMark();
        if (mark) s.packets = s.packets.filter(function (p) { return p.t >= mark; });
        // The reset empties the savings pot too, once (v1.240.31, player 2026-11-29: everything from 0).
        if (mark && s.resetSeen !== mark) {
            s.resetSeen = mark;
            if (!(s.since >= mark)) { s.balance = 0; s.claims = []; }
            save();
        }
        let moved = 0;
        while (s.packets.length && now - s.packets[0].t >= wks.DAY) moved += s.packets.shift().a;
        if (moved > 0) {
            s.balance += moved;
            if (moved >= 100000) util.log("workshop", "savings pot +" + Math.round(moved / 1000) + "k (pot money unspent for 24 h) - now " + Math.round(s.balance / 1000) + "k", "white");
        }
        const capped = Math.min(s.balance, Math.max(0, character.gold));
        if (capped < s.balance) s.balance = capped; // never more than the real gold
        s.claims = s.claims.filter(function (c) { return now - c.seen < CLAIM_MS; });
        if (dIn || dOut || allSpends || moved) { save(); wks.saveIncome(); }
    }

    // A big purchase (k: the wish key, what: e.g. "scroll3") waits its turn: true when it is first in line and the
    // savings pot holds the amount (above the merchant's gold floor).
    function canPay(k, amount, what) {
        const s = wks.savings, now = Date.now();
        let c = s.claims.find(function (x) { return x.k === k && x.what === what; });
        if (!c) { c = { k: k, what: what, amount: amount, since: now, seen: now }; s.claims.push(c); save(); util.log("workshop", what + " for " + k + " (" + Math.round(amount / 1e6) + "M) waits for the savings pot (" + Math.round(s.balance / 1e6) + "M)", "white"); }
        c.seen = now;
        c.amount = amount;
        const first = s.claims.slice().sort(function (a, b) { return a.since - b.since; })[0];
        if (first !== c) return false;
        const reserve = util.goldAmount(config.merchantRole.goldReserve);
        return s.balance >= amount && character.gold - amount >= reserve;
    }
    function pay(k, amount, what) {
        const s = wks.savings;
        s.balance = Math.max(0, s.balance - amount);
        s.claims = s.claims.filter(function (x) { return !(x.k === k && x.what === what); });
        wks.income.spends.push({ t: Date.now(), a: amount, k: SAVINGS, sv: 1 });
        save();
        wks.saveIncome();
        util.log("workshop", "paid " + what + " (" + Math.round(amount / 1e6) + "M) from the savings pot - " + Math.round(s.balance / 1e6) + "M left", "green");
    }
    function report() {
        const s = wks.savings;
        const waiting = s.claims.slice().sort(function (a, b) { return a.since - b.since; }).map(function (c) { return c.what + " " + Math.round(c.amount / 1e6) + "M"; });
        return "savings " + Math.round(s.balance / 1000) + "k" + (waiting.length ? " (waiting: " + waiting.join(", ") + ")" : "");
    }

    wks.savings = load();
    Object.assign(wks, {
        savingsTick: tick,
        savingsIsBig: isBig,
        savingsCanPay: canPay,
        savingsPay: pay,
        savingsReport: report,
        savingsDayCapacity: dayCapacity,
    });
};
