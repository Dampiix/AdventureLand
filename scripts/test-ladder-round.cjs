// Tests for gear plan v3 step 3 (2026-11-26): the merchant's ladder round (gear/ladders.js nextRung) with the real
// gear evaluation and the game's own calculate_item_properties. The plan's cases (docs/architecture/gear-plan-v3.md 11.3):
// the helmet example step by step, the Loaded Die +0 -> +1 with three copies, a stop rung, pairs, a base from the shop,
// nothing to do; plus short combat buffs left out of a profile.
// Run: node scripts/test-ladder-round.cjs <G.js with "var G = {...}"> <the game's common_functions.js>
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

if (!process.argv[3]) { console.error("usage: node scripts/test-ladder-round.cjs <G.js> <common_functions.js>"); process.exit(2); }
new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
const cip = new Function("G", fs.readFileSync(process.argv[3], "utf8") + "\nreturn calculate_item_properties;")(G);
const config = require(path.join(root, "bot", "config.js"));
const lad = require(path.join(root, "bot", "gear", "ladders.js"));
const { damageMultiplier } = require(path.join(root, "bot", "lib", "combat-math.js"));
const ev = require(path.join(root, "bot", "gear", "gear-evaluation.js"))({
    G, damageMultiplier, itemProps: (it, ctype) => cip(it, { class: ctype }),
});

// A fighter whose live stats are exactly what its gear gives (no residuals).
function fighter(ctype, level, slots, extra) {
    const raw = ev.rawStats(ctype, level, slots);
    const d = ev.derive(ctype, level, raw);
    const stats = { str: d.str, int: d.int, dex: d.dex, vit: d.vit, for: raw.for, attack: d.attack, frequency: d.frequency,
        crit: d.crit, critdamage: d.critdamage, apiercing: d.apiercing, rpiercing: d.rpiercing, armor: d.armor,
        resistance: d.resistance, max_hp: d.max_hp, max_mp: d.max_mp };
    if (extra) extra(stats);
    return { ctype, level, slots, stats, s: {} };
}
const I = (name, level, stat) => ({ name, level, stat_type: stat });
const BASE = {
    warrior: { mainhand: I("fireblade", 7), helmet: null, chest: I("coat", 8, "str"), pants: I("pants", 8, "str"), gloves: I("gloves", 8, "str"),
        shoes: I("shoes", 8, "str"), ring1: I("strring", 3), ring2: I("strring", 3), earring1: I("strearring", 3), earring2: I("strearring", 3),
        amulet: I("stramulet", 3), belt: I("strbelt", 3) },
    mage: { mainhand: I("firestaff", 7), offhand: I("wbook0", 2), helmet: I("helmet", 8, "int"), chest: I("coat", 8, "int"), pants: I("pants", 8, "int"),
        gloves: I("gloves", 8, "int"), shoes: I("wingedboots", 7, "int"), amulet: I("intamulet", 3), belt: I("intbelt", 2) },
    priest: { mainhand: I("firestaff", 7), helmet: I("helmet", 8, "int"), chest: I("coat", 8, "int"), pants: I("pants", 8, "int"),
        shoes: I("shoes", 8, "int"), amulet: I("intamulet", 3) },
    ranger: { mainhand: I("firebow", 7), chest: I("coat", 8, "dex"), pants: I("pants", 8, "dex"), gloves: I("gloves", 8, "dex"), shoes: I("shoes", 8, "dex") },
};
function slotsWith(cls, extra) {
    const s = {};
    Object.keys(BASE[cls]).forEach((k) => { if (BASE[cls][k]) s[k] = BASE[cls][k]; });
    Object.keys(extra || {}).forEach((k) => { if (extra[k]) s[k] = extra[k]; else delete s[k]; });
    return s;
}
// One round for a fighter: stock = { name: [levels] } (our copies), shop = names we can buy.
function round(cls, level, slots, slot, stock, shop) {
    const p = ev.profile(fighter(cls, level, slots));
    const rungs = lad.laddersFor(config.gearPlan, cls, G.classes[cls].main_stat)[lad.ladderSlotOf(slot)].rungs;
    return lad.nextRung({ ev, profile: p, slot, rungs, worn: slots[slot] || null, mainStat: G.classes[cls].main_stat, G,
        copies: (n) => (stock[n] || []).slice(), buyable: (n) => (shop || []).includes(n) });
}
const show = (it) => it ? it.name + " +" + it.level : "nothing";

// ---- 1. the player's helmet example (warrior: shop helmet +8 -> Rugged +8), step by step --------------------------
{
    let worn = I("helmet1", 5, "str");
    const stock = {};
    const steps = [];
    let ok = true;
    for (let n = 0; n < 12; n++) {
        const slots = slotsWith("warrior", { helmet: worn });
        const job = round("warrior", 70, slots, "helmet", stock, ["helmet"]);
        if (!job) break;
        const cand = I(job.name, job.level, job.stat || undefined);
        const p = ev.profile(fighter("warrior", 70, slots));
        if (ev.compare(p, "helmet", cand, worn) <= 0) ok = false;
        const maxOf = { helmet: 8, helmet1: 8 }[job.name];
        if (job.level > maxOf) ok = false;
        steps.push(show(worn) + " -> " + show(cand) + " (+" + job.gain.toFixed(2) + " %)");
        // built from a copy (the one we hold, else a bought base), delivered; the old piece comes back as a base
        const own = stock[job.name] || [];
        const used = own.filter((l) => l <= job.level).sort((a, b) => b - a)[0];
        if (used !== undefined) own.splice(own.indexOf(used), 1);
        (stock[worn.name] = stock[worn.name] || []).push(worn.level);
        worn = cand;
    }
    console.log("      helmet steps:\n        " + steps.join("\n        "));
    check(ok && steps.length >= 2, "helmet example: every delivered piece beats the worn one, no rung above its max");
    check(steps[0].startsWith("helmet1 +5 -> helmet "), "helmet example: Rugged +5 worn, no 2nd Rugged - the shop helmet first");
    check(steps.slice(1).some((s) => s.includes("-> helmet1 ")), "helmet example: the Rugged +5 comes back as a base and goes up again");
    const endWorn = worn;
    // the round ends while no second Rugged helmet is there; one drops -> it goes on to +8
    const stuck = round("warrior", 70, slotsWith("warrior", { helmet: endWorn }), "helmet", stock, ["helmet"]);
    check(!stuck || stuck.name === "helmet1", "helmet example: in the end nothing, or the Rugged again (" + show(endWorn) + " worn)");
    if (endWorn.name === "helmet1" && endWorn.level < 8) {
        const more = Object.assign({}, stock, { helmet1: (stock.helmet1 || []).concat([0]) });
        const job = round("warrior", 70, slotsWith("warrior", { helmet: endWorn }), "helmet", more, ["helmet"]);
        check(job && job.name === "helmet1" && job.level > endWorn.level, "helmet example: a 2nd Rugged drops -> it goes on (" + (job ? show(job) : "none") + ")");
    }
}

// ---- 2. the Loaded Die +0 -> +1 needs three copies ------------------------------------------------------------------
{
    const slots = slotsWith("mage", { orb: I("cave_loaded_die", 0) });
    check(round("mage", 73, slots, "orb", { cave_loaded_die: [0, 0] }, []) === null, "Loaded Die +0 worn, two spare +0: nothing (a compound needs three)");
    const job = round("mage", 73, slots, "orb", { cave_loaded_die: [0, 0, 0], orbofint: [3] }, []);
    check(job && job.name === "cave_loaded_die" && job.level === 1, "Loaded Die +0 worn, three spare +0: the die +1 (" + (job ? show(job) : "none") + ")");
    check(round("mage", 73, slotsWith("mage", { orb: I("cave_loaded_die", 3) }), "orb", { cave_loaded_die: [0, 0, 0, 0, 0, 0, 0, 0, 0] }, []) === null,
        "Loaded Die +3 worn: nothing (max)");
    // a cavefound die (marked "p"): never worked on, but delivered as it is (live test 2026-11-26)
    const p0 = ev.profile(fighter("mage", 73, slotsWith("mage", {})));
    const rungs = lad.laddersFor(config.gearPlan, "mage", "int").orb.rungs;
    const found = lad.nextRung({ ev, profile: p0, slot: "orb", rungs, worn: null, mainStat: "int", G, copies: () => [], fixed: (n) => n === "cave_loaded_die" ? [0] : [],
        buyable: () => false });
    check(found && found.name === "cave_loaded_die" && found.level === 0, "empty orb, only a cavefound die +0: the die as it is (" + (found ? show(found) : "none") + ")");
    const fixedLow = lad.nextRung({ ev, profile: ev.profile(fighter("mage", 73, slotsWith("mage", { orb: I("cave_loaded_die", 0) }))), slot: "orb", rungs,
        worn: I("cave_loaded_die", 0), mainStat: "int", G, copies: () => [], fixed: () => [0, 0, 0], buyable: () => false });
    check(fixedLow === null, "die +0 worn, three cavefound +0: no +1 from them (marked copies are never compounded)");
    const fromOrb = round("mage", 73, slotsWith("mage", { orb: I("orbofint", 1) }), "orb", { cave_loaded_die: [0] }, []);
    check(fromOrb && fromOrb.name === "cave_loaded_die" && fromOrb.level === 0, "INT orb +1 worn, one Loaded Die: the die +0 (" + (fromOrb ? show(fromOrb) : "none") + ")");
}

// ---- 3. a stop rung ------------------------------------------------------------------------------------------------
{
    const worn = slotsWith("priest", { gloves: I("wgloves", 8, "int") });
    check(round("priest", 70, worn, "gloves", { gloves: [8] }, ["gloves"]) === null, "priest wears Wanderer's gloves +8 (stop): shop gloves never come back");
    const fresh = slotsWith("priest", { gloves: I("gloves", 5, "int") });
    const job = round("priest", 70, fresh, "gloves", { wgloves: [0] }, ["gloves"]);
    check(job && job.name === "wgloves", "priest wears gloves +5, a Wanderer's copy in stock: the Wanderer's gloves (" + (job ? show(job) : "none") + ")");
}

// ---- 4. pairs: the weaker ring first ---------------------------------------------------------------------------------
{
    const slots = slotsWith("warrior", { helmet: I("helmet", 8, "str"), ring1: I("strring", 4), ring2: I("strring", 2) });
    const stock = { strring: [3, 3, 3, 2] };
    const r1 = round("warrior", 70, slots, "ring1", stock, []), r2 = round("warrior", 70, slots, "ring2", stock, []);
    check(r1 === null, "rings: the +4 ring is at max - nothing for ring1");
    check(r2 && r2.name === "strring" && r2.level === 3, "rings: the +2 ring gets a +3 (" + (r2 ? show(r2) : "none") + ")");
}

// ---- 5. a base from the shop, 6. nothing to do ----------------------------------------------------------------------
{
    const job = round("ranger", 60, slotsWith("ranger", { helmet: null }), "helmet", {}, ["helmet"]);
    check(job && job.name === "helmet" && job.level === 0 && job.stat === "dex", "ranger without a helmet: a shop helmet +0 with DEX (" + (job ? show(job) + " " + job.stat : "none") + ")");
    check(round("ranger", 60, slotsWith("ranger", { helmet: null }), "helmet", {}, []) === null, "nothing to buy, nothing held: no job");
    check(round("mage", 73, slotsWith("mage", {}), "helmet", { helmet: [5, 6] }, ["helmet"]) === null, "mage wears helmet +8: nothing to do");
}

// ---- 7. short combat buffs stay out of the profile --------------------------------------------------------------------
{
    const slots = slotsWith("mage", { orb: I("cave_loaded_die", 0) });
    const plain = ev.profile(fighter("mage", 73, slots));
    const buffed = fighter("mage", 73, slots, (st) => { st.frequency += 0.8; });
    buffed.s = { energized: {} };
    const p = ev.profile(buffed);
    check(Math.abs(p.res.frequencyAdd) < 1e-9 && p.res.shortBuffs.includes("energized"), "energized (+0.8 frequency, 0.8 s) is left out of the profile");
    check(Math.abs(ev.value(p, p.slots).dps - ev.value(plain, plain.slots).dps) < 1e-6, "the buffed profile values gear like the plain one");
    const day = fighter("mage", 73, slots, (st) => { st.attack *= 1.03; });
    day.s = { halloween2: {} };
    check(Math.abs(ev.profile(day).res.outputAdd - 3) < 1e-9, "Halloween Spirit (+3 output, 8 h) stays in the profile");
}

// ---- 8. the workshop part (roles/workshop/ladders.js) with a stub workshop ------------------------------------------
{
    const g = globalThis;
    g.calculate_item_properties = (it, o) => cip(it, o);
    g.character = { items: [{ name: "cave_loaded_die", level: 0 }, { name: "cave_loaded_die", level: 0 }, { name: "cave_loaded_die", level: 0 },
        { name: "helmet", level: 3, stat_type: "str" }, null], name: "Merch" };
    const cfg = JSON.parse(JSON.stringify({ team: config.team }));
    const gp = Object.assign({}, config.gearPlan, { ladders: Object.assign({}, config.gearPlan.ladders, { enabled: true }) });
    const conf = { gearPlan: gp, team: { fighters: ["Mage", "Priest"] } };
    const slots = slotsWith("mage", { orb: I("cave_loaded_die", 0) });
    const live = fighter("mage", 73, slots);
    const worn = {}; Object.keys(slots).forEach((k) => { worn[k] = { name: slots[k].name, level: slots[k].level, stat: slots[k].stat_type || null }; });
    const wks = { classes: { Mage: "mage", Priest: "priest" }, worn: { Mage: worn, Priest: { gloves: { name: "wgloves", level: 8, stat: "int" } } },
        fighterStats: { Mage: { at: 1, level: 73, stats: live.stats, s: {} } }, bankSnapshot: { items: [] }, earmarks: {},
        activeEarmarks: () => [], sellerOf: (n) => n === "helmet" ? "basics" : null, craftableFromStock: () => false,
        unlockedCopies: (n) => g.character.items.filter((i) => i && i.name === n).map((i) => i.level || 0) };
    const logs = [];
    require(path.join(root, "bot", "roles", "workshop", "ladders.js"))(wks, { config: conf, util: { damageMultiplier, log: (t, m) => logs.push(m), shortName: (n) => n, errReason: (e) => String(e) } });
    const wl = wks.ladderWishes("Mage");
    check(wl.length === 1 && wl[0].name === "cave_loaded_die" && wl[0].level === 1 && wl[0].ladder === "orb" && wl[0].full,
        "workshop: the mage's ladder wish is the Loaded Die +1 (" + JSON.stringify(wl) + ")");
    check(logs.some((m) => m.includes("ladder Mage orb: cave_loaded_die+1 beats cave_loaded_die+0")), "workshop: the ladder job is logged once");
    check(wks.replacedByLadder("Mage", { name: "orbofint", level: 2 }) && wks.replacedByLadder("Mage", { name: "intring", level: 3 }) &&
        wks.replacedByLadder("Mage", { name: "firestaff", level: 8 }), "workshop: the mage's own orb, ring and weapon wishes are replaced (weapon ladders, v1.240.77)");
    check(!wks.replacedByLadder("Priest", { name: "rabbitsfoot", level: 0 }), "workshop: the priest's carried Rabbit's Foot (luck swap) stays a wish");
    check(wks.isLadderStock({ name: "cave_loaded_die", level: 0 }) && wks.isLadderStock({ name: "cave_loaded_die", level: 4 }),
        "workshop: Loaded Die copies are kept - up to +3 as bases, a +4 to deliver as it is");
    check(!wks.isLadderSpare({ name: "helmet", level: 3 }) && !wks.isLadderSpare({ name: "intring", level: 1 }),
        "workshop: a needed shop helmet is no spare; jewelry is never a ladder spare (own rules)");
    check(wks.isLadderStock({ name: "helmet", level: 3 }), "workshop: a shop helmet +3 is kept as a base (helmet slot on)");
    gp.ladders.enabled = false;
    check(!wks.ladderRuns("Mage", "orb") && wks.ladderWishes("Mage").length === 0 && !wks.isLadderStock({ name: "cave_loaded_die", level: 0 }),
        "workshop: ladders switched off - no ladder wishes, no ladder stock");
}

// ---- 8b. set bonuses add up (live 2026-11-26: the warrior with 3 Rugged pieces) -------------------------------------
{
    const rugged = slotsWith("warrior", { helmet: I("helmet1", 8, "str"), pants: I("pants1", 7, "str"), gloves: I("gloves1", 8, "str") });
    const raw = ev.rawStats("warrior", 70, rugged);
    check(raw.armor >= 20 && raw.str >= 1, "3 Rugged pieces: the 3-piece armor and the 2-piece STR both count");
    const p = ev.profile(fighter("warrior", 70, rugged));
    check(ev.compare(p, "helmet", I("helmet", 8, "str"), I("helmet1", 8, "str")) < 0, "a shop helmet +8 does not beat a worn Rugged helmet +8 (set kept)");
    const job = round("warrior", 70, rugged, "helmet", { helmet: [8] }, ["helmet"]);
    check(job === null, "warrior in 3 Rugged pieces at max: no shop helmet job (" + (job ? show(job) : "none") + ")");
}

// ---- 9. hunts: better rungs we can't build yet (player decision 2026-11-26, the Rugged / Heavy helmet example) -------
{
    const rungs = [{ name: "helmet", level: 8 }, { name: "helmet1", level: 8 }, { name: "hhelmet", level: 8 }];
    const worn = I("helmet1", 5, "str");
    const p = ev.profile(fighter("warrior", 70, slotsWith("warrior", { helmet: worn })));
    const hunts = [];
    const job = lad.nextRung({ ev, profile: p, slot: "helmet", rungs, worn, mainStat: "str", G, copies: () => [], buyable: (n) => n === "helmet", hunts });
    console.log("      Rugged +5 worn, nothing held: job " + (job ? show(job) : "none") + ", hunts " + hunts.map(show).join(", "));
    check(hunts.length === 2 && hunts[0].name === "hhelmet" && hunts[1].name === "helmet1" && hunts[1].level === 6,
        "hunts: the Heavy helmet and the Rugged +6 in parallel (both beat the worn Rugged +5)");
    check(job && job.name === "helmet", "hunts: meanwhile the shop helmet is built (the reachable rung)");
    const h2 = [];
    const job2 = lad.nextRung({ ev, profile: p, slot: "helmet", rungs, worn, mainStat: "str", G, copies: (n) => n === "hhelmet" ? [0] : [], buyable: () => false, hunts: h2 });
    check(job2 && job2.name === "hhelmet" && h2.length === 0, "hunts: a Heavy copy in stock - the Heavy helmet is built, nothing behind it to hunt");
    const h3 = [];
    lad.nextRung({ ev, profile: ev.profile(fighter("warrior", 70, slotsWith("warrior", { helmet: I("helmet", 8, "str") }))), slot: "helmet",
        rungs: lad.laddersFor(config.gearPlan, "warrior", "str").helmet.rungs, worn: I("helmet", 8, "str"), mainStat: "str", G, copies: () => [], buyable: (n) => n === "helmet", hunts: h3 });
    check(h3.some((h) => h.name === "helmet1" && h.level === 8) && !h3.some((h) => h.name === "hhelmet") && h3.some((h) => h.name === "fury"),
        "hunts: shop helmet +8 worn, nothing held - look for Rugged +8 and Band of Fury in parallel, no Heavy (" + h3.map(show).join(", ") + ")");

    // the workshop part: hunts, the farm list, the base limit; Ponty's base rule
    const g = globalThis;
    g.character = { items: [{ name: "helmet1", level: 0 }, null], name: "Merch" };
    const gp = Object.assign({}, config.gearPlan, { ladders: Object.assign({}, config.gearPlan.ladders, { enabled: true }) });
    const slots = slotsWith("warrior", { helmet: I("helmet", 8, "str") });
    const live = fighter("warrior", 70, slots);
    const worn2 = {}; Object.keys(slots).forEach((k) => { worn2[k] = { name: slots[k].name, level: slots[k].level, stat: slots[k].stat_type || null }; });
    const shortages = [];
    const wks = { classes: { War: "warrior" }, worn: { War: worn2 }, fighterStats: { War: { at: 1, level: 70, stats: live.stats, s: {} } }, bankSnapshot: { items: [] },
        activeEarmarks: () => [], sellerOf: (n) => n === "helmet" ? "basics" : null, craftableFromStock: () => false, tokenOffer: () => null, fighters: () => ["War"],
        noteShortage: (n) => shortages.push(n), unlockedCopies: (n) => g.character.items.filter((i) => i && i.name === n).map((i) => i.level || 0) };
    require(path.join(root, "bot", "roles", "workshop", "ladders.js"))(wks, { config: { gearPlan: gp, team: { fighters: ["War"] } },
        util: { damageMultiplier, log: () => {}, shortName: (n) => n, errReason: String } });
    const wl = wks.ladderWishes("War");
    check(wl.length === 1 && wl[0].name === "helmet1" && wl[0].level === 8, "workshop: a Rugged +0 held - the round builds it to +8 (" + JSON.stringify(wl) + ")");
    g.character.items = [null];
    const wks2 = Object.assign({}, wks);
    require(path.join(root, "bot", "roles", "workshop", "ladders.js"))(wks2, { config: { gearPlan: gp, team: { fighters: ["War"] } },
        util: { damageMultiplier, log: () => {}, shortName: (n) => n, errReason: String } });
    const hs = wks2.ladderHunts("War");
    check(hs.some((h) => h.name === "helmet1" && h.level === 8) && wks2.ladderWishes("War").length === 0, "workshop: no Rugged held - nothing to build, a Rugged +8 to look for (" + JSON.stringify(hs) + ")");
    check(shortages.includes("helmet1"), "workshop: the Rugged helmet (a drop) goes on the farm list");
    check(wks2.isLadderItem("helmet1") && wks2.ladderBaseLimit("helmet1") === 2 && wks2.ladderBaseLimit("intring") === Infinity,
        "workshop: base limit for the Rugged helmet: one warrior slot + 1 = 2; compound items keep their own rule");
    // Ponty's base rule with the limit (only the parts the limit decides)
    const pw = Object.assign({}, wks2, { worn: { War: worn2 } });
    require(path.join(root, "bot", "roles", "workshop", "ponty.js"))(pw, { config: { workshop: {}, market: {} }, util: {} });
    check(pw.wantsAsBase("helmet1", 0, 7, 1, [0, 3]) === false, "Ponty: two Rugged bases below +7 held - no third bought");
    check(pw.wantsAsBase("helmet1", 7, 7, 1, [0, 3]) === true, "Ponty: a Rugged +7 (a finished piece) is still bought");
    // armor boxes held: a base when the box may be opened, a hunt while the box is on exchange.hold
    const boxCfg = (hold) => ({ gearPlan: gp, team: { fighters: ["War"] }, workshop: { exchange: { onDemand: ["armorbox"], hold: hold } } });
    const boxed = (hold) => {
        const w = Object.assign({}, wks2, { heldBoxFor: (n) => n === "helmet1" });
        require(path.join(root, "bot", "roles", "workshop", "ladders.js"))(w, { config: boxCfg(hold), util: { damageMultiplier, log: () => {}, shortName: (n) => n, errReason: String } });
        return w;
    };
    // an armor box is no base (player decision 2026-11-26: what comes out is chance), on hold or not
    [boxed([]), boxed(["armorbox"])].forEach((w, i) => {
        check(!w.ladderWishes("War").some((x) => x.name === "helmet1") && w.ladderHunts("War").some((h) => h.name === "helmet1"),
            "armor box held" + (i ? " (on hold)" : "") + ": no Rugged job - the Rugged helmet is hunted");
    });
}

// ---- 10. ladder stock: only what can still bring a fighter further (2026-11-26: 14 Wanderer's +0 filled the bank) ----
{
    const g = globalThis;
    const gp = Object.assign({}, config.gearPlan, { ladders: Object.assign({}, config.gearPlan.ladders, { enabled: true }) });
    const attire = [0, 0, 0, 0, 0, 0, 0].map(() => ({ name: "wattire", level: 0 }));
    g.character = { items: attire.concat([{ name: "helmet", level: 7, stat_type: "str" }, { name: "helmet", level: 0 }, null]), name: "Merch" };
    const mk = (worn) => {
        const w = { classes: { Pri: "priest", War: "warrior" }, worn, fighterStats: {}, bankSnapshot: { items: [] }, activeEarmarks: () => [],
            sellerOf: () => null, craftableFromStock: () => false, fighters: () => ["Pri", "War"],
            unlockedCopies: (n) => g.character.items.filter((i) => i && i.name === n && !i.l && !i.p).map((i) => i.level || 0) };
        require(path.join(root, "bot", "roles", "workshop", "ladders.js"))(w, { config: { gearPlan: gp, team: { fighters: ["Pri", "War"] } },
            util: { damageMultiplier, log: () => {}, shortName: (n) => n, errReason: String } });
        return w;
    };
    const wornPri8 = { Pri: { chest: { name: "wattire", level: 8, stat: "int" }, helmet: { name: "wcap", level: 8, stat: "int" } }, War: { helmet: { name: "helmet1", level: 7, stat: "str" } } };
    const a = mk(wornPri8);
    check(attire.every((it) => !a.isLadderStock(it)) && a.isLadderSpare(attire[0]), "priest wears Wanderer's Attire +8 (its max): the +0 copies are spares");
    const b = mk({ Pri: { chest: { name: "coat", level: 8, stat: "int" } }, War: wornPri8.War });
    const kept = attire.filter((it) => b.isLadderStock(it)).length;
    check(kept === 2, "priest wears a coat +8: of seven equal Attire +0 only need + 1 = 2 are kept (" + kept + ")");
    check(b.isLadderStock(g.character.items[7]), "warrior wears Rugged +7 (below its max): a shop helmet +7 stays a base for the leapfrog");
    const c = mk({ Pri: wornPri8.Pri, War: { helmet: { name: "helmet1", level: 8, stat: "str" } } });
    check(!c.isLadderStock(g.character.items[7]) && c.isLadderSpare(g.character.items[7]), "warrior wears Rugged +8 (its max): the shop helmet +7 is a spare");
}

// ---- 11. crafted rungs are crafted (2026-11-27: "everything craftable is crafted") ---------------------------------
{
    const g = globalThis;
    g.character = { items: [null], name: "Merch" };
    const gp = Object.assign({}, config.gearPlan, { ladders: Object.assign({}, config.gearPlan.ladders, { enabled: true }) });
    const slots = slotsWith("mage", { gloves: I("gloves", 8, "int") });
    const live = fighter("mage", 73, slots);
    const worn = {}; Object.keys(slots).forEach((k) => { worn[k] = { name: slots[k].name, level: slots[k].level, stat: slots[k].stat_type || null }; });
    const mk = (have) => {
        const notes = [];
        const w = { classes: { Mage: "mage" }, worn: { Mage: worn }, fighterStats: { Mage: { at: 1, level: 73, stats: live.stats, s: {} } },
            bankSnapshot: { items: [] }, activeEarmarks: () => [], fighters: () => ["Mage"], sellerOf: (n) => ["gloves", "shoes"].includes(n) ? "basics" : null,
            craftableFromStock: () => false, crafterOf: (n) => G.craft[n] ? "craftsman" : null, ingredientCount: (n) => have(n),
            ingredientBuildable: () => false, materialHold: () => null, tokenOffer: () => null, noteShortage: () => {},
            noteIngredientShortage: (n, l, need, forItem) => notes.push(n + " for " + forItem), unlockedCopies: () => [] };
        require(path.join(root, "bot", "roles", "workshop", "ladders.js"))(w, { config: { gearPlan: gp, team: { fighters: ["Mage"] } },
            util: { damageMultiplier, log: () => {}, shortName: (n) => n, errReason: String } });
        return { w, notes };
    };
    const a = mk(() => 999);
    const wa = a.w.ladderWishes("Mage");
    check(wa.some((x) => x.name === "fierygloves"), "every Fiery Gloves ingredient held: the round crafts them (" + JSON.stringify(wa.map((x) => x.name + "+" + x.level)) + ")");
    const b = mk(() => 0);
    const wb = b.w.ladderWishes("Mage"), hb = b.w.ladderHunts("Mage");
    check(!wb.some((x) => x.name === "fierygloves") && hb.some((x) => x.name === "fierygloves"), "ingredients missing: the Fiery Gloves are hunted, no job");
    check(b.notes.some((n) => n.endsWith("for fierygloves")), "ingredients missing: they go on the farm list (" + b.notes.filter((n) => n.endsWith("fierygloves")).join(", ") + ")");
    const c = mk(() => 999);
    c.w.materialHold = () => "essenceoffire goes to the weapon goals first";
    check(!c.w.ladderCraftReady("fierygloves").ready, "a material kept for a higher priority (materialHold): not ready");
    // v1.240.94: an ingredient on the hold list
    const d = mk(() => 0);
    d.w.heldIngredient = (n) => n === "fierygloves" ? "feather0" : null;
    const wd = d.w.ladderWishes("Mage");
    check(!wd.some((x) => x.name === "fierygloves") && !d.notes.some((n) => n.endsWith("for fierygloves")) && d.w.ladderCraftReady("fierygloves").hold === "feather0 is on the hold list",
        "Magical Feather on the hold list: no Fiery Gloves job, and nothing is farmed for them");
}

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
