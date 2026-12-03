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

// ---- v1.240.35: the upgrade plan by item groups (config.gearPlan.upgradePlan) picks scrolls and Primlings --------------
{
    const w = workshop({ dropBasis: { goldH: 3000000 } });
    const g = (n, l) => w.gradeAt(n, l);
    check(w.planFor("fireblade").name === "Fire weapons" && w.planFor("intring").name === "Stat rings", "plan rows found by item (Fire weapons, Stat rings)");
    check(w.planGrade("fireblade", 4, false) === g("fireblade", 4) && w.planGrade("fireblade", 5, false) === Math.min(g("fireblade", 5) + 1, w.scrollCap("fireblade", 5)),
        "Fiery Blade: the normal scroll to +4, one above from +5 (v1.240.38; " + w.planGrade("fireblade", 5, false) + ")");
    check(w.planGrade("ololipop", 0, false) === g("ololipop", 0) && w.planGrade("ololipop", 1, false) === g("ololipop", 1) + 1, "Lolipop Mace: normal at +0, one above from +1");
    check([0, 5].every(l => w.planGrade("ornamentstaff", l, false) === 1) && [6, 7].every(l => w.planGrade("ornamentstaff", l, false) === 2) && [0, 6, 7].every(l => !w.planPrimling("ornamentstaff", l, false)),
        "Ornament Staff: High to +6, Rare from +6, never Legendary, no Primling (v1.240.93)");
    check([0, 3, 5, 7].every(l => w.planGrade("helmet1", l, false) === g("helmet1", l)), "Rugged Helmet: always its normal scroll");
    check(w.planGrade("intring", 0, true) === w.tableGrade("intring", 0, true) + 1 && w.planGrade("intring", 3, true) === Math.min(w.tableGrade("intring", 3, true) + 2, w.scrollCap("intring", 3)),
        "INT ring compounds: one above from +0, two above from +3 (capped at " + w.scrollCap("intring", 3) + ")");
    check(!w.planPrimling("intring", 2, true) && w.planPrimling("intring", 3, true), "INT ring: a Primling only on the last step +3 -> +4");
    check(!w.planPrimling("firestaff", 6, false) && w.planPrimling("firestaff", 7, false), "Fiery Staff: a Primling from +7 -> +8 on");
    check(!w.planPrimling("helmet", 7, false) && !w.planPrimling("helmet1", 7, false) && !w.planPrimling("starkillers", 7, false), "never a Primling: shop, Rugged, einzigartig");
    const c4 = w.cheaperScroll("fireblade", 5, false);
    check(w.cheaperScroll("fireblade", 4, false) === null && c4 && c4.planned && c4.scroll === "scroll" + w.planGrade("fireblade", 5, false), "the planned scroll replaces the normal one where the plan says so (" + (c4 && c4.scroll) + ")");
    const rows = [].concat.apply([], config.gearPlan.upgradePlan.groups.map(r => r.items));
    const farmOnly = Object.keys(G.items).find(n => w.rarityOf(n) === "farm" && !rows.includes(n) && G.items[n].upgrade);
    if (farmOnly) check(w.planFor(farmOnly) === config.gearPlan.upgradePlan.defaults.farm && w.planGrade(farmOnly, 1, false) >= g(farmOnly, 1) + (w.scrollCap(farmOnly, 1) > g(farmOnly, 1) ? 1 : 0),
        "an item without a row (" + farmOnly + ") follows its tier's default");
    check(w.planFor("hpamulet") === null && w.planGrade("hpamulet", 2, true) === g("hpamulet", 2), "no tier, no row: the normal scroll");
    check(["savings.js"].every(n => !fs.existsSync(path.join(root, "bot", "roles", "workshop", n))), "the savings pot is gone");
}


// ---- v1.240.19: the fire weapons' Phoenix hours (4 % at ~3 kills/h while farming normally) ---------------------------
{
    check(["firestaff", "fireblade", "firebow"].every(n => FIRE_HOURS[n] === 8.3), "config: Fiery Staff, Fiery Blade, Firebow at 8.3 h per copy");
    config.workshop.replaceHours = FIRE_HOURS;
    const v = workshop({ dropTimes: { fireblade: 15740611916, essenceoffire: 17035052024 }, dropCosts: { fireblade: 1022039 }, dropBasis: { goldH: 2393874 },
        farmable: function (n) { return !!this.dropTimes[n] && this.dropTimes[n] <= 1000 * 3600; } });
    check(v.copyHours("fireblade", 0) === 8.3, "Fiery Blade, the leader's route \"never\": the Phoenix hours");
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
        ingredientCount: (n) => (n === "feather0" ? 10 : n === "essenceoffire" ? 683 : 0), farmCount: (n) => (n === "feather0" ? 10 : n === "essenceoffire" ? 683 : 0), dropTimes: { feather0: 328 }, dropCosts: { feather0: 0 },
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
