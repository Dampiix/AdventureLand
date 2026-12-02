// Tests for the luck swap (v1.238.8, 2026-11-26): gear/luck-swap.js changes back as soon as the monsters it was for are
// dead (not before minMs, backMs at the latest), the priest's luck catch passes the dying ones, and the mage puts its
// +0 Wanderer's set on for a boss it kills with the next hit.
// Run: node scripts/test-luck-swap.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const g = globalThis;
g.window = g;
new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
g.character = { name: "VizMage", ctype: "mage" };
const CONFIG = require(path.join(root, "bot", "config.js"));
let NOW = 1795550000000;
Date.now = () => NOW;
const realImmediate = setImmediate;
const item = (name, level) => ({ name, level: level || 0 });

function world(ctype, name, items, slots, tweak) {
    const calls = [];
    const store = {};
    g.get = k => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
    g.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); return true; };
    const bag = items.concat(new Array(42).fill(null)).slice(0, 42);
    g.character = { name, id: name, ctype, type: "character", level: 72, items: bag, esize: bag.filter(i => !i).length, slots, s: {}, rip: false, q: {},
        map: "main", x: 0, y: 0, xp: 1, max_xp: 2, str: 50, int: 400, dex: 50, attack: 600, luckm: 1, goldm: 1, hp: 3000, max_hp: 3000 };
    g.equip_batch = (b) => {
        calls.push(["equip_batch", b.map(x => character.items[x.num] && character.items[x.num].name + ">" + x.slot).join(",")]);
        b.forEach(x => { const it = character.items[x.num]; const old = character.slots[x.slot]; character.slots[x.slot] = it; character.items[x.num] = old || null; });
        return Promise.resolve({ success: true });
    };
    g.equip = () => Promise.resolve({ success: true });
    g.unequip = () => Promise.resolve({ success: true });
    g.get_progression = () => ({ rows: [], routes: [] });
    g.is_on_cooldown = () => false;
    g.parent = { calculate_item_properties: (it) => Object.assign({}, G.items[it.name] || {}), entities: {}, socket: { on: () => {}, off: () => {} } };
    g.set_message = () => {}; g.game_log = () => {};
    // The game's item properties, simplified: base + upgrade x level (enough for the weapon steps).
    g.calculate_item_properties = (it) => { const d = G.items[it.name] || {}, o = {}; ["attack", "str", "dex", "int", "frequency"].forEach(k => { o[k] = (d[k] || 0) + ((d.upgrade || {})[k] || 0) * (it.level || 0); }); return o; };
    Object.keys(require.cache).filter(k => /[\\/]bot[\\/](gear|lib)[\\/]/.test(k)).forEach(k => delete require.cache[k]);
    const util0 = require(path.join(root, "bot", "lib", "util.js"));
    const util = Object.assign({}, util0, { log: (tag, text) => calls.push(["log", tag, text]), status: () => {} });
    const config = JSON.parse(JSON.stringify(CONFIG));
    // the class defaults as the loader fills them in (config wins)
    const defs = require(path.join(root, "bot", "classes", ctype, "defaults.js")).classes[ctype];
    config.classes[ctype] = Object.assign({}, defs, config.classes[ctype], { luckSwap: Object.assign({}, defs.luckSwap, (config.classes[ctype] || {}).luckSwap) });
    config.gearPlan.chainsFor = CONFIG.gearPlan.chainsFor; // functions do not survive the JSON copy
    if (tweak) tweak(config);
    config.leader = "VizPri"; config.merchant = "VizMerch";
    config.characters = { VizPri: { role: "fighter" }, VizWar: { role: "fighter" }, VizMage: { role: "fighter" }, VizMerch: { role: "merchant" } };
    const comms = { on: () => {}, send: (to, type, data) => { if (type === "wishes") calls.push(["wishes", data.list.map(x => x.name + "+" + x.level).join(",")]); } };
    const gear = require(path.join(root, "bot", "gear", "gear.js"))({ config, util, comms, supply: { requestNow: () => {} }, bus: { provide: () => {}, get: () => null } });
    return { calls, gear, config };
}
async function settle() { for (let k = 0; k < 10; k++) await new Promise(r => realImmediate(r)); }
const swaps = calls => calls.filter(c => c[0] === "equip_batch");

(async function () {
    const WSET = ["wcap", "wattire", "wbreeches", "wgloves", "wshoes"].map(n => item(n, 0));
    const MAGE_ARMOR = { helmet: item("helmet", 8), chest: item("coat", 8), pants: item("pants", 8), gloves: item("gloves", 8), shoes: item("wingedboots", 7), mainhand: item("firestaff", 7) };

    // ---- mage: the +0 set is the luck set; back as soon as the target is dead ----
    let w = world("mage", "VizMage", WSET.slice(), JSON.parse(JSON.stringify(MAGE_ARMOR)));
    check(JSON.stringify(require(path.join(root, "bot", "gear", "swap-sets.js")).luckNames(w.config.gearPlan, "mage", "VizMage", "int")) === JSON.stringify(["wcap", "wattire", "wbreeches", "wgloves", "wshoes"]) && w.config.classes.mage.luckSwap.enabled === true,
        "mage: its luck swap set gives the five Wanderer pieces, the defaults enable it");
    parent.entities = { m1: { id: "m1", mtype: "phoenix", hp: 100, dead: false } };
    check(w.gear.luckOn(null, ["m1"]) === true, "luckOn with the target's id");
    await settle();
    check(swaps(w.calls).length === 1 && swaps(w.calls)[0][1].split(",").length === 5, "all five pieces go on in one equip_batch: " + (swaps(w.calls)[0] || [])[1]);
    NOW += 200; w.gear.tick(); await settle();
    check(swaps(w.calls).length === 1 && w.gear.luckActive(), "target alive: the luck gear stays");
    delete parent.entities.m1; NOW += 100; w.gear.tick(); await settle();
    check(swaps(w.calls).length === 1, "target dead, but before minMs (500): stays");
    NOW += 300; w.gear.tick(); await settle();
    check(swaps(w.calls).length === 2 && !w.gear.luckActive() && character.slots.helmet.name === "helmet" && character.slots.shoes.name === "wingedboots",
        "target dead after minMs: back to the usual armor at once (" + (swaps(w.calls)[1] || [])[1] + ")");

    // ---- a target that lives on: backMs is the limit ----
    w = world("mage", "VizMage", WSET.slice(), JSON.parse(JSON.stringify(MAGE_ARMOR)));
    parent.entities = { m2: { id: "m2", hp: 100000 } };
    w.gear.luckOn(null, ["m2"]); await settle();
    NOW += 2900; w.gear.tick(); await settle();
    check(swaps(w.calls).length === 1, "alive after 2.9 s: still on");
    NOW += 200; w.gear.tick(); await settle();
    check(swaps(w.calls).length === 2 && !w.gear.luckActive(), "after backMs (3 s): back although it lives");

    // ---- priest: several caught monsters; a call without ids keeps the time rule ----
    w = world("priest", "VizPri", [item("wshoes", 8)], { shoes: item("wingedboots", 7), helmet: item("wcap", 8), chest: item("wattire", 8), pants: item("wbreeches", 8), gloves: item("wgloves", 8) });
    parent.entities = { a: { id: "a" }, b: { id: "b" } };
    w.gear.luckOn(null, ["a"]); w.gear.luckOn(null, ["b"]); await settle();
    check(swaps(w.calls).length === 1 && swaps(w.calls)[0][1] === "wshoes>shoes", "priest: only the shoes change (the rest of the set is worn)");
    NOW += 600; delete parent.entities.a; w.gear.tick(); await settle();
    check(swaps(w.calls).length === 1, "one of two caught monsters dead: stays");
    delete parent.entities.b; w.gear.tick(); await settle();
    check(swaps(w.calls).length === 2 && character.slots.shoes.name === "wingedboots", "both dead: back to the Winged Boots");
    w = world("priest", "VizPri", [item("wshoes", 8)], { shoes: item("wingedboots", 7) });
    parent.entities = {};
    w.gear.luckOn(); await settle(); NOW += 1000; w.gear.tick(); await settle();
    check(swaps(w.calls).length === 1 && w.gear.luckActive(), "without ids: the time only, as before");

    // ---- gear plan sets (2026-11-26): the priest's bonus Wanderer's set +0 wishes nothing while it holds the +8 set ----
    w = world("priest", "VizPri", [item("wshoes", 8)], { shoes: item("wingedboots", 7), helmet: item("wcap", 8), chest: item("wattire", 8), pants: item("wbreeches", 8), gloves: item("wgloves", 8) });
    NOW += 600000; w.gear.tick(); await settle();
    let wl = (w.calls.find(c => c[0] === "wishes") || [])[1];
    check(typeof wl === "string" && !["wcap+0", "wattire+0", "wbreeches+0", "wgloves+0", "wshoes+0"].some(n => wl.split(",").includes(n)), "priest with its +8 set (shoes in the bag): no Wanderer +0 wish (" + wl + ")");
    w = world("priest", "VizPri", [], { shoes: item("wingedboots", 7), helmet: item("wcap", 8), chest: item("wattire", 8), pants: item("wbreeches", 8), gloves: item("wgloves", 8) });
    NOW += 600000; w.gear.tick(); await settle();
    wl = (w.calls.find(c => c[0] === "wishes") || [])[1];
    check(typeof wl === "string" && wl.split(",").includes("wshoes+0") && !["wcap+0", "wattire+0", "wbreeches+0", "wgloves+0"].some(n => wl.split(",").includes(n)), "priest without any Wanderer's Shoes: only the missing piece is wished, at +0 (" + wl + ")");
    w = world("mage", "VizMage", [item("wcap", 1), item("wbreeches", 2), item("wgloves", 0), item("wshoes", 0)], JSON.parse(JSON.stringify(MAGE_ARMOR)));
    NOW += 600000; w.gear.tick(); await settle();
    wl = (w.calls.find(c => c[0] === "wishes") || [])[1];
    check(typeof wl === "string" && wl.split(",").includes("wattire+0") && !["wcap+0", "wbreeches+0", "wgloves+0", "wshoes+0"].some(n => wl.split(",").includes(n)), "mage with four pieces: the attire +0 is wished (" + wl + ")");

    // ---- spare copies go to the merchant (v1.238.13): only one finished copy per carried piece is kept ----
    const st = (n, l, stat) => Object.assign(item(n, l), stat ? { stat_type: stat } : {});
    const spares = [st("wcap", 1, "int"), st("wbreeches", 2, "int"), st("wgloves", 0), st("wshoes", 0, "int"), st("wattire", 0), st("wgloves", 0, "int"), st("wcap", 0), st("wshoes", 0), st("wattire", 0), st("wattire", 0), st("gstaff", 3)];
    w = world("mage", "VizMage", JSON.parse(JSON.stringify(spares)), JSON.parse(JSON.stringify(MAGE_ARMOR)));
    NOW += 1000; w.gear.tick(); await settle(); NOW += 30000; w.gear.tick(); await settle(); // seen for a while (new pieces are held 20 s)
    const kept = character.items.filter(Boolean).map(it => it.name + "+" + it.level + (it.stat_type ? " " + it.stat_type : "") + ":" + (w.gear.isReserved(it) ? "keep" : "give"));
    check(JSON.stringify(kept) === JSON.stringify(["wcap+1 int:keep", "wbreeches+2 int:keep", "wgloves+0:give", "wshoes+0 int:keep", "wattire+0:keep", "wgloves+0 int:keep", "wcap+0:give", "wshoes+0:give", "wattire+0:give", "wattire+0:give", "gstaff+3:keep"]),
        "mage: one copy of each Wanderer piece (the best) and the Blaster stay, the spares go: " + kept.join(", "));

    // ---- wished items stay until better copies are held (player rule 2026-11-28, v1.240.10) ----
    // The live case: the warrior's carried Lolipop wish raised to +8 - its two +7 copies were handed over and burnt.
    const lol8 = c => c.gearPlan.swapSets.forEach(s => Object.values(s.slots).forEach(l => l.forEach(r => { if (/lolipop$/.test(r[0])) r[1] = 8; })));
    const WAR = { mainhand: item("fireblade", 7), offhand: item("fireblade", 7) };
    const keepOf = w => character.items.filter(Boolean).map(it => it.name + "+" + it.level + ":" + (w.gear.isReserved(it) ? "keep" : "give")).join(", ");
    w = world("warrior", "VizWar", [item("ololipop", 7), item("ololipop", 7), item("ololipop", 0)], JSON.parse(JSON.stringify(WAR)), lol8);
    NOW += 1000; w.gear.tick(); await settle(); NOW += 30000; w.gear.tick(); await settle();
    check(keepOf(w) === "ololipop+7:keep, ololipop+7:keep, ololipop+0:give", "warrior, Lolipop wish +8: both +7 stay, the +0 goes (" + keepOf(w) + ")");
    w = world("warrior", "VizWar", [item("ololipop", 8), item("ololipop", 7), item("ololipop", 7)], JSON.parse(JSON.stringify(WAR)), lol8);
    NOW += 1000; w.gear.tick(); await settle(); NOW += 30000; w.gear.tick(); await settle();
    check(keepOf(w) === "ololipop+8:keep, ololipop+7:keep, ololipop+7:give", "one +8 for a wish of two (one per hand): the +8 and one +7 stay, the other +7 goes (" + keepOf(w) + ")");
    w = world("warrior", "VizWar", [item("ololipop", 7), item("ololipop", 0)], { mainhand: item("ololipop", 8), offhand: item("ololipop", 8) }, lol8);
    NOW += 1000; w.gear.tick(); await settle(); NOW += 30000; w.gear.tick(); await settle();
    check(keepOf(w) === "ololipop+7:give, ololipop+0:give", "two +8 worn: the +7 and the +0 may go (" + keepOf(w) + ")");

    // ---- the strongest copies per hand across orange and green (v1.240.13, the live bag 2026-11-28) ----
    w = world("warrior", "VizWar", [item("glolipop", 7), item("ololipop", 3), item("ololipop", 1), item("ololipop", 0)], JSON.parse(JSON.stringify(WAR)));
    character.str = 280; character.frequency = 1.1;
    NOW += 1000; w.gear.tick(); await settle(); NOW += 30000; w.gear.tick(); await settle();
    check(keepOf(w) === "glolipop+7:keep, ololipop+3:keep, ololipop+1:give, ololipop+0:give", "green +7, orange +3/+1/+0 for two hands: green +7 and orange +3 stay (" + keepOf(w) + ")");
    // right after a start, before the first wish report (the list was empty for 20 s)
    w = world("warrior", "VizWar", [item("ololipop", 7), item("ololipop", 7), item("ololipop", 0)], JSON.parse(JSON.stringify(WAR)), lol8);
    check(keepOf(w) === "ololipop+7:keep, ololipop+7:keep, ololipop+0:give", "at once after a start (no wish report yet): both +7 stay (" + keepOf(w) + ")");
    // two orange copies stronger than the green +7: the green one goes
    w = world("warrior", "VizWar", [item("glolipop", 7), item("ololipop", 6), item("ololipop", 6)], JSON.parse(JSON.stringify(WAR)));
    character.str = 280; character.frequency = 1.1;
    NOW += 1000; w.gear.tick(); await settle(); NOW += 30000; w.gear.tick(); await settle();
    check(keepOf(w) === "glolipop+7:give, ololipop+6:keep, ololipop+6:keep", "two orange +6 beat the green +7 by damage: the green goes (" + keepOf(w) + ")");

    // ---- no ping-pong of the stand-in (v1.240.15, the live bag 2026-11-28 19:13Z): two orange +6 beat the green +7 ----
    w = world("warrior", "VizWar", [item("ololipop", 6), item("ololipop", 5), item("ololipop", 6), item("glolipop", 7)], JSON.parse(JSON.stringify(WAR)));
    character.str = 280; character.frequency = 1.1;
    NOW += 600000; w.gear.tick(); await settle(); NOW += 30000; w.gear.tick(); await settle();
    check(keepOf(w) === "ololipop+6:keep, ololipop+5:give, ololipop+6:keep, glolipop+7:give", "orange +6, +5, +6 and green +7: the two +6 stay (" + keepOf(w) + ")");
    let gw = ((w.calls.find(c => c[0] === "wishes") || [])[1] || "").split(",").filter(n => /lolipop/.test(n)).join(",");
    check(!/glolipop/.test(gw), "and no green Lolipop is wished back (" + gw + ")");
    w = world("warrior", "VizWar", [item("ololipop", 1), item("glolipop", 7)], JSON.parse(JSON.stringify(WAR)));
    character.str = 280; character.frequency = 1.1;
    NOW += 600000; w.gear.tick(); await settle();
    gw = ((w.calls.find(c => c[0] === "wishes") || [])[1] || "").split(",").filter(n => /glolipop/.test(n)).join(",");
    check(gw === "glolipop+7", "weak oranges (+1): the green stand-in is still wished (" + gw + ")");

    // ---- carried weapons step by step (v1.240.11, player decision 2026-11-28: damage only, betterWeapons.margin) ----
    const lolWish = (bag, slots) => {
        const x = world("warrior", "VizWar", bag, slots); character.str = 280; character.frequency = 1.1; // the live warrior
        NOW += 600000; x.gear.tick(); return settle().then(() => ((x.calls.find(c => c[0] === "wishes") || [])[1] || "").split(",").filter(n => /^ololipop/.test(n)).join(","));
    };
    let lw = await lolWish([item("ololipop", 0)], { mainhand: item("glolipop", 7), offhand: item("fireblade", 7) });
    check(lw === "ololipop+1", "green +7 worn, orange +0 in the bag: the next orange step is +1 (" + lw + ")");
    lw = await lolWish([item("ololipop", 5)], { mainhand: item("glolipop", 7), offhand: item("fireblade", 7) });
    check(lw === "ololipop+6", "green +7 and orange +5: the next orange step is +6 (" + lw + ")");
    lw = await lolWish([], { mainhand: item("fireblade", 7), offhand: item("fireblade", 7) });
    check(lw === "ololipop+0", "no Lolipop at all: any orange copy helps, +0 first (" + lw + ")");
    lw = await lolWish([item("ololipop", 7), item("ololipop", 7)], { mainhand: item("fireblade", 7), offhand: item("fireblade", 7) });
    check(lw === "", "two orange +7: no Lolipop wish (" + lw + ")");
    lw = await lolWish([item("ololipop", 7)], { mainhand: item("glolipop", 7), offhand: item("fireblade", 7) });
    check(lw === "ololipop+7", "one orange +7 and the green +7: the second orange must beat the green +7 by 3 % (" + lw + ")");

    // ---- the mage's trigger (classes/mage/mage.js) ----
    const trig = [];
    function mageWith(opts) {
        g.character = Object.assign(g.character, { ctype: "mage", name: "VizMage", hp: opts.hp || 3000, max_hp: 3000, mp: 3000, max_mp: 3000 });
        Object.keys(require.cache).filter(k => /[\\/]bot[\\/](classes|lib)[\\/]/.test(k)).forEach(k => delete require.cache[k]);
        const util = require(path.join(root, "bot", "lib", "util.js"));
        const config = JSON.parse(JSON.stringify(CONFIG));
        const defs = require(path.join(root, "bot", "classes", "mage", "defaults.js")).classes.mage;
        config.classes.mage = Object.assign({}, defs, config.classes.mage, { luckSwap: Object.assign({}, defs.luckSwap, config.classes.mage.luckSwap) },
            { blaster: Object.assign({}, defs.blaster, { enabled: false }) });
        const ctx = { util, config, party: { enabled: !opts.solo, memberNames: () => ["VizPri", "VizWar", "VizMage"], teamGoal: () => null, leaderInfo: () => null },
            gear: { luckOn: (ms, ids) => { trig.push(ids.join(",")); return true; }, luckActive: () => false, holdWeapons: () => {}, equipBatch: () => Promise.resolve() },
            targeting: { diesSoon: (m, hits) => !!opts.dies && hits === 1, farmNow: () => null },
            comms: { send: () => {} }, events: { current: () => null } };
        return require(path.join(root, "bot", "classes", "mage", "mage.js"))(ctx);
    }
    g.parent.entities = {};
    trig.length = 0; mageWith({ dies: true }).fight({ id: "p1", mtype: "phoenix", hp: 500, max_hp: 160000 });
    check(trig.join("|") === "p1", "mage: a boss dying with the next hit - swap for it");
    trig.length = 0; mageWith({ dies: true }).fight({ id: "b1", mtype: "bigbird", hp: 500, max_hp: 32000 });
    check(trig.length === 0, "mage in the party, a normal monster: no swap (everyKill off)");
    trig.length = 0; mageWith({ dies: true, solo: true }).fight({ id: "b2", mtype: "bigbird", hp: 500, max_hp: 32000 });
    check(trig.join("|") === "b2", "mage alone: swap on any kill");
    trig.length = 0; mageWith({ dies: false }).fight({ id: "p2", mtype: "phoenix", hp: 90000, max_hp: 160000 });
    check(trig.length === 0, "boss not dying yet: no swap");
    trig.length = 0; mageWith({ dies: true, hp: 1000 }).fight({ id: "p3", mtype: "phoenix", hp: 500, max_hp: 160000 });
    check(trig.length === 0, "below minHp (0.6): no swap - the armor would come off");

    // ---- v1.240.58 (player decision 2026-11-30): the Holiday pieces in the priest's luck swap, all of them, +0 ----
    if (!G.items.jinglebell) G.items.jinglebell = { name: "Sleighbell Charm", type: "amulet", set: "holidays", vit: 6, speed: 4 };
    {
        const cfgP = require(path.join(root, "bot", "gear", "swap-sets.js")).luckNames(require(path.join(root, "bot", "config.js")).gearPlan, "priest", "VizPri", "int");
        check(["mearring", "ringhs", "ornamentstaff", "santasbelt", "jinglebell"].every(n => cfgP.includes(n)) && cfgP.indexOf("mearring") < cfgP.indexOf("cloverstud"),
            "config: Holiday pieces in the priest's luck swap, Mistletoe Earrings before the Clover Studs");
        const wSlots = { helmet: item("wcap", 8), chest: item("wattire", 8), pants: item("wbreeches", 8), gloves: item("wgloves", 8), shoes: item("wshoes", 8),
            mainhand: item("staffofthedead", 7), offhand: item("wbook0", 3), ring1: item("intring", 3), ring2: item("intring", 2), earring1: item("intearring", 3),
            earring2: item("intearring", 3), belt: item("intbelt", 3), amulet: item("intamulet", 3) };
        w = world("priest", "VizPri", [item("mearring"), item("mearring"), item("cloverstud"), item("cloverstud"), item("ringhs"), item("ringhs"),
            item("ornamentstaff"), item("santasbelt"), item("jinglebell")], Object.assign({}, wSlots));
        w.gear.luckOn(null, ["h1"]); await settle();
        const on = Object.keys(character.slots).map(k => k + ":" + (character.slots[k] && character.slots[k].name)).join(",");
        check(["earring1:mearring", "earring2:mearring", "ring1:ringhs", "ring2:ringhs", "mainhand:ornamentstaff", "belt:santasbelt", "amulet:jinglebell"].every(x => on.includes(x)),
            "priest: every Holiday piece goes on, Mistletoe Earrings in both earring slots (" + on + ")");
        w = world("priest", "VizPri", [item("mearring"), item("cloverstud"), item("cloverstud")], Object.assign({}, wSlots));
        w.gear.luckOn(null, ["h2"]); await settle();
        const e = [character.slots.earring1, character.slots.earring2].map(x => x && x.name).sort().join(",");
        check(e === "cloverstud,mearring", "one Mistletoe Earring: it and a Clover Stud (" + e + ")");
        w = world("priest", "VizPri", [], Object.assign({}, wSlots));
        NOW += 600000; w.gear.tick(); await settle();
        const hw = ((w.calls.find(c => c[0] === "wishes") || [])[1] || "").split(",");
        check(["santasbelt+0", "ornamentstaff+0", "ringhs+0", "mearring+0", "jinglebell+0"].every(n => hw.includes(n)), "priest wishes the Holiday pieces at +0, Santa's Belt too (" + hw.join(",") + ")");
    }

    // ---- v1.240.85 (player 2026-12-02): the same item twice in one slot is steps - Shield M +0 first, then +7 ----
    {
        const steps = (c) => { c.gearPlan.swapSets.find((x) => x.for === "priest" && x.rule === "luck").slots.offhand = [["mshield", 0], ["mshield", 7]]; };
        const pSlots = { helmet: item("wcap", 8), chest: item("wattire", 8), pants: item("wbreeches", 8), gloves: item("wgloves", 8), shoes: item("wshoes", 8) };
        w = world("priest", "VizPri", [], Object.assign({}, pSlots), steps);
        NOW += 600000; w.gear.tick(); await settle();
        let sw = ((w.calls.find(c => c[0] === "wishes") || [])[1] || "").split(",").filter(n => /^mshield/.test(n));
        check(sw.join() === "mshield+0", "no Shield M held: the first step, Shield M +0, is wished (" + sw.join() + ")");
        w = world("priest", "VizPri", [item("mshield", 0)], Object.assign({}, pSlots), steps);
        NOW += 600000; w.gear.tick(); await settle();
        sw = ((w.calls.find(c => c[0] === "wishes") || [])[1] || "").split(",").filter(n => /^mshield/.test(n));
        check(sw.join() === "mshield+7", "the +0 held: the next step, +7 - one copy, not two (" + sw.join() + ")");
    }

    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
