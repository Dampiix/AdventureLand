// Tests for v1.240.77 (player decision 2026-12-01): weapon ladders - the mainhand and the dual-wield offhand run like the
// armor ladders. The merchant's round with the real gear evaluation (weapons made from a material are left to the material
// goals), one weapon wish at a time for a dual wielder, the material goals reading the same ladders (and giving the same
// goals as the old weapon lists for today's team), the kill switch, weapon copies keeping their old sell rules.
// Run: node scripts/test-weapon-ladders.cjs <G.js with "var G = {...}"> <the game's (old_)common_functions.js>
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

if (!process.argv[3]) { console.error("usage: node scripts/test-weapon-ladders.cjs <G.js> <common_functions.js>"); process.exit(2); }
new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
const cip = new Function("G", fs.readFileSync(process.argv[3], "utf8") + "\nreturn calculate_item_properties;")(G);
globalThis.calculate_item_properties = (it, o) => cip(it, o);
const config = require(path.join(root, "bot", "config.js"));
const lad = require(path.join(root, "bot", "gear", "ladders.js"));
const items = require(path.join(root, "bot", "lib", "items.js"));
const { damageMultiplier } = require(path.join(root, "bot", "lib", "combat-math.js"));
const ev = require(path.join(root, "bot", "gear", "gear-evaluation.js"))({ G, damageMultiplier, itemProps: (it, ctype) => cip(it, { class: ctype }) });
const clone = (x) => JSON.parse(JSON.stringify(x));

function fighter(ctype, level, slots) {
    const raw = ev.rawStats(ctype, level, slots);
    const d = ev.derive(ctype, level, raw);
    return { ctype, level, slots, s: {}, stats: { str: d.str, int: d.int, dex: d.dex, vit: d.vit, for: raw.for, attack: d.attack, frequency: d.frequency,
        crit: d.crit, critdamage: d.critdamage, apiercing: d.apiercing, rpiercing: d.rpiercing, armor: d.armor, resistance: d.resistance,
        max_hp: d.max_hp, max_mp: d.max_mp } };
}
const I = (name, level, stat) => ({ name, level, stat_type: stat });
const ARMOR = { warrior: { chest: I("coat", 8, "str"), pants: I("pants", 8, "str"), gloves: I("gloves", 8, "str"), shoes: I("shoes", 8, "str") },
    mage: { offhand: I("wbook0", 3), chest: I("coat", 8, "int"), pants: I("pants", 8, "int"), gloves: I("gloves", 8, "int"), shoes: I("shoes", 8, "int") },
    priest: { chest: I("coat", 8, "int"), pants: I("pants", 8, "int"), shoes: I("shoes", 8, "int") } };
const MATERIAL = ["fireblade", "firestaff", "firebow", "swordofthedead", "staffofthedead", "daggerofthedead", "maceofthedead", "hbow"].filter((n) => G.items[n]);

// ---- 1. the config: one ladder per class in the main hand, dual wield in the offhand ----
const lw = (cls) => lad.laddersFor(config.gearPlan, cls, G.classes[cls].main_stat);
const names = (l) => l.rungs.map((r) => r.name + "+" + r.level).join(" ");
check(names(lw("warrior").mainhand) === "blade+8 swordofthedead+7 fireblade+8" && names(lw("warrior").offhand) === names(lw("warrior").mainhand),
    "warrior: Blade +8, Sword of the Dead +7, Fiery Blade +8 - in both hands (the old list, the caps as max levels)");
check(names(lw("mage").mainhand) === "staff+8 staffofthedead+7 firestaff+8" && !lad.isWeaponLadder(lw("mage").offhand.rungs, G), "mage: the staff line; its offhand stays the book ladder");
check(names(lw("priest").mainhand) === "staff+8 firestaff+8 staffofthedead+7", "priest: as its old list");
check(names(lw("ranger").mainhand) === "bow+8 hbow+7 firebow+8 crossbow+7" && names(lw("rogue").offhand) === "stinger+7 daggerofthedead+7", "ranger and rogue: their old lists");
const old = config.gearPlan.weapons;
["warrior", "priest", "ranger", "rogue", "mage"].forEach((c) => {
    const same = lw(c).mainhand.rungs.map((r) => r.name).join() === old[c].join() &&
        lw(c).mainhand.rungs.every((r) => r.level === (G.items[r.name] && !/^(blade|staff|bow|mace)$/.test(r.name) ? (config.gearPlan.weaponCaps[r.name] || config.gearPlan.weaponCaps.default) : 8));
    check(same, c + ": the ladder's items and levels are the old list with its caps (shop weapons +8 like the gear goals)");
});

// ---- 2. the round (gear/ladders.js nextRung) on weapons, with the real evaluation ----
function round(cls, slots, slot, stock, shop, skip) {
    const p = ev.profile(fighter(cls, 75, slots));
    return lad.nextRung({ ev, profile: p, slot, rungs: lw(cls)[slot].rungs, worn: slots[slot] || null, mainStat: G.classes[cls].main_stat, G,
        copies: (n) => (stock[n] || []).slice(), buyable: (n) => (shop || []).includes(n), skip: skip });
}
const skipMat = (n) => MATERIAL.includes(n);
const war = Object.assign({ mainhand: I("fireblade", 7), offhand: I("fireblade", 7) }, ARMOR.warrior);
check(round("warrior", war, "mainhand", { blade: [5] }, ["blade"], skipMat) === null && round("warrior", war, "offhand", {}, ["blade"], skipMat) === null,
    "warrior with two Fiery Blades +7: nothing for the ladder round (the Blades +8 don't beat them; fire is the material goals')");
const warBlade = Object.assign({ mainhand: I("blade", 5), offhand: I("blade", 4) }, ARMOR.warrior);
const job = round("warrior", warBlade, "offhand", { blade: [4, 5] }, ["blade"], skipMat);
check(job && job.name === "blade" && job.level === 5, "warrior with Blades +5 / +4: the offhand's next step is a Blade +5 (" + JSON.stringify(job) + ")");
const noSkip = round("warrior", warBlade, "mainhand", { fireblade: [3] }, ["blade"]);
check(noSkip && noSkip.name === "fireblade", "without the material skip the round would aim at the Fiery Blade (the material goals do that instead)");
const mage = Object.assign({ mainhand: I("firestaff", 7) }, ARMOR.mage);
check(round("mage", mage, "mainhand", { staff: [8] }, ["staff"], skipMat) === null, "mage with a Fiery Staff +7: a Staff +8 doesn't beat it");
const mageStaff = Object.assign({ mainhand: I("staff", 6) }, ARMOR.mage);
const mj = round("mage", mageStaff, "mainhand", { staff: [6] }, ["staff"], skipMat);
check(mj && mj.name === "staff" && mj.level === 7, "mage with a Staff +6: Staff +7 (" + JSON.stringify(mj) + ")");

// ---- 3. the workshop: roles/workshop/ladders.js with a stub workshop ----
function workshop(gpTweak, worn) {
    const g = globalThis;
    g.character = { items: [{ name: "blade", level: 5 }, { name: "blade", level: 4 }, { name: "fireblade", level: 5 }, null], name: "Merch" };
    const gp = clone(Object.assign({}, config.gearPlan, { chainsFor: undefined }));
    gp.chainsFor = config.gearPlan.chainsFor;
    if (gpTweak) gpTweak(gp);
    const conf = { gearPlan: gp, team: { fighters: ["War", "Mage"] }, workshop: config.workshop };
    const toWorn = (s) => { const o = {}; Object.keys(s).forEach((k) => { o[k] = { name: s[k].name, level: s[k].level, stat: s[k].stat_type || null }; }); return o; };
    const W = worn || { War: warBlade, Mage: mage };
    const wks = { classes: { War: "warrior", Mage: "mage" }, worn: { War: toWorn(W.War), Mage: toWorn(W.Mage) },
        fighterStats: { War: { at: 1, level: 75, stats: fighter("warrior", 75, W.War).stats, s: {} }, Mage: { at: 1, level: 75, stats: fighter("mage", 75, W.Mage).stats, s: {} } },
        bankSnapshot: { items: [] }, earmarks: {}, activeEarmarks: () => [], sellerOf: (n) => ["blade", "staff", "helmet", "coat", "pants", "gloves", "shoes"].includes(n) ? "basics" : null,
        crafterOf: () => null, materialItems: () => MATERIAL, fighters: () => ["War", "Mage"],
        unlockedCopies: (n) => g.character.items.filter((i) => i && i.name === n).map((i) => i.level || 0),
        noteShortage() {}, noteIngredientShortage() {} };
    require(path.join(root, "bot", "roles", "workshop", "ladders.js"))(wks, { config: conf, util: { damageMultiplier, log() {}, shortName: (n) => n, errReason: (e) => String(e) } });
    return wks;
}
let wks = workshop();
const ww = wks.ladderWishes("War").filter((w) => w.ladder === "mainhand" || w.ladder === "offhand");
check(ww.length === 1 && ww[0].name === "blade", "dual wield: one weapon wish at a time - the hand that gains most (" + JSON.stringify(ww) + ")");
check(!!wks.weaponLadder("War", "mainhand") && !!wks.weaponLadder("War", "offhand") && !!wks.weaponLadder("Mage", "mainhand") && wks.weaponLadder("Mage", "offhand") === null,
    "weaponLadder: both hands for the warrior, the main hand for the mage (its offhand is books)");
check(wks.replacedByLadder("War", { name: "blade", level: 8 }) && !wks.replacedByLadder("War", { name: "ololipop", level: 7 }), "a weapon wish goes to the ladder; the carried Lolipop stays a wish");
check(!wks.isLadderSpare({ name: "blade", level: 4 }) && !wks.isLadderSpare({ name: "fireblade", level: 5 }), "weapon copies are never ladder spares (their old sell rules stay)");
check(wks.isLadderStock({ name: "blade", level: 5 }), "a Blade +5 is kept as a base (both hands below +8)");
check(wks.ladderBaseLimit("blade") === 3, "Ponty: at most 2 + 1 Blade bases (two hands below +8)");
check(wks.ladderSlotsOfItem("blade").join() === "mainhand,offhand" && wks.ladderSlotsOfItem("wbook0").join() === "offhand", "a weapon belongs to both hands, a book to the offhand");
wks = workshop((gp) => { gp.ladders.weapons = false; });
check(wks.weaponLadder("War", "mainhand") === null && !wks.ladderSlotsOfItem("blade").length && !wks.ladderOn("mainhand") &&
    !wks.ladderWishes("War").some((w) => w.ladder === "mainhand" || w.ladder === "offhand") && !wks.replacedByLadder("War", { name: "blade", level: 8 }),
    "kill switch gearPlan.ladders.weapons = false: no weapon ladder at all (the old weapon system)");
check(wks.ladderBaseLimit("blade") === Infinity && !wks.isLadderStock({ name: "blade", level: 5 }), "...and Ponty buys weapon bases as before (no ladder limit)");
check(!!wks.laddersOf("Mage").offhand && !wks.laddersOf("War").offhand, "...the mage's book ladder stays, the warrior's weapon offhand goes");

// ---- 4. the material goals read the same ladders: today's team gets the same goals as with the old lists ----
function materialGoals(weaponsOn, worn) {
    const lw2 = workshop((gp) => { gp.ladders.weapons = weaponsOn; }, worn);
    const wk = Object.assign(lw2, { MG: config.materialGoals, materials: {}, activeTeam: () => ["War", "Mage"],
        weaponCap: (n) => config.gearPlan.weaponCaps[n] || config.gearPlan.weaponCaps.default, realOffhand: (eq) => !!(eq.offhand && eq.offhand.name !== "_twohand") });
    globalThis.parent = { X: { characters: [] } };
    require(path.join(root, "bot", "roles", "workshop", "material-goals.js"))(wk, { config: Object.assign({}, config, { gearPlan: lw2.__gp || config.gearPlan }),
        util: { weaponPower: items.weaponPower, isDoublehand: items.isDoublehand, log() {}, status() {} }, comms: {} });
    return wk.allMaterials().map((m) => m.goalState().all.map((g) => g.name + "+" + g.level + " x" + g.count).sort().join(", ")).join(" | ");
}
const team = { War: war, Mage: mage };
const before = materialGoals(false, team), after = materialGoals(true, team);
check(before === after && /fireblade\+8 x2/.test(after) && /firestaff\+8 x1/.test(after), "today's team: the same material goals as the old lists (" + after + ")");
const low = { War: Object.assign({}, war, { offhand: I("blade", 8) }), Mage: Object.assign({}, mage, { mainhand: I("staff", 8) }) };
const b2 = materialGoals(false, low), a2 = materialGoals(true, low);
check(b2 === a2, "a Blade +8 in the warrior's offhand, a Staff +8 for the mage: the same as the old lists too (" + a2 + ")");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
