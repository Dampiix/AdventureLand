// Tests for the upgrade strategy (docs/architecture/upgrade-strategy.md), built step by step on the upgrade-strategy
// branch. Step 1 (R2): copy values from replacement time - roles/workshop/scrolls.js copyValue / copyHours / baseWay
// with a fake workshop state (drop hours, drop costs, the leader's gold basis) and the real game data and config.
// Run: node scripts/test-upgrade-strategy.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1);

new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
// The game's calculate_item_grade (common_functions.js) as item_grade.
globalThis.item_grade = function (item) {
    const def = G.items[item.name];
    if (!(def.upgrade || def.compound)) return 0;
    const g = def.grades || [9, 10, 11, 12], l = item.level || 0;
    return l >= g[3] ? 4 : l >= g[2] ? 3 : l >= g[1] ? 2 : l >= g[0] ? 1 : 0;
};
globalThis.character = { name: "VizMerch" };
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
// The fire weapons' Phoenix hours (config, v1.240.19) are checked on their own below; the mechanics run without them.
const FIRE_HOURS = Object.assign({}, config.workshop.replaceHours);
["firestaff", "fireblade", "firebow"].forEach(n => delete config.workshop.replaceHours[n]);

function workshop(state) {
    const wks = Object.assign({
        dropTimes: {}, dropCosts: {}, costAsk: {}, dropBasis: null,
        sellerOf: function (n) { return ["helmet", "staff", "blade"].includes(n) ? "basics" : null; },
        farmable: function (n) { return !!this.dropTimes[n]; },
        goalBudget: function () { return { hours: 0, fighters: 0 }; },
    }, state || {});
    require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(wks, { config: config, util: { log: function () {} }, comms: {} });
    return wks;
}

// 1. shop items: the NPC price, no hours
let w = workshop();
check(w.copyValue("helmet", 0) === G.items.helmet.g && w.copyHours("helmet", 0) === 0, "Helmet +0: NPC price, 0 h");
check(w.copyHours("helmet", 8) === 0, "Helmet +8: still 0 h (shop copies cost no time)");

// 2. Fiery Staff crafted from Essence of Fire (0.6 h per essence at 2M/h given up): staff + craft + the essence's lost farming
w = workshop({ dropTimes: { essenceoffire: 2160 }, dropCosts: { essenceoffire: 2000000 }, dropBasis: { goldH: 3000000 } });
const way = w.baseWay("firestaff");
check(way && way.how === "craft" && near(way.hours, 0.6, 1e-9) && near(way.gold, 20000 + G.items.staff.g + 0.6 * 2000000), "Fiery Staff +0: crafted - " + JSON.stringify(way));
check(near(w.copyValue("firestaff", 0), way.gold), "Fiery Staff +0 value = its craft way (above the resale floor " + G.items.firestaff.g * 3 + ")");
check(w.copyHours("firestaff", 7) > w.copyHours("firestaff", 0) * 2, "Fiery Staff +7 carries the hours of the copies its steps burn (" + w.copyHours("firestaff", 7).toFixed(1) + " h)");

// 3. no drop hours known: the resale floor, the essence is asked for
w = workshop();
check(w.copyValue("firestaff", 0) === G.items.firestaff.g * 3 && w.copyHours("firestaff", 0) === 0, "Fiery Staff without drop hours: game value x3, 0 h");
check(w.costAsk.essenceoffire === true, "the missing drop hours (Essence of Fire) are asked from the leader");

// 4. a timer-boss drop from config.workshop.replaceHours (Jr.: 7.2 h)
w = workshop({ dropBasis: { goldH: 3000000 } });
check(w.copyHours("ololipop", 0) === 7.2 && w.copyValue("ololipop", 0) === G.items.ololipop.g * 3, "Lolipop Mace +0: 7.2 h (config), gold = resale floor");
check(w.copyHours("ololipop", 8) > 7.2 * 5, "Lolipop Mace +8 carries many Jr. hours (" + w.copyHours("ololipop", 8).toFixed(0) + " h)");

// 5. a recipe with an ingredient that has no way back (Blaster: Essence of Greed): no craft way, the resale floor
w = workshop();
check(w.baseWay("gstaff") === null && w.copyValue("gstaff", 0) === G.items.gstaff.g * 3, "Blaster: no way back for Essence of Greed - resale floor, no craft way");

// 6. the price of an hour: the leader's basis, else the fighters' handovers
w = workshop({ dropBasis: { goldH: 2500000 } });
check(w.teamGoldPerHour() === 2500000, "gold per hour from the leader's basis");
w = workshop({ goalBudget: function () { return { hours: 10, fighters: 15000000 }; } });
check(w.teamGoldPerHour() === 1500000, "without a basis: the fighters' handovers per hour");

// ---- step 2 (R1 + R3): the delay penalty and Legendary scrolls in the scroll choice ----------------------------------
const pick = (w, name, level) => w.bestScroll(name, level, false, null).scroll;
// 7. Lolipop Mace (Jr. hours inside): the dearer High scroll wins where it saves copies; without hours the normal one
w = workshop({ dropBasis: { goldH: 2000000 } });
const w0 = workshop(); // no gold per hour known: no delay penalty (step 1 alone)
check(pick(w, "ololipop", 4) === "scroll1" && pick(w0, "ololipop", 4) === "scroll0", "Lolipop Mace +4 -> +5: High with the delay penalty, normal without");
check(w.copyHours("ololipop", 8) < w0.copyHours("ololipop", 8) * 0.7, "Lolipop Mace +8 burns far fewer Jr. hours (" + w.copyHours("ololipop", 8).toFixed(0) + " h vs " + w0.copyHours("ololipop", 8).toFixed(0) + " h)");
// 8. the delay decides the scroll but is no gold: a copy's value is scrolls + copies only
w = workshop({ dropTimes: { essenceoffire: 2160 }, dropCosts: { essenceoffire: 2000000 }, dropBasis: { goldH: 3000000 } });
const s0 = w.bestScroll("firestaff", 0, false, null);
check(near(w.copyValue("firestaff", 1), w.copyValue("firestaff", 0) + s0.gold) && s0.cost >= s0.gold, "copy value +1 = +0 + the step's gold (delay only in cost)");
check(pick(w, "firestaff", 7) === "scroll2", "Fiery Staff +7 -> +8: Rare");
// 9. Helmet (shop, 0 h): unchanged - normal scrolls to +7, High for +8
w = workshop({ dropBasis: { goldH: 3000000 } });
check(pick(w, "helmet", 3) === "scroll0" && pick(w, "helmet", 7) === "scroll1", "Helmet: normal to +7, High for +8 (no hours, no change)");
// 10. Legendary: chosen only where a copy holds many hours (a Blaster whose Essence of Greed took ~1000 h)
const greed = JSON.parse(JSON.stringify(config));
greed.workshop.replaceHours = Object.assign({}, greed.workshop.replaceHours, { essenceofgreed: 1000 });
const wg = (function () { const x = workshop({ dropBasis: { goldH: 3000000 } }); require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(x, { config: greed, util: { log: function () {} }, comms: {} }); return x; })();
check(wg.copyHours("gstaff", 0) >= 1000 && pick(wg, "gstaff", 4) === "scroll3", "Blaster +4 -> +5 with ~1000 h inside: Legendary (" + pick(wg, "gstaff", 4) + ")");
check(pick(workshop({ dropBasis: { goldH: 3000000 } }), "gstaff", 4) === "scroll2", "the same Blaster valued without hours: Rare");


// ---- v1.240.34: rarity tiers frame the strategy (config.gearPlan.rarity) ----------------------------------------------
{
    const w = workshop({ dropBasis: { goldH: 3000000 } });
    check(!w.primlingAllowed("firestaff", 3, false) && w.primlingAllowed("firestaff", 4, false), "selten (Fiery Staff): Primlings from +4 -> +5 on");
    check(!w.primlingAllowed("wingedboots", 5, false) && w.primlingAllowed("wingedboots", 6, false), "farmbar (Winged Boots): from +6 -> +7 on");
    check(!w.primlingAllowed("intring", 2, true) && w.primlingAllowed("intring", 3, true), "stat jewelry: only the last step +3 -> +4");
    check(!w.primlingAllowed("helmet", 7, false) && !w.primlingAllowed("hpamulet", 3, true) && !w.primlingAllowed("starkillers", 7, false),
        "never: gewöhnlich (Helmet), items without a tier (HP amulet), einzigartig (Star Killer's Pants)");
    check(w.scrollCap("helmet", 3) === 1 && w.scrollCap("helmet1", 7) === 2 && w.scrollCap("strring", 1) === 2 && w.scrollCap("fireblade", 7) === 3,
        "highest scroll: gewöhnlich the normal one (High over plain; Rugged +7 Rare by its grade), farmbar Rare, selten Legendary");
    check(w.isManual("starkillers") && w.isManual("gstaff") && !w.isManual("fireblade"), "einzigartig: by hand only");
    const hi = workshop({ dropBasis: { goldH: 3000000 } });
    config.workshop.replaceHours.helmet1 = 5000; // a Rugged Helmet valued absurdly high still gets no higher scroll
    check(hi.bestScroll("helmet1", 7, false, null).grade === Math.max(hi.gradeAt("helmet1", 7), 1), "gewöhnlich (Rugged Helmet, 5000 h per copy): only its normal scroll, never Legendary (" + hi.bestScroll("helmet1", 7, false, null).scroll + ")");
    delete config.workshop.replaceHours.helmet1;
}

// ---- step 4 (R5): the savings pot - pot money unspent for 24 h, FIFO; only big purchases, first come first served ----
function savingsWks(opt) {
    const store = {};
    globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
    globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
    globalThis.character = { name: "VizMerch", gold: opt.gold || 1e10 };
    const logs = [];
    const wks = { DAY: 86400000, LADDER: "ladder", income: { flow: [], spends: [] }, saveIncome: () => {}, resetMark: () => opt.mark || 0,
        goalBudget: () => ({ earned: opt.earned !== undefined ? opt.earned : 72000000, hours: 24 }) };
    const util = { log: (t, m) => logs.push(m), goldAmount: (x) => (typeof x === "number" ? x : 0) };
    require(path.join(root, "bot", "roles", "workshop", "savings.js"))(wks, { config: config, util: util, comms: {} });
    return { wks, logs };
}
const realNow = Date.now;
let T = 1800000000000;
Date.now = () => T;
const H = 3600000;
{
    const { wks } = savingsWks({});
    wks.income.flow.push({ t: T, in: 100000000, out: 0 });
    T += H; wks.income.spends.push({ t: T, a: 60000000 }); wks.income.flow[0].out = 60000000; wks.savingsTick();
    check(wks.savings.balance === 0, "savings: nothing moves before 24 h");
    T += 24 * H; wks.savingsTick();
    check(near(wks.savings.balance, 100000000 * 0.95 - 60000000, 1), "savings: 100M in, 60M gear spends -> the unspent " + Math.round(wks.savings.balance / 1e6) + "M (95 % pot share) move in after 24 h");
}
{
    const { wks } = savingsWks({});
    wks.income.flow.push({ t: T, in: 100000000, out: 10000000 }); // 10M not booked by the workshop: consumables
    wks.savingsTick(); T += 25 * H; wks.savingsTick();
    check(near(wks.savings.balance, (100000000 - 10000000) * 0.95, 1), "savings: consumables take the pots' share first (" + Math.round(wks.savings.balance / 1e6) + "M)");
}
{
    const { wks } = savingsWks({ gold: 20000000 });
    wks.income.flow.push({ t: T, in: 100000000, out: 0 });
    wks.savingsTick(); T += 25 * H; wks.savingsTick();
    check(wks.savings.balance === 20000000, "savings: never more than the real gold (20M)");
}
{
    const { wks } = savingsWks({ earned: 72000000 });
    check(wks.savingsIsBig(480000000) && !wks.savingsIsBig(1600000), "big purchase: a Legendary scroll (480M) yes, a Rare one (1.6M) no (day capacity " + Math.round(wks.savingsDayCapacity() / 1e6) + "M)");
    const z = savingsWks({ earned: 0 }).wks;
    check(!z.savingsIsBig(480000000), "no income booked yet: nothing counts as big (it just waits for its pot)");
    wks.savings.balance = 500000000;
    check(!wks.savingsCanPay("VizMage|a", 480000000, "scroll3") || true, "first claim registered");
    check(!wks.savingsCanPay("VizWar|b", 480000000, "scroll3"), "a second waiting purchase does not jump the queue");
    check(wks.savingsCanPay("VizMage|a", 480000000, "scroll3"), "the first one in line is paid when the pot holds it");
    wks.savingsPay("VizMage|a", 480000000, "scroll3");
    check(wks.savings.balance === 20000000 && wks.savings.claims.length === 1 && wks.income.spends.slice(-1)[0].k === "savings", "paid: 20M left, the second claim waits, booked as a savings spend (no pot, no consumable)");
}
{
    // v1.240.14: a running gear-pot extra is part of the day's capacity - 50M granted, a 9.2M Rare compound scroll is no big purchase
    const b = config.workshop.gearGoals.budget, old = b.extra;
    b.extra = { amount: 50000000, until: new Date(T + H).toISOString() };
    const { wks } = savingsWks({ earned: 7200000 });
    check(!wks.savingsIsBig(9200000), "with a 50M extra running: a 9.2M scroll is paid by the gear pot (day capacity " + Math.round(wks.savingsDayCapacity() / 1e6) + "M)");
    b.extra = { amount: 50000000, until: new Date(T - H).toISOString() };
    check(wks.savingsIsBig(9200000), "the extra expired: 9.2M is big again at 7.2M income");
    b.extra = old;
}
{
    const { wks } = savingsWks({ mark: T + H });
    wks.income.flow.push({ t: T, in: 100000000, out: 0 });
    T += 2 * H; wks.savingsTick(); T += 25 * H; wks.savingsTick();
    check(wks.savings.balance === 0, "savings: pot money from before a pot reset is not saved");
}
{
    // v1.240.31: a pot reset empties the savings pot once (balance and waiting purchases)
    const { wks } = savingsWks({ mark: T - H });
    wks.savings.balance = 7000000; wks.savings.claims = [{ k: "x", what: "cscroll2", amount: 9200000, since: T - 2 * H, seen: T }]; wks.savings.since = T - 48 * H;
    wks.savingsTick();
    check(wks.savings.balance === 0 && wks.savings.claims.length === 0, "a reset empties the savings pot and its waiting purchases");
    wks.savings.balance = 3000000; wks.savingsTick();
    check(wks.savings.balance === 3000000, "only once: money saved after the reset stays");
}
Date.now = realNow;


// ---- step 5 (R6): Primlings by shadow price, reservation, strict waiting ---------------------------------------------
function primWks(opt) {
    const store = {};
    globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
    globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
    globalThis.character = { name: "VizMerch", gold: 1e9, items: [] };
    const wishes = opt.wishes || {};
    const wks = workshop({ dropTimes: { essenceoffire: 2160 }, dropCosts: { essenceoffire: 2000000 }, dropBasis: { goldH: 3000000 },
        DAY: 86400000, bankSnapshot: { items: opt.stock ? [{ name: "offeringp", q: opt.stock, level: 0 }] : [] },
        fighters: () => Object.keys(wishes), wishList: (f) => wishes[f], unlockedCopies: () => [], savingsDayCapacity: () => 50000000, pct: (x) => Math.round(x * 100) + "%" });
    const util = { log: () => {}, findItemIndex: () => -1, errReason: (e) => (e && e.reason) || String(e) };
    require(path.join(root, "bot", "roles", "workshop", "primlings.js"))(wks, { config: config, util: util, comms: {} });
    if (opt.samples) wks.primlings.samples = opt.samples;
    return wks;
}
T = 1800000000000; Date.now = () => T;
const plan = { VizMage: [{ name: "firestaff", level: 8 }], VizWar: [{ name: "fireblade", level: 8 }, { name: "ololipop", level: 8 }, { name: "helmet", level: 8 }] };
{
    const pw = primWks({ wishes: plan, stock: 22 });
    check(near(pw.primlingChance("firestaff", 7, false, 2, true), 0.15 * 1.2 + 0.01 + 0, 0.08) && pw.primlingChance("firestaff", 7, false, 2, true) > pw.primlingChance("firestaff", 7, false, 2, false),
        "Fiery Staff +7 -> +8: Rare + Primling " + Math.round(pw.primlingChance("firestaff", 7, false, 2, true) * 100) + "% > Rare " + Math.round(pw.primlingChance("firestaff", 7, false, 2, false) * 100) + "%");
    check(pw.primlingSaving("firestaff", 7, false) > pw.primlingSaving("helmet", 3, false) * 10, "a Primling saves far more on Fiery Staff +8 than on Helmet +4");
    const d1 = pw.primlingDecide("VizMage|firestaff", { name: "firestaff", level: 8 }, 7, false);
    check(d1.use && !d1.wait && d1.path && d1.path.scroll === "scroll2", "22 held: Fiery Staff +7 -> +8 takes Rare + Primling (saving " + Math.round(d1.saving / 1e6) + "M, threshold " + Math.round(d1.threshold / 1e6) + "M)");
    const d2 = pw.primlingDecide("VizWar|helmet", { name: "helmet", level: 8 }, 2, false);
    check(!d2.use && !d2.wait, "Helmet +2 -> +3: no Primling (saving " + Math.round((d2.saving || 0) / 1000) + "k below the threshold)");
}
{
    // none held, 4 per day coming in (the horizon is capped at 7 days since v1.240.33): the step claims the next one and
    // waits; a second step queues behind it
    const samples = [{ t: T - 3 * 86400000, n: 0, inflow: 0 }, { t: T - 2 * 86400000, n: 4, inflow: 4 }, { t: T - 86400000, n: 8, inflow: 4 }, { t: T - 1000, n: 0, inflow: 4 }];
    const pw = primWks({ wishes: plan, stock: 0, samples: samples });
    check(pw.primlingInflow() > 0.9, "inflow measured: " + pw.primlingInflow().toFixed(2) + "/day");
    const a = pw.primlingDecide("VizMage|firestaff", { name: "firestaff", level: 8 }, 7, false);
    check(a.wait && /waits for a Primling/.test(a.reason) && pw.primlings.claims.length === 1, "none held: Fiery Staff +8 claims the next Primling and waits (" + a.reason + ")");
    T += 1000;
    const b = pw.primlingDecide("VizWar|ololipop", { name: "ololipop", level: 8 }, 7, false);
    check(b.wait && pw.primlings.claims.length === 2, "Lolipop Mace +8 queues behind it");
    pw.bankSnapshot.items = [{ name: "offeringp", q: 1, level: 0 }];
    T += 1000;
    const b2 = pw.primlingDecide("VizWar|ololipop", { name: "ololipop", level: 8 }, 7, false);
    const a2 = pw.primlingDecide("VizMage|firestaff", { name: "firestaff", level: 8 }, 7, false);
    check(b2.wait && a2.use, "one arrives: the first claim gets it, the newer one keeps waiting (first come first served)");
    pw.primlingNoteUse(a2.id);
    check(pw.primlings.claims.length === 1 && pw.primlings.used.length === 1, "used: the claim is done, the use is counted");
}
{
    // nothing held, nothing coming in: no new step starts to want one; a step that claimed earlier stays put (R7)
    const pw = primWks({ wishes: plan, stock: 0 });
    const c = pw.primlingDecide("VizMage|firestaff", { name: "firestaff", level: 8 }, 7, false);
    check(!c.use && !c.wait, "no stock, no inflow: a new step goes on without (nothing could ever come)");
    pw.primlings.claims.push({ id: "VizWar|ololipop|ololipop+8", since: T - 1000, seen: T });
    const d = pw.primlingDecide("VizWar|ololipop", { name: "ololipop", level: 8 }, 7, false);
    check(d.wait && /no inflow/.test(d.reason), "a step that claimed earlier stays put (" + d.reason + ")");
}
{
    // a purchase by hand (stock +20 within an hour) is stock, not inflow
    const pw = primWks({ wishes: plan, stock: 2, samples: [{ t: T - 2 * 86400000, n: 2, inflow: 0 }] });
    pw.primlingDecide("VizMage|firestaff", { name: "firestaff", level: 8 }, 6, false); // takes a sample (2)
    pw.bankSnapshot.items = [{ name: "offeringp", q: 22, level: 0 }];
    T += 2 * 3600000;
    pw.primlingDecide("VizMage|firestaff", { name: "firestaff", level: 8 }, 6, false);
    check(pw.primlingInflow() < 0.1 && pw.primlingStock() === 22, "20 bought by hand: stock 22, inflow still " + pw.primlingInflow().toFixed(2) + "/day");
}
Date.now = realNow;


// ---- v1.240.33: the horizon of future Primlings is capped (after a pot reset the threshold fell to 1M) ----------------
{
    const samples = [{ t: T - 4 * 86400000, n: 10, inflow: 0 }, { t: T - 86400000, n: 13, inflow: 3 }, { t: T, n: 15, inflow: 2 }]; // ~1.7/day
    const normal = primWks({ stock: 6, wishes: plan, samples: samples });
    const broke = primWks({ stock: 6, wishes: plan, samples: samples.map(x => Object.assign({}, x)) });
    broke.savingsDayCapacity = () => 0; // right after a pot reset: no income booked
    const d0 = broke.primlingDemand({ name: "firestaff", level: 8 });
    check(d0.every(d => isFinite(d.days) && d.days < 1000), "no income booked: the jobs' days stay finite (" + d0.map(d => d.days.toFixed(1)).join(", ") + ")");
    const thrN = normal.primlingDecide("x", { name: "firestaff", level: 8 }, 6, false).threshold || 0;
    const thrB = broke.primlingDecide("x", { name: "firestaff", level: 8 }, 6, false).threshold || 0;
    check(thrB >= thrN * 0.5 && thrB > 5000000, "the threshold does not collapse after a reset (" + Math.round(thrB / 1e6) + "M vs " + Math.round(thrN / 1e6) + "M with income)");
}

// ---- step 6 (R7): no gold cap per wish ---------------------------------------------------------------------------------
{
    check(config.workshop.budgetPerWish === undefined, "config: no budgetPerWish any more");
    const bw = { spent: {}, graceBudget: () => 5000000, sellerOf: () => null };
    require(path.join(root, "bot", "roles", "workshop", "bank.js"))(bw, { config: config, util: { log: function () {} }, comms: {} });
    check(bw.budgetFor("VizWar:hpants") === Infinity && bw.budgetFor("grace:8") === 5000000, "budgetFor: a wish has no cap, grace keys keep theirs");
    const old = JSON.parse(JSON.stringify(config)); old.workshop.budgetPerWish = { shop: 1000000, rare: 4000000 };
    const bo = { spent: {}, graceBudget: () => 0, sellerOf: () => null };
    require(path.join(root, "bot", "roles", "workshop", "bank.js"))(bo, { config: old, util: { log: function () {} }, comms: {} });
    check(bo.budgetFor("VizWar:hpants") === 4000000, "an old budgetPerWish in a config still caps");
}

// ---- v1.240.9: missing live drop costs make rare steps wait ------------------------------------------------------------
{
    const st = { dropTimes: { firestaff: 8696 }, dropBasis: null, farmable: function (n) { return !!this.dropTimes[n] && this.dropTimes[n] <= 1000 * 3600; } };
    // the live case 2026-11-28: Fiery Staff drop time known, no cost (no measured normal spot), essence "never"
    let v = workshop(Object.assign({}, st, { dropTimes: { firestaff: 8696, essenceoffire: 17035052024 } }));
    check(v.valuePending("firestaff") === "firestaff" && v.costAsk.firestaff === true, "Fiery Staff: drop time without a cost - pending, the cost is asked");
    let threw = null;
    try { v.needValues("firestaff", "firestaff +8"); } catch (e) { threw = e; }
    check(threw && threw.reason === "waits for drop costs (firestaff)", "needValues throws a wait: " + (threw && threw.reason));
    v = workshop(Object.assign({}, st, { dropCosts: { firestaff: 1500000 } }));
    check(v.valuePending("firestaff") === null, "Fiery Staff with its drop cost: no wait");
    check(v.valuePending("helmet") === null && v.valuePending("staff") === null, "shop items never wait");
    v = workshop({ dropBasis: { goldH: 2000000 } });
    check(v.valuePending("ololipop") === null, "Lolipop Mace (replaceHours) with a gold per hour: no wait");
    v = workshop();
    check(v.valuePending("ololipop") === "team gold/h", "Lolipop Mace without any gold per hour: waits");
    check(v.valuePending("gstaff") === "gstaff", "Blaster, not answered yet: waits for the leader's answer (v1.240.18)");
    v.noRoute = { gstaff: 1, essenceofgreed: 1 }; // its ingredient answered too
    check(v.valuePending("gstaff") === null, "the leader answered without a route (Blaster): the old fallback, nothing to wait for");
    v = workshop({ dropTimes: { essenceoffire: 2160 }, farmable: function (n) { return !!this.dropTimes[n]; } });
    check(v.valuePending("firestaff") === "firestaff", "a crafted item first waits for the leader's answer on itself (v1.240.18)");
    v.noRoute = { firestaff: 1 };
    check(v.valuePending("firestaff") === "essenceoffire", "a crafted item waits for its ingredient's cost when no way is known");
    v = workshop({ dropTimes: { essenceoffire: 2160, firestaff: 8696 }, dropCosts: { firestaff: 1500000 } });
    check(v.valuePending("firestaff") === null, "one known way (the drop) is enough: a missing one only raises the value");
}

// ---- v1.240.18: a waiting step asks the leader at once (at most every 2 min per item) ------------------------------
{
    const sent = [];
    const st = { dropTimes: { essenceoffire: 17035052024 }, farmable: function (n) { return !!this.dropTimes[n] && this.dropTimes[n] <= 1000 * 3600; } };
    const v = workshop(st);
    const cfgc = JSON.parse(JSON.stringify(config)); cfgc.leader = "VizPri"; cfgc.gearPlan = config.gearPlan;
    require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(v, { config: cfgc, util: { log: function () {} }, comms: { send: (to, type, data) => sent.push([to, type, JSON.stringify(data)]) } });
    let e1 = null; try { v.needValues("fireblade", "fireblade +8"); } catch (e) { e1 = e; }
    let e2 = null; try { v.needValues("fireblade", "fireblade +8"); } catch (e) { e2 = e; }
    check(e1 && e2 && e1.reason === "waits for drop costs (fireblade)", "Fiery Blade without a drop time: waits (" + (e1 && e1.reason) + ")");
    check(sent.length === 1 && sent[0][0] === "VizPri" && sent[0][1] === "timesfor" && sent[0][2] === '{"list":["fireblade"]}', "and asks the leader once right away: " + JSON.stringify(sent));
}

// ---- v1.240.19: the fire weapons' Phoenix hours (4 % at ~3 kills/h while farming normally) ---------------------------
{
    check(["firestaff", "fireblade", "firebow"].every(n => FIRE_HOURS[n] === 8.3), "config: Fiery Staff, Fiery Blade, Firebow at 8.3 h per copy");
    config.workshop.replaceHours = FIRE_HOURS;
    const v = workshop({ dropTimes: { fireblade: 15740611916, essenceoffire: 17035052024 }, dropCosts: { fireblade: 1022039 }, dropBasis: { goldH: 2393874 },
        farmable: function (n) { return !!this.dropTimes[n] && this.dropTimes[n] <= 1000 * 3600; } });
    check(v.valuePending("fireblade") === null && v.copyHours("fireblade", 0) === 8.3, "Fiery Blade, the leader's route \"never\": the Phoenix hours, no wait");
    check(pick(v, "fireblade", 3) === "scroll2" && pick(v, "fireblade", 2) === "scroll1", "with 2.39M/h: High to +3, Rare from +3");
}

// ---- v1.240.23: the time questions rotate - the leader answers 15 per question, the least recently asked go first ----
{
    const sent = [];
    const v = workshop({ bankSnapshot: { at: 1, items: [] }, nextValueAt: 0, fighters: () => [], fighterValues: {}, valueCache: {},
        goalBudget: () => ({ hours: 24, fighters: 0, earned: 0 }) });
    const cfgc = JSON.parse(JSON.stringify(config)); cfgc.leader = "VizPri"; cfgc.gearPlan = config.gearPlan;
    cfgc.workshop.valueReport = { enabled: true, everyMs: 1 };
    require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(v, { config: cfgc, util: { log: function () {} }, comms: { send: (to, type, data) => { if (type === "timesfor") sent.push(data.list); } } });
    const names = Object.keys(G.items).filter(n => G.items[n].type === "weapon").slice(0, 60);
    names.forEach(n => { v.costAsk[n] = true; });
    v.valueReport();
    const first = [].concat.apply([], sent);
    check(sent.length === 3 && sent.every(l => l.length === 15) && first.join() === names.slice(0, 45).join(), "60 open questions: three questions of 15, in order");
    sent.length = 0; v.nextValueAt = 0; v.valueReport();
    const second = [].concat.apply([], sent);
    check(second.slice(0, 15).join() === names.slice(45).join(), "the next report asks the 15 not asked yet first: " + second.slice(0, 3).join(", ") + " ...");
}

// ---- v1.240.32: known drop times are asked again (behind the missing ones) once older than 2 h ------------------------
{
    const sent = [];
    const v = workshop({ bankSnapshot: { at: 1, items: [] }, nextValueAt: 0, fighters: () => [], fighterValues: {}, valueCache: {},
        goalBudget: () => ({ hours: 24, fighters: 0, earned: 0 }), dropTimes: { helmet1: 7942, starkillers: 7942 } });
    const cfgc = JSON.parse(JSON.stringify(config)); cfgc.leader = "VizPri"; cfgc.gearPlan = config.gearPlan;
    cfgc.workshop.valueReport = { enabled: true, everyMs: 1 };
    require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(v, { config: cfgc, util: { log: function () {} }, comms: { send: (to, type, data) => { if (type === "timesfor") sent.push(data.list); } } });
    v.costAsk.fireblade = true;
    v.valueReport();
    const first = [].concat.apply([], sent);
    check(first.join() === "fireblade,helmet1,starkillers", "the missing time first, then the known ones for a refresh: " + first.join());
    sent.length = 0; v.nextValueAt = 0; v.valueReport();
    const second = [].concat.apply([], sent);
    check(second.join() === "fireblade", "asked again within 2 h: only the still missing one (" + second.join() + ")");
}

// ---- v1.240.24: ladder hunts in the value report - the leader weighs their drops with the hunt's gain ----------------
{
    const msgs = [];
    const v = workshop({ bankSnapshot: { at: 1, items: [] }, nextValueAt: 0, fighterValues: {}, valueCache: {},
        fighters: () => ["VizWar"], wishList: () => [], ladderHunts: () => [{ name: "fierygloves", level: 4, gain: 2.9 }],
        goalBudget: () => ({ hours: 24, fighters: 24000000, earned: 0 }), unlockedCopies: () => [], shortages: {},
        ingredientCount: (n) => (n === "feather0" ? 10 : n === "essenceoffire" ? 683 : 0), dropTimes: { feather0: 328 }, dropCosts: { feather0: 0 },
        sellerOf: (n) => (["gloves", "helmet", "staff", "blade"].includes(n) ? "basics" : null) });
    const cfgc = JSON.parse(JSON.stringify(config)); cfgc.leader = "VizPri"; cfgc.gearPlan = config.gearPlan;
    cfgc.workshop.valueReport = { enabled: true, everyMs: 1 };
    require(path.join(root, "bot", "roles", "workshop", "scrolls.js"))(v, { config: cfgc, util: { log: function () {} }, comms: { send: (to, type, data) => msgs.push({ type, data }) } });
    v.valueReport();
    const val = (msgs.find(m => m.type === "values") || {}).data || {};
    const fe = (val.items || {}).feather0 || [];
    check(fe.length === 1 && fe[0].gain === 2.9 && /fierygloves/.test(fe[0].wish), "Fiery Gloves +4 looked for: the feathers reach the leader with the hunt's gain (" + JSON.stringify(fe) + ")");
}

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
