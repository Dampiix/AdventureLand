// Tests for gear plan v3 step 4 (2026-11-26): the fighter's ladder equip (gear/ladder-equip.js) with the real gear
// evaluation and the game's calculate_item_properties: it puts on the evaluation's better piece, the weaker ring of a
// pair first, fills an empty slot, never goes back behind a stop rung, leaves carried pieces and slots that are off alone,
// and drops our wishes for running ladder slots (carried ones stay).
// Run: node scripts/test-ladder-equip.cjs <G.js with "var G = {...}"> <the game's common_functions.js>
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

if (!process.argv[3]) { console.error("usage: node scripts/test-ladder-equip.cjs <G.js> <common_functions.js>"); process.exit(2); }
new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
const cip = new Function("G", fs.readFileSync(process.argv[3], "utf8") + "\nreturn calculate_item_properties;")(G);
globalThis.calculate_item_properties = (it, o) => cip(it, o);
const config0 = require(path.join(root, "bot", "config.js"));
const { damageMultiplier } = require(path.join(root, "bot", "lib", "combat-math.js"));
const ev = require(path.join(root, "bot", "gear", "gear-evaluation.js"))({ G, damageMultiplier, itemProps: (it, c) => cip(it, { class: c }) });
const WEARABLE = ["weapon", "shield", "source", "quiver", "misc_offhand", "helmet", "chest", "pants", "gloves", "shoes", "cape",
    "amulet", "ring", "earring", "belt", "orb"];
const SLOTS_BY_TYPE = { weapon: ["mainhand"], shield: ["offhand"], source: ["offhand"], quiver: ["offhand"], misc_offhand: ["offhand"],
    helmet: ["helmet"], chest: ["chest"], pants: ["pants"], gloves: ["gloves"], shoes: ["shoes"], cape: ["cape"], amulet: ["amulet"],
    belt: ["belt"], orb: ["orb"], ring: ["ring1", "ring2"], earring: ["earring1", "earring2"] };
const I = (name, level, stat) => ({ name, level, stat_type: stat });

// A character wearing `slots` (live stats exactly what its gear gives) with `bag` in its bag.
function setup(ctype, level, slots, bag, opts) {
    const raw = ev.rawStats(ctype, level, slots);
    const d = ev.derive(ctype, level, raw);
    globalThis.character = Object.assign({ ctype, level, slots: Object.assign({}, slots), items: bag.slice(), s: {} },
        { str: d.str, int: d.int, dex: d.dex, vit: d.vit, for: raw.for, attack: d.attack, frequency: d.frequency, crit: d.crit,
            critdamage: d.critdamage, apiercing: d.apiercing, rpiercing: d.rpiercing, armor: d.armor, resistance: d.resistance,
            max_hp: d.max_hp, max_mp: d.max_mp });
    const ladders = Object.assign({}, config0.gearPlan.ladders, { enabled: !(opts && opts.off) });
    const config = { gearPlan: Object.assign({}, config0.gearPlan, { ladders }) };
    const carried = (opts && opts.carry) || [];
    const luckOnly = (opts && opts.luck) || [];
    const gr = { usable: () => true, isCarry: (n) => carried.includes(n), NO_EQUIP: new Set(), belowMin: () => false, overMax: () => false,
        equipBlocked: (it) => luckOnly.includes(it.name),
        bagKey: () => character.items.map((i) => i ? i.name + ":" + (i.level || 0) : "-").join("|"),
        slotsFor: (def) => SLOTS_BY_TYPE[def.type] || [] };
    require(path.join(root, "bot", "gear", "ladder-equip.js"))(gr, { config, util: { damageMultiplier }, WEARABLE });
    return gr;
}
const pick = (gr) => { const u = gr.ladderEquip(); return u ? character.items[u.num].name + "+" + (character.items[u.num].level || 0) + " -> " + u.slot : "none"; };
const MAGE = { mainhand: I("firestaff", 7), offhand: I("wbook0", 2), helmet: I("helmet", 8, "int"), chest: I("coat", 8, "int"),
    pants: I("pants", 8, "int"), gloves: I("gloves", 8, "int"), shoes: I("wingedboots", 7, "int"), amulet: I("intamulet", 3) };
const PRIEST = { mainhand: I("firestaff", 7), helmet: I("helmet", 8, "int"), chest: I("coat", 8, "int"), pants: I("pants", 8, "int"), shoes: I("shoes", 8, "int") };

// the evaluation's better piece: the Loaded Die over an Orb of Intelligence +3
{
    const gr = setup("mage", 73, Object.assign({}, MAGE, { orb: I("orbofint", 0) }), [I("orbofint", 3), I("cave_loaded_die", 0), null]);
    check(pick(gr) === "cave_loaded_die+0 -> orb", "mage: the Loaded Die +0 over the INT orb +3 (" + pick(gr) + ")");
    check(gr.ladderWants(character.items[1]) && !gr.ladderWants(character.items[0]), "mage: the die is kept for the equip pass, the orb +3 may go back");
}
// nothing better in the bag
{
    const gr = setup("mage", 73, Object.assign({}, MAGE, { orb: I("cave_loaded_die", 1) }), [I("orbofint", 3), I("helmet", 7, "int")]);
    check(pick(gr) === "none", "mage wears the die +1 and helmet +8: an orb +3 and a helmet +7 stay in the bag");
}
// a wrong main stat is the weaker piece
{
    const gr = setup("mage", 73, Object.assign({}, MAGE, { helmet: I("helmet", 6, "int") }), [I("helmet", 7, "str")]);
    check(pick(gr) === "none", "mage wears helmet +6 INT: a helmet +7 STR is not put on");
}
// a stop rung is never undone
{
    const gr = setup("priest", 70, Object.assign({}, PRIEST, { gloves: I("wgloves", 8, "int") }), [I("gloves", 8, "int"), I("gloves", 9, "int"), I("supermittens", 0)]);
    check(pick(gr) === "none", "priest wears Wanderer's gloves +8 (stop): shop gloves +8 / +9 and a found glove stay off");
    const gr2 = setup("priest", 70, Object.assign({}, PRIEST, { gloves: I("gloves", 5, "int") }), [I("wgloves", 8, "int")]);
    check(pick(gr2) === "wgloves+8 -> gloves", "priest wears gloves +5: the Wanderer's gloves +8 go on (" + pick(gr2) + ")");
    // the priest's Wanderer's cap is a rung and a luck-swap piece (carried, luck only) at once: as a rung it goes on
    const gr3 = setup("priest", 70, Object.assign({}, PRIEST, { helmet: I("helmet", 6, "int") }), [I("wcap", 8, "int")], { carry: ["wcap"], luck: ["wcap"] });
    check(pick(gr3) === "wcap+8 -> helmet", "priest: the Wanderer's cap +8 (also its luck-swap piece) goes on as a helmet rung (" + pick(gr3) + ")");
    // the mage carries the Wanderer's set for its luck swap only: not on its ladder, stays off
    const gr4 = setup("mage", 73, Object.assign({}, MAGE, { helmet: I("helmet", 5, "int") }), [I("wcap", 8, "int")], { carry: ["wcap"], luck: ["wcap"] });
    check(pick(gr4) === "none", "mage: its luck-swap Wanderer's cap is not put on (off its ladder)");
}
// pairs: the weaker ring first
{
    const gr = setup("mage", 73, Object.assign({}, MAGE, { ring1: I("intring", 4), ring2: I("intring", 2) }), [I("intring", 3)]);
    check(pick(gr) === "intring+3 -> ring2", "rings +4 / +2 worn: the ring +3 replaces the +2 (" + pick(gr) + ")");
}
// an empty slot, carried pieces, slots that are off
{
    const gr = setup("mage", 73, Object.assign({}, MAGE, { helmet: null }), [I("helmet", 0, "int")]);
    check(pick(gr) === "helmet+0 -> helmet", "no helmet: a helmet +0 goes on (" + pick(gr) + ")");
    const gr2 = setup("priest", 70, PRIEST, [I("rabbitsfoot", 0)], { carry: ["rabbitsfoot"] });
    check(pick(gr2) === "none", "priest: the carried Rabbit's Foot (luck swap) is not put on as an orb");
    const gr3 = setup("mage", 73, Object.assign({}, MAGE, { orb: I("orbofint", 0) }), [I("cave_loaded_die", 0)], { off: true });
    check(pick(gr3) === "none" && !gr3.ladderRuns("orb"), "ladders switched off (kill switch): the ladder equip does nothing");
}
// our wishes for running ladder slots are not sent
{
    const gr = setup("priest", 70, PRIEST, [], { carry: ["rabbitsfoot", "wcap"] });
    check(gr.ladderReplacesWish({ name: "orbofint", level: 1 }) && gr.ladderReplacesWish({ name: "helmet", level: 8 }),
        "priest: its orb and helmet wishes are left to the ladder round");
    check(!gr.ladderReplacesWish({ name: "rabbitsfoot", level: 0 }) && !gr.ladderReplacesWish({ name: "wcap", level: 0 }),
        "priest: carried wishes (Rabbit's Foot, Wanderer's cap for the swap) stay");
    check(gr.ladderReplacesWish({ name: "intbelt", level: 3 }) && gr.ladderReplacesWish({ name: "firestaff", level: 8 }),
        "priest: a belt wish goes to the ladders too, a weapon wish to the weapon ladder (v1.240.77)");
}

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
