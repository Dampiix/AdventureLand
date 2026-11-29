// =====================================================================
// roles/workshop/primlings.js - Primlings (offeringp) on upgrade steps: when the upgrade plan says so (v1.240.35,
// config.gearPlan.upgradePlan, inside the rarity frame) and one is held - else the step goes on without. Also the stock,
// the measured inflow (report) and the server-formula chances with an offering (used by the simulators, scripts/sim-*.cjs).
// Was the shadow price with claims (upgrade strategy R6, v1.240.4 - v1.240.34): too dependent on live numbers.
// =====================================================================

module.exports = function install(wks, deps) {
    const config = deps.config;
    const util = deps.util;
    const cfg = config.workshop;
    const OFF = "offeringp", OFF_GRADE = 1; // Primling: grade 1
    const INFLOW_DAYS = 7;                // inflow measured over the last 7 days

    function storageKey() { return "workshop_primlings:" + character.name; }
    function load() {
        let s = null;
        try { s = get(storageKey()); } catch (e) { /* storage unavailable */ }
        if (!s || !Array.isArray(s.samples)) s = { samples: [], used: [] };
        if (!Array.isArray(s.used)) s.used = [];
        delete s.claims; // the old claims queue (v1.240.4 - v1.240.34)
        return s;
    }
    function save() { try { set(storageKey(), wks.primlings); } catch (e) { /* storage unavailable */ } }

    // ---- stock and inflow --------------------------------------------------------------------------------------
    function stock() {
        let n = 0;
        character.items.forEach(function (i) { if (i && i.name === OFF && !i.l) n += i.q || 1; });
        (wks.bankSnapshot ? wks.bankSnapshot.items : []).forEach(function (b) { if (b.name === OFF) n += b.q || 1; });
        return n;
    }
    // Hourly stock samples; inflow = growth + own uses over up to 7 days. A jump of more than 5 within an hour is a
    // purchase (stock, not inflow - player 2026-11-27: bought Primlings make the bot use more, they are no farm rate).
    function sampleStock() {
        const s = wks.primlings, now = Date.now(), n = stock();
        const last = s.samples[s.samples.length - 1];
        if (last && now - last.t < 60 * 60 * 1000) return;
        const usedSince = last ? s.used.filter(function (u) { return u.t > last.t; }).length : 0;
        const grow = last ? n - last.n + usedSince : 0;
        s.samples.push({ t: now, n: n, inflow: last ? Math.max(0, grow > 5 ? 0 : grow) : 0 });
        const since = now - INFLOW_DAYS * wks.DAY;
        s.samples = s.samples.filter(function (x) { return x.t >= since; });
        s.used = s.used.filter(function (u) { return u.t >= since; });
        save();
    }
    function inflowPerDay() {
        const xs = wks.primlings.samples;
        if (xs.length < 2) return 0;
        const days = (xs[xs.length - 1].t - xs[0].t) / wks.DAY;
        if (days < 0.5) return 0;
        return xs.slice(1).reduce(function (a, x) { return a + (x.inflow || 0); }, 0) / days;
    }

    // ---- chances with an offering (no grace) ------------------------------------------------------------------------
    function chance(name, level, compound, sg, withP) {
        const g = wks.gradeAt(name, level), o = wks.baseChance(name, level, compound);
        if (sg < g || !o) return 0;
        if (compound) {
            let p = o, high = 0;
            if (sg > g) { p = p * 1.1 + 0.001; high = sg - g; }
            if (withP) {
                const grace = 0.027 * 0.5; // three fresh copies, no offering grace
                if (OFF_GRADE > g + 1) { p = p * 1.64 + grace * 2; high = 1; }
                else if (OFF_GRADE > g) { p = p * 1.48 + grace; high = 1; }
                else if (OFF_GRADE === g) p = p * 1.36 + Math.min(0.81, grace);
                else if (OFF_GRADE === g - 1) p = p * 1.15 + Math.min(0.475, grace) / Math.max(level - 2, 1);
                else p = p * 1.08 + Math.min(0.225, grace) / Math.max(level - 1, 1);
            }
            return Math.min(1, p, o * (3 + high * 0.6), o + 0.2 + high * 0.05);
        }
        let p = o, high = false;
        if (sg > g && level + 1 <= 10) { p = p * 1.2 + 0.01; high = true; }
        if (withP) {
            if (OFF_GRADE > g + 1) { p = p * 1.7; high = true; }
            else if (OFF_GRADE > g) { p = p * 1.5; high = true; }
            else if (OFF_GRADE === g) p = p * 1.4;
            else if (OFF_GRADE === g - 1) p = p * 1.15;
            else p = p * 1.08;
        }
        return Math.min(1, p, high ? Math.min(o + 0.36, o * 3) : Math.min(o + 0.24, o * 2));
    }
    // The best path for one step with or without a Primling: { scroll, grade, p, cost } (R1 + R3 cost per success).
    function bestPath(name, level, compound, withP, memo) {
        memo = memo || {};
        const prefix = compound ? "cscroll" : "scroll";
        const value = wks.copyValue(name, level, memo), hours = wks.copyHours(name, level, memo);
        const delay = hours > 0 ? hours * wks.teamGoldPerHour() : 0;
        const g = wks.gradeAt(name, level), maxG = wks.scrollCap ? wks.scrollCap(name, level) : ((cfg.risk && cfg.risk.maxScrollGrade) || 2);
        let best = null;
        for (let sg = g; sg <= maxG; sg++) {
            if (!G.items[prefix + sg]) continue;
            const p = chance(name, level, compound, sg, withP);
            if (!(p > 0)) continue;
            const price = wks.scrollPrice(prefix, sg);
            const cost = compound ? (price + 3 * (value + delay)) / p : (price + (1 - p) * (value + delay)) / p;
            if (!best || cost < best.cost) best = { scroll: prefix + sg, grade: sg, p: p, cost: cost };
        }
        return best;
    }
    // Gold-equivalent saved per Primling on this step: (cost without - cost with) x chance with (0: it does not help).
    function saving(name, level, compound, memo) {
        // The rarity tier decides whether this step may take one at all (v1.240.34): not allowed, no saving - and no demand.
        if (wks.primlingAllowed && !wks.primlingAllowed(name, level, compound)) return 0;
        const a = bestPath(name, level, compound, false, memo), b = bestPath(name, level, compound, true, memo);
        if (!a || !b || b.cost >= a.cost) return 0;
        return (a.cost - b.cost) * b.p;
    }

    // A Primling was used on this step: count it (inflow).
    function noteUse() {
        const s = wks.primlings;
        s.used.push({ t: Date.now() });
        save();
    }
    // A Primling into the bag (from the bank); its bag index, or -1.
    async function fetch() {
        let i = util.findItemIndex(function (x) { return x.name === OFF && !x.l; });
        if (i !== -1) return i;
        const banked = wks.bankSnapshot && wks.bankSnapshot.items.find(function (b) { return b.name === OFF; });
        if (!banked) return -1;
        await wks.retrieve(banked);
        return util.findItemIndex(function (x) { return x.name === OFF && !x.l; });
    }
    // One step at the upgrade NPC: cur = { scroll, chance } (the plan's scroll); previewWith(scrollIndex, offeringIndex)
    // -> the server's preview. The upgrade plan (v1.240.35, config.gearPlan.upgradePlan) says whether this step takes a
    // Primling; it takes one when one is held, else it goes on without - no waiting, no threshold (was: shadow price and
    // claims, v1.240.4 - v1.240.34). Automatic compounds (key "auto:...") never take one (v1.240.33).
    async function forStep(k, job, level, compound, cur, previewWith) {
        if (String(k).indexOf("auto:") === 0) return cur;
        if (cfg.primlings && cfg.primlings.enabled === false) return cur;
        if (!(wks.planPrimling && wks.planPrimling(job.name, level, compound))) return cur;
        // A plan row with waitPrimling (fire weapons +7 -> +8, v1.240.39): no Primling, no step - the copy is parked.
        const waitAt = wks.planWaitLevel ? wks.planWaitLevel(job.name) : null;
        const mustWait = waitAt !== null && level >= waitAt;
        sampleStock();
        if (stock() <= 0) { if (mustWait) throw { reason: "waits for a Primling" }; return cur; }
        if (await fetch() === -1) { if (mustWait) throw { reason: "waits for a Primling (none in reach)" }; return cur; }
        await wks.goTo("newupgrade");
        const withP = await previewWith(wks.bagIndex(cur.scroll, 0), util.findItemIndex(function (x) { return x.name === OFF && !x.l; }));
        if (!(withP > cur.chance)) return cur; // the real preview gains nothing: as without
        util.log("workshop", job.name + " +" + level + " -> +" + (level + 1) + ": " + cur.scroll + " + Primling " + wks.pct(withP) + " instead of " + wks.pct(cur.chance) + " (plan)", "white");
        return { scroll: cur.scroll, chance: withP, offering: true };
    }
    // The level whose step waits for a Primling while none is held (v1.240.39), or null: develop builds other copies up
    // to it meanwhile, at most the row's parkMax copies parked there.
    function parkLevel(name) {
        const at = wks.planWaitLevel ? wks.planWaitLevel(name) : null;
        if (at === null) return null;
        sampleStock();
        return stock() > 0 ? null : at;
    }
    function offeringIndex() { return util.findItemIndex(function (x) { return x.name === OFF && !x.l; }); }
    function report() {
        return "Primlings " + stock() + " (inflow " + inflowPerDay().toFixed(1) + "/day)";
    }

    wks.primlings = load();
    Object.assign(wks, {
        primlingChance: chance,
        primlingBestPath: bestPath,
        primlingSaving: saving,
        primlingNoteUse: noteUse,
        primlingFetch: fetch,
        primlingForStep: forStep,
        primlingIndex: offeringIndex,
        primlingParkLevel: parkLevel,
        primlingStock: stock,
        primlingInflow: inflowPerDay,
        primlingReport: report,
    });
};
