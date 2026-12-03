// Tests for v1.240.75 (player request 2026-12-01): gear plans edited in the web app. Ladder entries for one character,
// swap sets (gear/swap-sets.js) in place of wishes / bonus / luckSwap.items / blaster.names - the same wishes and luck
// lists as before -, the warrior's splash weapons and the mage's Blaster in the set's order, the live settings for
// ladder slots and swap sets, and the 24 h sell protection for pieces an edit drops.
// Swap sets read worst -> best like the ladders (v1.240.76).
// Run: node scripts/test-gear-edit.cjs <G data.js>
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
if (!process.argv[2]) { console.log("usage: node scripts/test-gear-edit.cjs <G data.js>"); process.exit(2); }
globalThis.G = new Function(fs.readFileSync(process.argv[2], "utf8") + "\n;return G;")();

const lad = require(path.join(root, "bot", "gear", "ladders.js"));
const swap = require(path.join(root, "bot", "gear", "swap-sets.js"));
const config = require(path.join(root, "bot", "config.js"));
const plan = config.gearPlan;
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---- ladders: an entry for one character ----
const p1 = { groups: plan.groups, ladders: { slots: clone(plan.ladders.slots) } };
p1.ladders.slots.helmet.unshift({ for: "VizWar", ladder: [["helmet", 8], ["fury", 8]] });
check(lad.laddersFor(p1, "warrior", "str", "VizWar").helmet.rungs.map((r) => r.name).join(",") === "helmet,fury", "a character's own ladder entry wins over its class's");
check(lad.laddersFor(p1, "warrior", "str", "VizWar2").helmet.rungs.map((r) => r.name).join(",") === "helmet,helmet1,fury", "another warrior keeps the class ladder");
check(lad.laddersFor(p1, "warrior", "str").helmet.rungs.length === 3, "no name given: the class ladder (the old callers)");
check(!lad.checkLadders(p1, G, null, { chars: { VizWar: "warrior" } }).length, "checkLadders: a known character's entry is fine");
check(lad.checkLadders(p1, G, null, {}).some((p) => /unknown class, group or character VizWar/.test(p)), "checkLadders: an unknown name is a problem");
const p2 = clone(p1);
p2.ladders.slots.helmet.push({ for: "VizWar", ladder: [["helmet", 8]] });
check(lad.checkLadders(p2, G, null, { chars: { VizWar: "warrior" } }).some((p) => /nobody reaches/.test(p)), "checkLadders: a character entry after its own entry is shadowed");
check(!lad.checkLadders(p2, G, null, { chars: { VizWar: null }, shadow: false }).length, "shadow: false (the bot's live check) - no shadow problems");
const p3 = clone(p1);
p3.ladders.slots.helmet[0].ladder.push(["helmet", 8.5]);
check(lad.checkLadders(p3, G, null, { chars: { VizWar: "warrior" } }).some((p) => /not \[item, level, stop\?\]/.test(p)), "checkLadders: a broken level");

// ---- swap sets: the same carried wishes and luck lists as the old config (wishes, bonus, luckSwap.items) ----
const wish = (cls) => require(path.join(root, "bot", "gear", "swap-sets.js")).chainsFor(plan, cls, G.classes[cls].main_stat, "X").map((e) => e.steps.map((s) => s.name + "+" + s.level).join(">") +
    (e.count ? " x" + e.count : "") + (e.insteadOf ? " for " + e.insteadOf : "") + (e.found ? " found" : "")).join(", ");
check(wish("warrior") === "vhammer+0 found, ololipop+7 x2, glolipop+7 x2 for ololipop", "warrior: Vampiric Hammer only if found, two orange Lolipops, green ones stand in (" + wish("warrior") + ")");
check(wish("ranger") === "pouchbow+7, alloyquiver+0", "ranger: Poucher +7 and Alloy Quiver carried (" + wish("ranger") + ")");
check(wish("mage") === "gstaff+0, wcap+0, wattire+0, wbreeches+0, wgloves+0, wshoes+0", "mage: the Blaster and a +0 Wanderer's set (" + wish("mage") + ")");
const pri = wish("priest").split(", ").sort().join(", ");
check(pri === ["cloverstud+0 x2", "jinglebell+0", "mearring+0 x2", "mshield+7", "ornamentstaff+0", "rabbitsfoot+0", "ringhs+0 x2", "santasbelt+0",
    "wattire+0", "wbreeches+0", "wcap+0", "wgloves+0", "wshoes+0"].join(", "), "priest: the luck set as before (" + pri + ")");
check(wish("rogue") === "" && wish("paladin") === "", "rogue and paladin: nothing carried");
const luck = swap.luckNames(plan, "priest", "VizPri", "int");
check(luck.length === 16 && luck.indexOf("mearring") < luck.indexOf("cloverstud") && luck.filter((n) => n === "cloverstud").length === 2 &&
    luck.filter((n) => n === "ringhs").length === 2, "priest luck list: 16 pieces, Mistletoe before the Clover Studs, pairs twice");
check(swap.luckNames(plan, "warrior", "VizWar", "str") === null, "warrior: no luck set (null - the class's own list then)");
check(swap.names(plan, "aoe", "mage", "VizMage", "int", "mainhand").join() === "gstaff", "mage Blaster names from its AoE set");
check(!swap.checkSwapSets(plan, G, null, { chars: {} }).length, "config.js's swap sets are sound (" + swap.checkSwapSets(plan, G, null, {}).join("; ") + ")");
check(JSON.stringify(swap.hints(plan, {})) === JSON.stringify([{ set: 2, rule: "aoe", without: ["ranger"] }]), "hint: the ranger only carries its AoE set");
const own = clone(plan);
own.swapSets.unshift({ for: "VizWar", rule: "aoe", slots: { mainhand: [["glolipop", 7]], offhand: [["glolipop", 7]] } });
check(swap.names(own, "aoe", "warrior", "VizWar", "str", "mainhand").join() === "glolipop" && swap.names(own, "aoe", "warrior", "VizWar2", "str", "mainhand").join() === "vhammer,ololipop,glolipop",
    "a character's own set before its class's");
const bad = clone(plan);
bad.swapSets[0].slots.mainhand.push(["helmet", 8]);
bad.swapSets[0].slots.offhand.push(["glolipop", 7, true]);
bad.swapSets.push({ for: "warrior", rule: "sometime", slots: { mainhand: [["blade", 1]] } });
bad.swapSets.push({ for: "warrior", rule: "aoe", slots: { mainhand: [["blade", 1]] } });
const found = swap.checkSwapSets(bad, G, null, {});
check(found.some((p) => /helmet is a helmet, not a mainhand/.test(p)), "checkSwapSets: an item in the wrong slot");
check(found.some((p) => /a stand-in needs a better wished piece after it/.test(p)), "checkSwapSets: a stand-in as the best piece");
check(found.some((p) => /unknown rule sometime/.test(p)), "checkSwapSets: an unknown rule");
check(found.some((p) => /nobody gets this set/.test(p)), "checkSwapSets: a second warrior AoE set is shadowed");

// ---- the warrior's splash weapons: each hand by the set's list ----
{
    const items = [{ name: "glolipop", level: 7 }, { name: "ololipop", level: 6 }, { name: "ololipop", level: 7 }, { name: "vhammer", level: 2 }, { name: "blade", level: 9 }];
    const me = { name: "VizWar", ctype: "warrior", items: items, slots: {} };
    const game = { me: () => me, data: () => G, storageGet: () => null, entities: () => ({}) };
    const w = {};
    const mk = (cfgPlan) => {
        require(path.join(root, "bot", "classes", "warrior", "agitate-mode.js"))(w, { game, config: { classes: { warrior: { agitate: {} } }, gearPlan: cfgPlan },
            util: { log() {}, quiet() {}, weaponPower: () => 1, xy: (e) => e, distanceTo: () => 0 }, gear: {}, party: {}, targeting: {}, events: {} });
        return w.splashWeapons().map((x) => x.it.name + "+" + x.it.level).join(", ");
    };
    check(mk(plan) === "vhammer+2, ololipop+7, glolipop+7, ololipop+6", "warrior: mainhand Vampiric Hammer, offhand the best orange Lolipop, then the rest by level (" + mk(plan) + ")");
    items.splice(3, 1); // no hammer
    check(mk(plan) === "ololipop+7, ololipop+6, glolipop+7", "no hammer: two orange Lolipops (" + mk(plan) + ")");
    items.splice(1, 2); // no orange one
    items.push({ name: "glolipop", level: 5 });
    check(mk(plan) === "glolipop+7, glolipop+5", "no orange one: the green ones (" + mk(plan) + ")");
    const noSet = clone(plan); noSet.swapSets = [];
    items.push({ name: "pouchbow", level: 1 });
    check(mk(noSet).split(", ")[0] === "glolipop+7" && mk(noSet).indexOf("pouchbow") !== -1, "without a set: every splash weapon, highest level first (the old way)");
}

// ---- the mage's Blaster: the set's names ----
{
    const createBlaster = require(path.join(root, "bot", "classes", "mage", "blaster.js"));
    const me = { name: "VizMage", ctype: "mage", items: [{ name: "gstaff", level: 3 }, { name: "sparkstaff", level: 5 }], slots: {} };
    let names = ["sparkstaff", "gstaff"];
    const b = createBlaster({ game: { me: () => me, path: () => null }, blasterNames: () => names, log() {} }, {});
    check(typeof b.tick === "function", "the Blaster takes deps.blasterNames");
}

// ---- live settings: ladder slots and swap sets from the web app, the sell protection ----
{
    const store = {};
    globalThis.get = (k) => (k in store ? clone(store[k]) : null);
    globalThis.set = (k, v) => { store[k] = clone(v); };
    globalThis.character = { name: "VizPri" };
    const util = { log() {}, errReason: (e) => String(e) };
    const cfg = require(path.join(root, "bot", "config.js"));
    const live = require(path.join(root, "bot", "caracal", "live-settings.js"));
    const ls = live(cfg, util, {});
    const helmetBefore = cfg.gearPlan.ladders.slots.helmet;
    const newHelmet = [{ for: "VizWar", ladder: [["helmet", 8]] }].concat(clone(helmetBefore)).map((e) => e.for === "warrior" ? { for: "warrior", ladder: [["helmet", 8], ["helmet1", 8]] } : e);
    check(ls.set("gearPlan.ladders.slots.helmet", newHelmet) === null && cfg.gearPlan.ladders.slots.helmet[0].for === "VizWar", "a ladder slot set live (with a character entry)");
    check(lad.laddersFor(cfg.gearPlan, "warrior", "str", "VizWar").helmet.rungs.length === 1, "the bot reads the new ladder at once");
    const rm = store.bot_live_settings.removed || {};
    check(Object.keys(rm).join() === "fury", "the Band of Fury dropped off the plan: protected from selling (" + Object.keys(rm).join() + ")");
    check(live.recentlyRemoved(store.bot_live_settings, "fury") && !live.recentlyRemoved(store.bot_live_settings, "fury", Date.now() + live.REMOVED_MS + 1), "protected 24 h, not longer");
    check(/value not allowed/.test(ls.set("gearPlan.ladders.slots.helmet", [{ for: "warrior", ladder: [["blade", 8]] }])), "a weapon on the helmet ladder: refused");
    check(/not a live setting/.test(ls.set("gearPlan.ladders.slots.elixir", [{ ladder: [["blade", 8]] }])), "a slot config.js has no ladder for: refused");
    check(/value not allowed/.test(ls.set("gearPlan.ladders.slots.helmet", [{ for: "Stranger", ladder: [["helmet", 8]] }])), "a character that isn't ours: refused");
    const sets2 = clone(cfg.gearPlan.swapSets);
    sets2[0].slots.mainhand = [["glolipop", 7, true], ["ololipop", 7]]; // hammer out
    check(ls.set("gearPlan.swapSets", sets2) === null && swap.names(cfg.gearPlan, "aoe", "warrior", "VizWar", "str", "mainhand").join() === "ololipop,glolipop", "swap sets set live");
    check(live.recentlyRemoved(store.bot_live_settings, "vhammer") && live.recentlyRemoved(store.bot_live_settings, "fury"), "the hammer protected too, the earlier one still");
    check(/value not allowed/.test(ls.set("gearPlan.swapSets", [{ rule: "aoe", slots: { mainhand: [["nosuchitem", 1]] } }])), "swap sets with an unknown item: refused");
    check(ls.clear("gearPlan.ladders.slots.helmet") === null && cfg.gearPlan.ladders.slots.helmet === helmetBefore, "cleared: config.js's ladder back");
    check(ls.clear("gearPlan.swapSets") === null && swap.names(cfg.gearPlan, "aoe", "warrior", "VizWar", "str", "mainhand")[0] === "vhammer", "cleared: config.js's swap sets back");
}

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
