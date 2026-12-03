// =====================================================================
// Data for the Merchant, Market and History pages (2026-12-02, player request "prettier, more information"). Read-only:
// caracAL's storage (the bots' own keys), its log (the merchant's budget and ladder lines) and the bots' state files.
// No bot change needed - what the bots already store is shown.
//   merchantView(dir)  budget pots and the 24 h flow, what the workshop works on, the fighters' wishes, the ladder
//                      round's jobs and hunts, shortages, Primlings, essence, the bank
//   marketView(dir)    Ponty rounds, finds and purchases, sales into players' buy orders
//   history: startHistory(dir) samples the state files every 5 min into <caracAL>/web-history.jsonl (7 days kept);
//            readHistory(dir, hours)
// =====================================================================

import { readFileSync, existsSync, appendFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readLog, readStore } from "../../scripts/caracal-report.mjs";

const DAY = 24 * 3600 * 1000;

// The log is read at most every 30 s for these pages (it can be large).
let logCache = { dir: null, at: 0, lines: [] };
function logLines(dir) {
    if (logCache.dir !== dir || Date.now() - logCache.at > 30000) logCache = { dir, at: Date.now(), lines: readLog(dir).lines };
    return logCache.lines;
}
const strip = (msg, who) => String(msg).replace(new RegExp("^" + who + ": \\[\\w+\\] "), "");

// The merchant's last "budget: ..." line, parsed: pots, 24 h income, what it works on, the material goals.
function parseBudget(line) {
    if (!line) return null;
    const m = /budget: goals (-?\d+)k, ladder (-?\d+)k \(24h: in (-?\d+)k - fighters (-?\d+)k, sales\/other (-?\d+)k; consumables (-?\d+)k; gear spent (-?\d+)k; Primlings (\d+) \(inflow ([\d.]+)\/day\)\)(.*)$/.exec(line.msg);
    if (!m) return { at: line.t, raw: line.msg };
    const rest = m[10] || "";
    const working = /working on: ([^|]*)/.exec(rest);
    const goals = rest.split("|").slice(2).map((s) => s.trim()).filter(Boolean);
    return {
        at: line.t, goals: +m[1] * 1000, ladder: +m[2] * 1000, income: +m[3] * 1000, fighters: +m[4] * 1000, sales: +m[5] * 1000,
        consumables: +m[6] * 1000, gearSpent: +m[7] * 1000, primlings: +m[8], primlingInflow: +m[9],
        workingOn: working ? working[1].trim().split(/,\s*/).filter((x) => x && x !== "nothing") : [],
        materials: goals,
    };
}

// The pots as the player's last click left them (wks.income.pots), when that is newer than the report line (v1.240.91), and
// what the player added or took within 24 h.
function withPots(budget, income, now) {
    const b = budget || {}, p = income.pots;
    if (p && p.at > (b.at || 0)) Object.assign(b, { at: p.at, goals: p.goals, ladder: p.ladder });
    b.adjust = { gear: 0, ladder: 0 };
    (income.adjust || []).filter((x) => x.t >= now - DAY).forEach((x) => { b.adjust[x.k === "ladder" ? "ladder" : "gear"] += x.a; });
    return b;
}

export function merchantView(dir, cfg) {
    const st = readStore(dir);
    const merch = (cfg.account && cfg.account.merchant) || "VizMerch";
    const lines = logLines(dir).filter((l) => l.who === merch);
    let budgetLine = null;
    for (let i = lines.length - 1; i >= 0; i--) if (/\[workshop\] budget: /.test(lines[i].msg)) { budgetLine = lines[i]; break; }
    // The ladder round's latest job per fighter and slot, and its hunts per fighter (logged on a change - this run).
    const jobs = {}, hunts = {};
    lines.forEach((l) => {
        const j = /\[workshop\] ladder (\w+) (\w+): (\S+) beats (\S+) \(\+([\d.]+) % dps\)/.exec(l.msg);
        if (j) jobs[j[1] + "|" + j[2]] = { t: l.t, fighter: j[1], slot: j[2], item: j[3], beats: j[4], gain: +j[5] };
        const h = /\[workshop\] ladder (\w+) looking for: (.*)$/.exec(l.msg);
        if (h) hunts[h[1]] = { t: l.t, items: h[2].split(/,\s*/) };
    });
    const income = st["workshop_income:" + merch] || {};
    const now = Date.now();
    const flow = (income.flow || []).filter((b) => b.t >= now - DAY).map((b) => ({ t: b.t, in: b.in, out: b.out }));
    const spends = {};
    (income.spends || []).filter((s) => s.t >= now - DAY).forEach((s) => { const k = s.k || "gear"; spends[k] = (spends[k] || 0) + s.a; });
    const wishes = st["workshop_wishes:" + merch] || {};
    const bank = st["workshop_bank:" + merch] || {};
    const items = {};
    (bank.items || []).forEach((it) => {
        if (!it || !it.name) return;
        const k = it.name;
        const e = items[k] = items[k] || { name: k, q: 0, levels: {} };
        e.q += it.q || 1;
        if (it.level) e.levels[it.level] = (e.levels[it.level] || 0) + (it.q || 1);
    });
    const prim = st["workshop_primlings:" + merch] || {};
    const lastPrim = (prim.samples || []).slice(-1)[0] || null;
    const recent = lines.filter((l) => l.t >= now - 3 * 3600 * 1000 && /\[workshop\] (\w+ is now \+\d+|.* failed|crafted|bought|\w+ \+\d+ goes to)/.test(l.msg)).slice(-25)
        .map((l) => ({ t: l.t, msg: strip(l.msg, merch) }));
    return {
        merchant: merch, budget: withPots(parseBudget(budgetLine), income, now), flow, spends24h: spends,
        wishesAt: wishes.at || null, wishes: wishes.list || {},
        jobs: Object.values(jobs).sort((a, b) => a.fighter.localeCompare(b.fighter) || a.slot.localeCompare(b.slot)),
        hunts, shortages: st["workshop_shortages:" + merch] || {}, essenceUsed: st["workshop_essence_used:" + merch] || {},
        exchanges: exchangesView(dir, merch, 24),
        primlings: lastPrim, bankAt: bank.at || null, bank: Object.values(items).sort((a, b) => a.name.localeCompare(b.name)),
        recent,
    };
}

// The Lists page (2026-12-03, player request): the merchant's sell list and what is exchanged or held - config.js with the
// web app's entries over it, by the bot's own helpers (lib/live-settings.js) - and the stock (bank as last seen + bag).
export function listsView(dir, cfg, G, live, characters) {
    const st = readStore(dir) || {};
    const ls = st.bot_live_settings || {}, values = ls.values || {};
    const merch = (cfg.account && cfg.account.merchant) || "VizMerch";
    const m = { sellList: (cfg.merchantRole || {}).sellList || [], sellLive: {}, sellWait: ls.sellWait || {} };
    const cx = (cfg.workshop || {}).exchange || {};
    const ex = { items: cx.items || [], onDemand: cx.onDemand || [], hold: cx.hold || [], holdLive: {} };
    Object.keys(values).forEach((k) => { const l = live.listKey(k); if (l) (l.kind === "sell" ? m.sellLive : ex.holdLive)[l.item] = values[k]; });
    const stock = {}; // name -> [level, count, title, locked]
    const bank = st["workshop_bank:" + merch] || {};
    const bag = ((characters || []).find((c) => c.name === merch) || {}).items || [];
    (bank.items || []).concat(bag).forEach((i) => { if (i && i.name) (stock[i.name] = stock[i.name] || []).push([i.level || 0, i.q || 1, i.p || null, i.l ? 1 : 0]); });
    const price = {};
    Object.keys(G.items).forEach((k) => { price[k] = Math.floor((G.items[k].g || 0) * ((G.multipliers || {}).buy_to_sell || 0.6)); });
    const now = Date.now();
    const inConfig = m.sellList.map((e) => (typeof e === "string" ? e : e.name));
    const sellNames = [...new Set(inConfig.concat(Object.keys(m.sellLive), Object.keys(m.sellWait).filter((n) => m.sellWait[n] > now)))].filter((n) => G.items[n]);
    const sell = sellNames.map((n) => ({ name: n, rule: live.sellRuleOf(m, n), live: n in m.sellLive, inConfig: inConfig.includes(n), never: m.sellLive[n] === false, removed: m.sellLive[n] === "off", waitUntil: m.sellWait[n] > now ? m.sellWait[n] : null }));
    const auto = live.exchangeNames(ex, G);
    const source = (((cfg.elixirs || {}).exchange) || {}).source || null;
    // Exchangeables, and every other item with a hold entry (v1.240.94: what is held is not crafted with either).
    const canExchange = (n) => !!(G.items[n].e && G.items[n].s);
    const exNames = [...new Set(ex.items.concat(ex.onDemand, ex.hold, Object.keys(ex.holdLive), Object.keys(stock)))]
        .filter((n) => G.items[n] && (canExchange(n) || ex.hold.includes(n) || n in ex.holdLive));
    const usedIn = {}; // ingredient -> what is crafted with it
    Object.keys(G.craft || {}).forEach((k) => { if (G.items[k]) (G.craft[k].items || []).forEach((i) => { (usedIn[i[1]] = usedIn[i[1]] || []).push(k); }); });
    const exchange = exNames.map((n) => ({
        name: n, need: G.items[n].e || 1, canExchange: canExchange(n), inConfig: ex.hold.includes(n), usedIn: [...new Set(usedIn[n] || [])], q: (stock[n] || []).reduce((s, x) => s + x[1], 0), live: n in ex.holdLive,
        onDemand: ex.onDemand.includes(n), elixirs: n === source,
        state: live.isHeld(ex, n) ? "hold" : ex.onDemand.includes(n) ? "onDemand" : auto.includes(n) ? "exchange" : "off",
    }));
    return { now, bankAt: bank.at || null, waitMs: live.SELL_WAIT_MS, sell, exchange, stock, price, usedIn };
}

export function marketView(dir) {
    const st = readStore(dir);
    const rounds = (st.bot_ponty_round_log || []).slice(-12).reverse().map((r) => ({
        at: r.at, servers: (r.visits || []).length, items: (r.visits || []).reduce((s, v) => s + (v.items || 0), 0),
        bought: (r.visits || []).reduce((s, v) => s + (v.bought || 0), 0),
        visits: (r.visits || []).map((v) => ({ server: v.server, items: v.items, bought: v.bought })),
    }));
    return {
        rounds, lastRound: st["bot_ponty_round_last:VizMerch"] || null,
        bought: (st.bot_ponty_bought || []).slice(-40).reverse(),
        finds: (st.bot_ponty_finds || []).slice(-40).reverse(),
        sales: (st.bot_trade_log || []).slice(-40).reverse(),
        sellDemand: st.bot_sell_demand || {},
        valueReport: st.bot_value_report ? { at: st.bot_value_report.at, goldPerHour: st.bot_value_report.goldPerHour } : null,
    };
}

// ---- history: one sample of every character every 5 min ----
const HISTORY = "web-history.jsonl";
function readLiveFiles(dir) {
    const d = path.join(dir, "live");
    const out = [];
    if (!existsSync(d)) return out;
    for (const f of ["VizPri", "VizWar", "VizMage", "VizMerch", "VizRng"]) {
        const p = path.join(d, f + ".json");
        if (!existsSync(p)) continue;
        try { out.push(JSON.parse(readFileSync(p, "utf8"))); } catch (e) { /* being replaced */ }
    }
    return out;
}
export function sampleNow(dir, readLive) {
    const chars = {};
    (readLive ? readLive(dir) : readLiveFiles(dir)).forEach((c) => {
        if (!c || !c.name || Date.now() - (c.at || 0) > 10 * 60 * 1000) return; // a stopped character is no sample
        chars[c.name] = { level: c.level, xp: c.xp, max_xp: c.max_xp, gold: c.gold, xph: c.xpPerHour || 0,
            chests: c.chests ? { count: c.chests.count, gold: c.chests.gold, spanMs: c.chests.spanMs } : null, map: c.map };
    });
    if (!Object.keys(chars).length) return null;
    const s = { t: Date.now(), chars };
    appendFileSync(path.join(dir, HISTORY), JSON.stringify(s) + "\n");
    return s;
}
// Gold over time: the workshop's own merchant samples (every 10 min, 24 h) and the History samples (every character).
export function goldView(dir, cfg, hours) {
    const st = readStore(dir);
    const merch = (cfg.account && cfg.account.merchant) || "VizMerch";
    const since = Date.now() - (hours || 24) * 3600 * 1000;
    const income = st["workshop_income:" + merch] || {};
    const merchant = (income.samples || []).filter((s) => s.t >= since).map((s) => [s.t, s.gold]);
    const total = [];
    readHistory(dir, hours).forEach((s) => {
        if (!s.chars[merch]) return; // a sample without the merchant (it holds nearly all the gold) is no total
        let sum = 0;
        Object.keys(s.chars).forEach((n) => { sum += s.chars[n].gold || 0; });
        total.push([s.t, sum]);
        if (s.chars[merch]) merchant.push([s.t, s.chars[merch].gold]);
    });
    merchant.sort((a, b) => a[0] - b[0]);
    return { now: Date.now(), merchant, total };
}
export function readHistory(dir, hours) {
    const f = path.join(dir, HISTORY);
    if (!existsSync(f)) return [];
    const since = Date.now() - (hours || 24) * 3600 * 1000;
    return readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } })
        .filter((s) => s && s.t >= since);
}
function prune(dir) {
    const f = path.join(dir, HISTORY);
    if (!existsSync(f)) return;
    const keep = readHistory(dir, 7 * 24);
    writeFileSync(f, keep.map((s) => JSON.stringify(s)).join("\n") + (keep.length ? "\n" : ""));
}
export function startHistory(dir, readLive, merch) {
    const m = merch || "VizMerch";
    try { prune(dir); pruneExchanges(dir); sampleNow(dir, readLive); recordExchanges(dir, m); } catch (e) { /* next time */ }
    setInterval(() => { try { sampleNow(dir, readLive); recordExchanges(dir, m); } catch (e) { /* next time */ } }, 5 * 60 * 1000);
    setInterval(() => { try { prune(dir); pruneExchanges(dir); } catch (e) { /* next time */ } }, 6 * 3600 * 1000);
}

// ---- exchanges (2026-12-02, player request: what the merchant gets from the Holiday exchange) ----
// The merchant logs each round as "[workshop] exchanged 10x candycane: rednose, santasbelt, scroll1, ...". caracAL's log
// only covers its current run, so the rounds go into <caracAL>/web-exchanges.jsonl (7 days kept): on every 5-min sample
// and whenever the Merchant page asks.
const EXCHANGES = "web-exchanges.jsonl";
const EX_RE = /\[workshop\] exchanged (\d+)x (\S+): (.*)$/;
function readExchanges(dir, hours) {
    const f = path.join(dir, EXCHANGES);
    if (!existsSync(f)) return [];
    const since = Date.now() - (hours || 24) * 3600 * 1000;
    return readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } })
        .filter((x) => x && x.t >= since);
}
function pruneExchanges(dir) {
    const f = path.join(dir, EXCHANGES);
    if (!existsSync(f)) return;
    const keep = readExchanges(dir, 7 * 24);
    writeFileSync(f, keep.map((x) => JSON.stringify(x)).join("\n") + (keep.length ? "\n" : ""));
}
export function recordExchanges(dir, merch) {
    const have = readExchanges(dir, 7 * 24);
    const last = have.length ? have[have.length - 1].t : 0;
    const add = logLines(dir).filter((l) => l.who === merch && l.t > last && EX_RE.test(l.msg)).map((l) => {
        const m = EX_RE.exec(l.msg);
        return { t: l.t, src: m[2], n: +m[1], got: m[3].split(/,\s*/).filter(Boolean) };
    });
    if (add.length) appendFileSync(path.join(dir, EXCHANGES), add.map((x) => JSON.stringify(x)).join("\n") + "\n");
    return add.length;
}
// The last `hours`: per source the rounds and exchanges, every reward counted, the latest rounds.
export function exchangesView(dir, merch, hours) {
    try { recordExchanges(dir, merch); } catch (e) { /* the ledger as it is */ }
    const rows = readExchanges(dir, hours || 24);
    const sources = {}, rewards = {};
    rows.forEach((x) => {
        const s = sources[x.src] = sources[x.src] || { rounds: 0, n: 0 };
        s.rounds++;
        s.n += x.n;
        x.got.forEach((g) => { rewards[g] = (rewards[g] || 0) + 1; });
    });
    return { hours: hours || 24, first: rows.length ? rows[0].t : null, sources, rewards, latest: rows.slice(-5).reverse() };
}
