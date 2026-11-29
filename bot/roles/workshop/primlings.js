// =====================================================================
// roles/workshop/primlings.js - when a step uses a Primling (upgrade strategy R6, docs/architecture/upgrade-strategy.md).
// Player decisions 2026-11-27/28: no fixed value, the bot decides. Every open step's saving per Primling (the R1-R3
// cost - copy value from replacement time plus the delay penalty - without minus with one, times the chance with
// one) is set against the supply: the Primlings held (bag + bank; bought ones count here) plus the measured inflow
// over the plan's days. The best steps get them first; a step uses one when its saving is at least the last saving
// that still gets one (the threshold). Strict R4 with reservation: a step that wants one and finds none claims the
// next and waits for it - claims are served first come first served, a newer demand queues behind them, and a
// claimed step never goes on without. No stock and no inflow at all: the step stays put (R7).
// Chances here come from the server's formulas with no grace (node/server.js upgrade/compound, offering branches);
// the real preview decides the scroll's chance before the attempt.
// =====================================================================

module.exports = function install(wks, deps) {
    const config = deps.config;
    const util = deps.util;
    const cfg = config.workshop;
    const OFF = "offeringp", OFF_GRADE = 1; // Primling: grade 1
    const CLAIM_MS = 6 * 60 * 60 * 1000;  // a claim not asked for again within 6 h has gone away
    const INFLOW_DAYS = 7;                // inflow measured over the last 7 days

    function storageKey() { return "workshop_primlings:" + character.name; }
    function load() {
        let s = null;
        try { s = get(storageKey()); } catch (e) { /* storage unavailable */ }
        if (!s || !Array.isArray(s.samples)) s = { samples: [], used: [], claims: [] };
        if (!Array.isArray(s.used)) s.used = [];
        if (!Array.isArray(s.claims)) s.claims = [];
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

    // ---- the demand list and the threshold --------------------------------------------------------------------------
    // Every open upgrade job: the fighters' wishes (ladder rungs included) plus the job asking now. From the highest copy
    // we hold below the target: each step's saving and the Primlings it would use (expected tries, the copies a failure
    // costs rebuilt from below), and the job's days (scroll gold / the gear pot's day + copy hours / 24).
    function jobDemand(name, to) {
        const def = G.items[name];
        if (!def || !(def.upgrade || def.compound) || !(to > 0)) return null;
        const compound = !!def.compound, k = compound ? 3 : 1, memo = {};
        const held = wks.unlockedCopies(name).filter(function (l) { return l < to; });
        const from = held.length ? Math.max.apply(null, held) : -1; // -1: no copy held
        const list = [];
        let need = 1, gold = 0;
        for (let L = to - 1; L >= 0; L--) {
            const s = saving(name, L, compound, memo);
            const path = bestPath(name, L, compound, s > 0, memo);
            if (!path) break;
            const tries = need / path.p;
            if (s > 0) list.push({ s: s, n: tries, at: name + "+" + (L + 1) });
            gold += tries * wks.scrollPrice(compound ? "cscroll" : "scroll", path.grade);
            need = k * tries - (L === from && !compound ? 1 : 0); // the copy we hold covers one at its level
            if (need <= 0.001) break;
        }
        // Without a known day of the gear pot (right after a pot reset: no income booked) the scroll gold adds no days
        // (v1.240.33) - gold / 1 made every job last forever.
        const day = wks.savingsDayCapacity ? wks.savingsDayCapacity() : 0;
        return { list: list, days: (day > 0 ? gold / day : 0) + wks.copyHours(name, to, memo) / 24 };
    }
    function demand(extra) {
        const jobs = [], seen = {};
        const add = function (name, level) { const id = name + ":" + level; if (seen[id]) return; seen[id] = true; const d = jobDemand(name, level); if (d) jobs.push(d); };
        if (extra) add(extra.name, extra.level);
        wks.fighters().forEach(function (f) { wks.wishList(f).forEach(function (w) { add(w.name, w.level); }); });
        return jobs;
    }
    function threshold(jobs, supply) {
        const list = [].concat.apply([], jobs.map(function (d) { return d.list; })).sort(function (a, b) { return b.s - a.s; });
        let cum = 0;
        for (const e of list) { cum += e.n; if (cum > supply) return e.s; }
        return 0;
    }

    // ---- the decision for one step ----------------------------------------------------------------------------------
    // key: the wish's budget key; job: { name, level } (the target), level: the copy's level now.
    // { use, wait, reason, path, saving, threshold }: use = take a Primling now (one is ours), wait = the step waits.
    function decide(key, job, level, compound) {
        if (cfg.primlings && cfg.primlings.enabled === false) return { use: false, wait: false };
        sampleStock();
        const s = wks.primlings, now = Date.now(), id = key + "|" + job.name + "+" + (level + 1);
        s.claims = s.claims.filter(function (c) { return now - c.seen < CLAIM_MS; });
        const sv = saving(job.name, level, compound);
        if (!(sv > 0)) return { use: false, wait: false, saving: 0 };
        const have = stock(), inflow = inflowPerDay();
        let claim = s.claims.find(function (c) { return c.id === id; });
        const jobs = demand(job);
        // Future Primlings count for at most INFLOW_DAYS (v1.240.33, player 2026-11-29): after the pot reset the jobs'
        // days ran to infinity, the expected inflow with them, and the threshold fell to 1M - a Primling went into an
        // automatic INT amulet compound.
        const supply = have + inflow * Math.min(INFLOW_DAYS, jobs.reduce(function (t, d) { return t + d.days; }, 0));
        // No Primling can come at all (none held, no inflow): a new step does not start to want one - only steps that
        // claimed one earlier keep waiting (R7's hard stop); otherwise the single best step would wait forever.
        const thr = supply > 0 ? threshold(jobs, supply) : Infinity;
        if (!claim && sv < thr) return { use: false, wait: false, saving: sv, threshold: thr };
        // It wants one. Claims are served first come first served: ours is free when fewer claims stand before it.
        if (!claim) { claim = { id: id, since: now, seen: now }; s.claims.push(claim); }
        claim.seen = now;
        const order = s.claims.slice().sort(function (a, b) { return a.since - b.since; });
        const before = order.indexOf(claim);
        save();
        const path = bestPath(job.name, level, compound, true);
        if (before < have) return { use: true, wait: false, saving: sv, threshold: thr, path: path, id: id };
        const reason = have === 0 && inflow <= 0 ? "waits for a Primling - none held, no inflow" : "waits for a Primling (" + have + " held, " + before + " claims before it)";
        return { use: false, wait: true, reason: reason, saving: sv, threshold: thr, path: path, id: id };
    }
    // A Primling was used on this step: count it (inflow), the claim is done.
    function noteUse(id) {
        const s = wks.primlings;
        s.used.push({ t: Date.now() });
        s.claims = s.claims.filter(function (c) { return c.id !== id; });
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
    // One step at the upgrade NPC: cur = { scroll, chance } chosen without a Primling; previewWith(scrollIndex,
    // offeringIndex) -> the server's preview. Returns the step's { scroll, chance, offering, id }; throws when the step
    // waits (for a Primling, or - R4 - for the scroll that goes with it).
    async function forStep(k, job, level, compound, cur, previewWith) {
        // Automatic compounds (bank tidy-ups, key "auto:...") never take a Primling (v1.240.33, player 2026-11-29: waste) -
        // they go to wishes, material goals and ladder rungs.
        if (String(k).indexOf("auto:") === 0) return cur;
        const pd = decide(k, job, level, compound);
        const at = job.name + " +" + level + " -> +" + (level + 1);
        if (pd.wait) {
            util.log("workshop", at + " " + pd.reason + " (saving " + Math.round(pd.saving / 1e6) + "M per Primling)", "orange");
            throw { reason: pd.reason };
        }
        if (!pd.use || !pd.path) return cur;
        try {
            await wks.ensureScroll(k, pd.path.scroll, 1);
        } catch (e) {
            const why = util.errReason(e);
            util.log("workshop", at + " waits for " + pd.path.scroll + " to go with the Primling (" + why + ")", "orange");
            throw { reason: why };
        }
        if (await fetch() === -1) throw { reason: "Primling not found" };
        await wks.goTo("newupgrade");
        const withP = await previewWith(wks.bagIndex(pd.path.scroll, 0), util.findItemIndex(function (x) { return x.name === OFF && !x.l; }));
        if (!(withP > cur.chance)) return cur; // the real preview gains nothing: as without
        util.log("workshop", at + ": " + pd.path.scroll + " + Primling " + wks.pct(withP) + " instead of " + wks.pct(cur.chance) +
            " (saves ~" + Math.round(pd.saving / 1e6) + "M per Primling, threshold " + Math.round((pd.threshold || 0) / 1e6) + "M)", "white");
        return { scroll: pd.path.scroll, chance: withP, offering: true, id: pd.id };
    }
    function offeringIndex() { return util.findItemIndex(function (x) { return x.name === OFF && !x.l; }); }
    function report() {
        const s = wks.primlings;
        return "Primlings " + stock() + " (inflow " + inflowPerDay().toFixed(1) + "/day" + (s.claims.length ? ", " + s.claims.length + " waiting" : "") + ")";
    }

    wks.primlings = load();
    Object.assign(wks, {
        primlingChance: chance,
        primlingBestPath: bestPath,
        primlingSaving: saving,
        primlingDemand: demand,
        primlingThreshold: threshold,
        primlingDecide: decide,
        primlingNoteUse: noteUse,
        primlingFetch: fetch,
        primlingForStep: forStep,
        primlingIndex: offeringIndex,
        primlingStock: stock,
        primlingInflow: inflowPerDay,
        primlingReport: report,
    });
};
