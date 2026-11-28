// Tests for the boss drop routes (v1.240.20, player decision 2026-11-28): farming/drops.js answers the merchant's
// "timesfor" with a boss route when it is faster - per boss we fight 3600 / (respawn + kill time, at least
// events.bossMinCycleMin) kills an hour times the drop rate, summed; cost 0 (boss kills come on top of farming).
// Run: node scripts/test-boss-routes.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
const store = {};
globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
globalThis.character = { name: "VizPri", luckm: 1, ctype: "priest" };
globalThis.parent = {};
globalThis.get_progression = () => ({ rows: [], routes: [] }); // no guide route at all (the Phoenix is a boss for it)
const realInterval = setInterval;
globalThis.setInterval = () => 0;

const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
config.leader = "VizPri"; config.merchant = "VizMerch";

function leader(fight) {
    const handlers = {}, sent = [];
    const comms = { on: (t, f) => { handlers[t] = f; }, send: (to, type, data) => sent.push({ to, type, data }) };
    const util = { log: () => {}, status: () => {}, teamCycle: (r) => r.cycle, errReason: (e) => String(e) };
    const events = { bossFightMinutes: (m) => (m in fight ? fight[m] : null) };
    require(path.join(root, "bot", "farming", "drops.js"))({ config, util, comms, party: null, events, targeting: null });
    return { handlers, sent };
}
function ask(l, names) {
    l.sent.length = 0;
    l.handlers.timesfor({ list: names }, "VizMerch");
    return l.sent.find(s => s.type === "droptimes").data;
}

// Phoenix (32 s respawn) and both Draculs fought, Phoenix kill ~1 min: the 5 min floor -> ~10.8 kills/h
let l = leader({ phoenix: 1, mvampire: 4, fvampire: 6 });
let d = ask(l, ["fireblade", "firestaff", "firebow"]);
const phxPerHour = 3600 / (32 + 300);
check(near(d.times.fireblade, 3600 / (phxPerHour * 0.04), 2), "Fiery Blade: Phoenix only, ~" + (d.times.fireblade / 3600).toFixed(2) + " h per copy (" + phxPerHour.toFixed(1) + " kills/h x 4 %)");
const staffPerHour = phxPerHour * 0.04 + 3600 / (1080 + 300) * 0.05 + 3600 / (1440 + 360) * 0.04;
check(near(d.times.firestaff, 3600 / staffPerHour, 2), "Fiery Staff: Phoenix + Dracul + Ms. Dracul summed, ~" + (d.times.firestaff / 3600).toFixed(2) + " h per copy");
check(d.times.firebow > 0 && d.asked.length === 3, "Firebow too (Phoenix only); the answer names what it covers");
check(!d.basis && Object.keys(d.costs).length === 0, "no measured normal spot: no costs (the merchant waits for them)");

// A boss we do not fight (not doable / policy never): left out
l = leader({ mvampire: 4 });
d = ask(l, ["fireblade", "firestaff"]);
check(!d.times.fireblade, "Phoenix not fought: no route for the Fiery Blade (no time in the answer)");
check(near(d.times.firestaff, 3600 / (3600 / (1080 + 300) * 0.05), 2), "Dracul alone: ~" + (d.times.firestaff / 3600).toFixed(2) + " h per Fiery Staff");

// Jr.: 7.2 h respawn, the orange Lolipop on every kill
l = leader({ jr: 2 });
d = ask(l, ["ololipop"]);
check(near(d.times.ololipop, 25920 + 300, 2), "orange Lolipop: Jr.'s respawn + 5 min (" + (d.times.ololipop / 3600).toFixed(2) + " h)");

// Snowman (v1.240.22): no map spawn, a server event every 20 h - every hour in the holiday season (live event flag)
l = leader({ snowman: 0.2 });
parent.S = { event_flags: { holidayseason: false } };
d = ask(l, ["xmace"]);
check(Math.abs(d.times.xmace - 1200 * 60 / 0.05) < 2, "Snowman outside the holidays: one every 20 h, ~" + Math.round(d.times.xmace / 3600) + " h per Snowman Mace (5 %)");
l = leader({ snowman: 0.2 });
parent.S = { event_flags: { holidayseason: true } };
d = ask(l, ["xmace"]);
check(Math.abs(d.times.xmace - 3600 / 0.05) < 2, "holiday season: every hour, ~" + Math.round(d.times.xmace / 3600) + " h per mace");
parent.S = {};
l = leader({ phoenix: 1 });
d = ask(l, ["fireblade"]);
check(Math.abs(d.times.fireblade - 3600 / ((3600 / (32 + 300)) * 0.04)) < 2, "map bosses unchanged (Phoenix: respawn + 5 min)");

// ---- v1.240.29: exchange chains - the guide's "farm Raw Emeralds" step counts with the chance an emerald becomes the item ----
{
    const route = { monster: "tortoise", map: "main", cycle: 10 };
    globalThis.get_progression = (q) => (q && q.goal ? { rows: [{ action: { kind: "farm", name: "gem0", route: route, rate: 0.00007 } }] } : { rows: [], routes: [] });
    const l2 = leader({});
    const d2 = ask(l2, ["helmet1", "starkillers", "gem0"]);
    const pBox = 0.1923, pHelm = 0.2272, pStar = 0.00005;
    check(Math.abs(d2.times.gem0 - 10 / 0.00007) < 50, "Raw Emerald itself: the guide's rate (" + Math.round(d2.times.gem0 / 3600) + " h per emerald)");
    check(d2.times.helmet1 > d2.times.gem0 * 20 && d2.times.helmet1 < d2.times.gem0 * 26, "Rugged Helmet: ~23 emeralds per helmet (" + (d2.times.helmet1 / d2.times.gem0).toFixed(1) + "x the emerald time)");
    check(!d2.times.starkillers || d2.times.starkillers > d2.times.gem0 * 90000, "Star Killer's Pants: ~100,000 emeralds - practically never (" + (d2.times.starkillers ? (d2.times.starkillers / d2.times.gem0).toFixed(0) + "x" : "no time") + ")");
    globalThis.get_progression = () => ({ rows: [], routes: [] });
}

globalThis.setInterval = realInterval;
console.log(failed ? failed + " FAILED" : "all passed");
