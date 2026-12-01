// Tests for gear plan v3 step 2 (2026-11-26): the ladder config (config.gearPlan.ladders) and gear/ladders.js.
// Every class gets exactly one ladder per slot, "{stat}" resolves, every item exists and can reach its level, the
// player's decisions are in (Wanderer's stop rungs, orb +3, Winged Boots +7, Sucker Punch / Knife Belt stop rungs),
// and checkLadders finds broken entries.
// Run: node scripts/test-ladders.cjs <G.js with "var G = {...}">
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

if (!process.argv[2]) { console.error("usage: node scripts/test-ladders.cjs <G.js>"); process.exit(2); }
new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
const config = require(path.join(root, "bot", "config.js"));
const { laddersFor, checkLadders } = require(path.join(root, "bot", "gear", "ladders.js"));
const plan = config.gearPlan;
const CLASSES = ["warrior", "ranger", "priest", "rogue", "mage", "paladin"];
const ALL_SLOTS = ["helmet", "chest", "pants", "shoes", "gloves", "cape", "orb", "ring", "earring", "amulet", "belt"];
const of = (cls) => laddersFor(plan, cls, G.classes[cls].main_stat);
const names = (l) => l.rungs.map((r) => r.name + "+" + r.level + (r.stop ? "!" : "")).join(" ");

// the config as a whole
check(plan.ladders && plan.ladders.enabled === true && plan.ladders.onSlots === undefined,
    "ladders on, every slot (step 6: no onSlots any more - enabled is the kill switch)");
check(!plan.shop && !plan.equivalent && !plan.parallel && !plan.found && !plan.wishes && !plan.bonus && Array.isArray(plan.swapSets),
    "the old plan is gone: no shop / equivalent / parallel / found, carried pieces only in swap sets (v1.240.75)");
const problems = checkLadders(plan, G, CLASSES);
check(problems.length === 0, "checkLadders: no problems" + (problems.length ? " - " + problems.join("; ") : ""));

// one ladder per slot and class
for (const cls of CLASSES) {
    const l = of(cls);
    const missing = ALL_SLOTS.filter((s) => !l[s]);
    check(!missing.length, cls + ": a ladder for every slot" + (missing.length ? " (missing " + missing.join(", ") + ")" : ""));
    check(!!l.offhand === ["ranger", "priest", "mage", "warrior", "rogue"].includes(cls), cls + ": offhand ladder for ranger (quivers), priest and mage (book), warrior and rogue (dual wield, v1.240.77)");
    check(!!l.mainhand, cls + ": a mainhand (weapon) ladder (v1.240.77)");
    const unresolved = Object.values(l).flatMap((x) => x.rungs).filter((r) => r.name.includes("{"));
    check(!unresolved.length, cls + ": every {stat} resolved");
    check(l.ring.pair && l.earring.pair && !l.helmet.pair && !l.orb.pair, cls + ": rings and earrings are pairs, the rest single");
}
// first match wins: exactly one entry claims each class per slot
for (const slot of Object.keys(plan.ladders.slots)) {
    for (const cls of CLASSES) {
        const claims = plan.ladders.slots[slot].filter((e) => e.for == null || [].concat(e.for).flatMap((x) => plan.groups[x] || [x]).includes(cls));
        check(claims.length <= 1, slot + " / " + cls + ": claimed by at most one entry (" + claims.length + ")");
    }
}

// the player's decisions (2026-11-26)
const mage = of("mage"), warrior = of("warrior"), priest = of("priest"), ranger = of("ranger"), rogue = of("rogue"), paladin = of("paladin");
check(names(mage.orb) === "orbg+1 orbofint+3 cave_loaded_die+3!", "mage orb: orbg +1, Orb of Intelligence +3, Loaded Die +3 (stop)");
check(names(warrior.orb) === "orbg+1 orbofstr+3 cave_loaded_die+3!", "warrior orb: {stat} = str");
check(names(paladin.orb).endsWith("cave_loaded_die+3!"), "paladin orb ends with the Loaded Die");
check(names(priest.orb) === "orbg+1 orbofint+3", "priest orb: no Loaded Die rung");
check(names(priest.gloves) === "gloves+8 wgloves+8! fierygloves+8 supermittens+8", "priest gloves: Wanderer's gloves a stop rung, the Fiery Gloves only when better (2026-11-27), Super Mittens last, no Mittens (v1.240.55)");
{ const r = require(require("path").join(__dirname, "..", "bot", "config.js")).gearPlan.rarity; check(r.items.unique.includes("supermittens") && r.items.farm.includes("mittens") && !r.items.rare.includes("mittens"), "rarity: Super Mittens unique (by hand only), Mittens farm (v1.240.57)"); }
check(names(warrior.gloves) === "gloves+8 gloves1+8 fierygloves+8 mittens+8 supermittens+8", "warrior gloves: Rugged, Fiery, then Mittens +8 and Super Mittens (v1.240.55)");
check(names(warrior.ring) === "strring+4 emberseal+2" && names(priest.ring) === "intring+4 glacierseal+2" && names(priest.earring) === "intearring+4 moonshardearring+2" &&
    names(priest.shoes) === "shoes+8 wshoes+8! wingedboots+7", "seals, Moonshard, Winged Boots: no stop rungs (2026-11-27)");
check(["helmet", "chest", "pants", "shoes"].every((s) => priest[s].rungs.some((r) => r.name[0] === "w" && r.stop)), "priest: every Wanderer's piece is a stop rung");
check(names(mage.shoes) === "shoes+8 wingedboots+7", "Winged Boots to +7");
check(names(ranger.ring) === "dexring+4 suckerpunch+2!", "ranger ring: Sucker Punch +2 stop rung");
check(names(mage.ring) === "intring+4 glacierseal+2", "mage ring: Ring of Intelligence +4, then the Glacier Seal +2 (2026-11-27)");
check(names(rogue.belt) === "dexbelt+4 knifebelt+0!", "rogue belt: Knife Belt stop rung");
check(names(ranger.belt) === "dexbelt+4 windbelt+2!", "ranger belt: Wind Belt +2");
check(names(ranger.offhand) === "quiver+8 t2quiver+7" && names(priest.offhand) === "wbook0+4 scribeorb+3 laughingbook+0!" && names(mage.offhand) === "wbook0+4 scribeorb+3 laughingbook+0!",
    "offhand: Quiver +8 -> Agile Quiver +7 (ranger), Book of Knowledge +4 -> Scribe Orb +3 -> Laughing Grimoire (stop) (priest, mage)");
check(names(warrior.chest) === "coat+8 coat1+7 mcape+8! vattire+8!", "warrior chest: Dracul's Attire, then Spike's Attire, no Rugged Coat +8");
check(names(warrior.helmet) === "helmet+8 helmet1+8 fury+8" && names(warrior.pants) === "pants+8 pants1+8 fallen+7",
    "warrior helmet / pants: shop, Rugged, then Band of Fury / Fallen Master +7 (no Heavy, 2026-11-27)");
check(names(priest.helmet) === "helmet+8 wcap+8! helmet1+8 cyber+8" && names(priest.chest) === "coat+8 wattire+8! coat1+8" && names(priest.pants) === "pants+8 wbreeches+8! pants1+8",
    "priest: Rugged after the Wanderer's pieces (no Heavy), Cybernetic Implants last on the helmet");
check(names(mage.helmet) === "helmet+8 mmhat+8" && names(mage.pants) === "pants+8 starkillers+8" &&
    names(mage.chest) === "coat+8" && names(mage.gloves) === "gloves+8 fierygloves+8 mittens+8 supermittens+8", "mage: no Heavy, Hunter Mage Hat, Star Killer's, Fiery Gloves (kept: no build on event items), Mittens, Super Mittens");
check(names(mage.cape) === "cape+0" && names(mage.amulet) === "intamulet+4 t2intamulet+4" && names(warrior.amulet) === "stramulet+4 t2stramulet+4", "every class: cape +0, amulet of its stat +4, then the T2 amulet +4 (v1.240.56)");
check(names(mage.earring) === "intearring+4 moonshardearring+2", "mage earring: INT earring +4, then Moonshard +2 like the priest (v1.240.56)");

// checkLadders finds broken entries
const bad = JSON.parse(JSON.stringify({ groups: plan.groups, ladders: plan.ladders }));
bad.ladders.slots.helmet.push({ for: "mage", ladder: [["helmet", 8]] }); // shadowed: mage already has one
bad.ladders.slots.orb[0].ladder.push(["notanitem", 1]);
bad.ladders.slots.amulet[0].ladder[0][1] = 9; // compound items stop at +7
bad.ladders.slots.belt[0].ladder.push(["helmet", 8]); // a helmet on the belt ladder
const found = checkLadders(bad, G, CLASSES);
check(found.some((p) => p.startsWith("helmet[" + (bad.ladders.slots.helmet.length - 1) + "]") && p.includes("nobody reaches")), "checkLadders: a shadowed entry");
check(found.some((p) => p.includes("unknown item notanitem")), "checkLadders: an unknown item");
check(found.some((p) => p.includes("cannot reach +9")), "checkLadders: a level the item can't reach");
check(found.some((p) => p.includes("is a helmet, not a belt")), "checkLadders: an item in the wrong slot");
check(Object.keys(laddersFor({ groups: plan.groups }, "mage", "int")).length === 0, "no ladders block: no ladders");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
