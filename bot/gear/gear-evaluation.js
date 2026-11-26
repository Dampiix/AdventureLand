// =====================================================================
// gear/gear-evaluation.js - which of two pieces is better for a fighter (gear plan v3, player idea 2026-11-26).
// Not the guide, not guessed weights: the game's own formulas. A profile is built once from the fighter's live stats
// and worn gear; any other set of worn pieces is then valued with the server's stat code (node_server.js
// calculate_player_stats) and the damage formula:
//   - per piece the client's calculate_item_properties (level growth, grades, stat scroll), set bonuses (G.sets),
//     the class's weapon-type modifiers (mainhand / doublehand / offhand);
//   - what the gear doesn't explain (monster achievements, buffs, elixirs) is a per-stat residual from the live
//     numbers and stays the same for every candidate; flat attack (achievements) is added before the output %,
//     the conditions' output % (Halloween Spirit +3) is read from live.s;
//   - attack = class attack + item attack x main stat / 20 + flat attack (paladin: str / 20 + int / 40; priest x 1.6; x output %),
//     frequency += level / 164 + dex / 640 (to 160, then / 925) + int / 1575, armor += str, resistance += int;
//   - damage per second = attack x frequency x (1 + crit % x (1 + critdamage %)) x damage_multiplier(target defense -
//     piercing) (a crit is x (2 + critdamage / 100)); the priest: heal (= attack) x frequency.
//   - weapon abilities: burn (chance attr0 % x the map's burn_multiplier, a proc adds BURN_FACTOR x the hit over 5 s);
// Player decision 2026-11-26: the plan's comparisons run without a target (defense 0, no map bonus) - only the
// fighter's own stats, so zones and monster armor don't change what is better. A target can still be passed for tests.
// Ties (within 0.1 %): armor, resistance, max hp. Luck, gold, xp and MP are not valued (on purpose, for now).
// Interface: createGearEvaluation(deps) -> { profile(live), stats(profile, slots), value(profile, slots, target),
//            compare(profile, slot, a, b, target), firstBetterLevel(profile, slot, item, maxLevel, target) }
//   deps: G, itemProps(item, ctype) -> calculate_item_properties, damageMultiplier(defense), burnFactor (optional)
//   live: { ctype, level, map, slots: { slot: item }, stats: { str, int, dex, vit, for, attack, frequency, crit, critdamage,
//           apiercing, rpiercing, armor, resistance, max_hp, max_mp }, s: character.s } - the character as the client has it
// =====================================================================

// Burn damage per proc in hits of the setting hit: measured 2026-11-26 on VizMage vs Phoenix (15 min, 330 attacks,
// 24 burns): an uninterrupted burn ticks 20.6 times at intensity / 5 (every ~246 ms over 5 s) = 4.12 x the hit; the
// intensity is the hit after resistance, crits included. Burn added 26.2 % to the attack damage there.
const BURN_FACTOR = 4.12;
const SLOTS = ["helmet", "chest", "pants", "shoes", "gloves", "cape", "mainhand", "offhand", "ring1", "ring2", "earring1",
    "earring2", "amulet", "belt", "orb", "elixir"];
const PRIMARY = ["str", "int", "dex", "vit", "for"];
// Gear sums kept per stat (the server's apply_stats: attack goes to a_attack, frequency counts / 100).
const SUMS = PRIMARY.concat(["a_attack", "frequency", "crit", "critdamage", "apiercing", "rpiercing", "armor", "resistance",
    "hp", "mp", "output", "speed"]);

module.exports = function createGearEvaluation(deps) {
    const G = deps.G;
    const itemProps = deps.itemProps;
    const dm = deps.damageMultiplier;
    // Burn damage of one proc in units of the hit that set it, see BURN_FACTOR.
    const burnFactor = typeof deps.burnFactor === "number" ? deps.burnFactor : BURN_FACTOR;
    const BURN_MS = 5000;
    // Conditions shorter than this are combat buffs (energized, warcry, power ...), left out of the profile.
    const shortBuffMs = typeof deps.shortBuffMs === "number" ? deps.shortBuffMs : 10 * 60 * 1000;

    function cls(ctype) { return G.classes[ctype] || G.classes.merchant; }
    function round(x) { return Math.round(x); }

    // The class's base at a level (server: class_def.stats + level x lstats with the 40 / 55 / 65 / 80 steps).
    function baseStats(ctype, level) {
        const c = cls(ctype), out = {};
        SUMS.forEach(function (k) { out[k] = 0; });
        ["frequency", "crit", "critdamage", "apiercing", "rpiercing", "armor", "resistance", "output", "speed"].forEach(function (k) {
            out[k] = c[k] || 0;
        });
        out.a_attack = 0;
        out.attack0 = c.attack || 0; // the server starts player.attack at the class's attack (mage 30)
        Object.keys(c.stats || {}).forEach(function (s) {
            const l = (c.lstats || {})[s] || 0;
            let v = c.stats[s] + level * l;
            if (level > 40) v += (level - 40) * l;
            if (level > 55) v += (level - 55) * l;
            if (level > 65) v += (level - 65) * l;
            if (level > 80) v -= (level - 80) * l;
            out[s] = Math.floor(v);
        });
        out.max_hp = c.hp || 0;
        out.max_mp = c.mp || 0;
        return out;
    }
    function apply(out, prop) {
        Object.keys(prop || {}).forEach(function (k) {
            const v = prop[k];
            if (typeof v !== "number") return;
            if (k === "attack") out.a_attack += v;
            else if (k === "frequency") out.frequency += v / 100;
            else if (k === "hp") out.hp += v;
            else if (k === "mp") out.mp += v;
            else if (out[k] !== undefined) out[k] += v;
        });
    }
    // What the worn pieces add (server: the slot loop, the weapon-type modifiers, the sets).
    function gearPart(ctype, slots) {
        const c = cls(ctype), out = {}, sets = {}, abilities = {};
        SUMS.forEach(function (k) { out[k] = 0; });
        out.itemAttack = 0;
        // A two-hander (the class's doublehand types: great_staff for the mage, wand for the priest, axe / bow ... for the
        // warrior) leaves no offhand - the game unequips it (weapon comparison, 2026-11-27).
        const mh = slots.mainhand && G.items[slots.mainhand.name];
        const twoHanded = !!(mh && mh.type === "weapon" && (c.doublehand || {})[mh.wtype]);
        SLOTS.forEach(function (slot) {
            const it = slots[slot];
            if (!it || !G.items[it.name]) return;
            if (slot === "offhand" && twoHanded) return;
            const def = G.items[it.name];
            const prop = itemProps(it, ctype) || {};
            if (prop.class && prop.class.indexOf(ctype) === -1) return;
            const p = Object.assign({}, prop);
            if (slot === "offhand" && def.type === "weapon") delete p.range;
            apply(out, p);
            if (prop.attack) out.itemAttack += slot === "offhand" ? prop.attack * 0.7 : prop.attack;
            if (slot === "mainhand") apply(out, (c.doublehand || {})[def.wtype] || (c.mainhand || {})[def.wtype] || {});
            if (slot === "offhand") apply(out, (c.offhand || {})[def.wtype] || (c.offhand || {})[def.type] || {});
            if (def.set) sets[def.set] = (sets[def.set] || 0) + 1;
            // Weapon abilities (server: player.a[ability].attr0 summed over all worn pieces with that ability).
            if (def.ability) abilities[def.ability] = (abilities[def.ability] || 0) + (prop.attr0 || 0);
        });
        // Throwing stars in the main hand with something else in the offhand: a third of the item attack (server rule).
        const oh = slots.offhand && G.items[slots.offhand.name];
        if (mh && mh.wtype === "stars" && !twoHanded && oh && oh.wtype !== "stars") out.itemAttack /= 3;
        // Set bonuses add up: every step up to the piece count counts (3 Rugged pieces: the 2-piece +1 STR/DEX/INT and the
        // 3-piece armor). Seen live 2026-11-26 (the warrior's residual held exactly the 2-piece bonus; the player's
        // correction) - our copy of node_server.js applies only the exact count's step, the live server all of them.
        Object.keys(sets).forEach(function (s) {
            for (let k = 1; k <= sets[s]; k++) apply(out, G.sets[s] && G.sets[s][k]);
        });
        out.sets = sets;
        out.abilities = abilities;
        return out;
    }
    // Full stats for a set of worn pieces, without residuals (what the server would compute from class + gear).
    function rawStats(ctype, level, slots) {
        const b = baseStats(ctype, level), g = gearPart(ctype, slots), s = {};
        SUMS.forEach(function (k) { s[k] = (b[k] || 0) + (g[k] || 0); });
        s.itemAttack = Math.max(5, g.itemAttack);
        s.attack0 = b.attack0;
        s.sets = g.sets;
        s.abilities = g.abilities;
        s.max_hp = b.max_hp + s.hp;
        s.max_mp = b.max_mp + s.mp;
        return s;
    }
    // The server's derived stats from the sums (calculate_player_stats after the slot loop).
    function derive(ctype, level, s) {
        const c = cls(ctype), main = c.main_stat || "str";
        const stat = ctype === "paladin" ? s.str / 20 + s.int / 40 : s[main] / 20;
        let attack = (s.attack0 || 0) + s.itemAttack * stat + s.a_attack + (s.attackAdd || 0);
        if (ctype === "priest") attack *= 1.6;
        const heal = ctype === "priest" ? attack : 0; // set before the output scaling (server order)
        const output = Math.max(5, (s.output || 0) + (s.outputAdd || 0));
        attack = attack * output / 100;
        const frequency = s.frequency + Math.min(level, 80) / 164 + Math.min(160, s.dex) / 640 + Math.max(s.dex - 160, 0) / 925 + s.int / 1575;
        return {
            attack: attack,
            heal: heal,
            frequency: frequency,
            crit: s.crit, critdamage: s.critdamage, apiercing: s.apiercing, rpiercing: s.rpiercing,
            armor: s.armor + Math.min(s.str, 160) + Math.max(0, s.str - 160) * 0.25,
            resistance: s.resistance + Math.min(s.int, 180) + Math.max(0, s.int - 180) * 0.25,
            max_hp: s.max_hp + s.str * 21 + s.vit * (48 + level / 3),
            max_mp: s.max_mp + s.int * 15 + level * 5,
            str: s.str, int: s.int, dex: s.dex, vit: s.vit,
            abilities: s.abilities || {},
        };
    }

    // A profile: the live character, and per stat what our gear model doesn't explain (buffs, elixirs, achievements).
    function profile(live) {
        const ctype = live.ctype, level = live.level;
        const raw = rawStats(ctype, level, live.slots || {});
        const res = {};
        PRIMARY.concat(["crit", "critdamage", "apiercing", "rpiercing"]).forEach(function (k) {
            res[k] = (live.stats[k] || 0) - (raw[k] || 0);
        });
        // Derived stats: the residual after the primaries' residuals are in.
        const fixed = Object.assign({}, raw);
        Object.keys(res).forEach(function (k) { fixed[k] = (fixed[k] || 0) + res[k]; });
        // Conditions scale the attack through output % (Halloween Spirit +3). The residuals are measured with every
        // condition the character has now; short combat buffs (energized: +0.8 frequency for 0.8 s, seen live
        // 2026-11-26) are then taken out again - a profile taken mid-fight must not count them as the fighter's own.
        const cond = conditionStats(live.s);
        fixed.outputAdd = cond.all.output || 0;
        let d = derive(ctype, level, fixed);
        // Flat attack the gear doesn't explain (monster achievements): measured before the output scaling.
        const outF = Math.max(5, (fixed.output || 0) + fixed.outputAdd) / 100;
        res.attackAdd = ((live.stats.attack || 0) / outF - d.attack / outF) / (ctype === "priest" ? 1.6 : 1);
        fixed.attackAdd = res.attackAdd;
        d = derive(ctype, level, fixed);
        res.frequencyAdd = (live.stats.frequency || 0) - d.frequency;
        const short = cond.short;
        PRIMARY.concat(["crit", "critdamage", "apiercing", "rpiercing"]).forEach(function (k) { res[k] -= short[k] || 0; });
        res.frequencyAdd -= (short.frequency || 0) / 100;
        res.attackAdd -= short.attack || 0;
        res.outputAdd = (cond.all.output || 0) - (short.output || 0);
        res.shortBuffs = cond.shortNames;
        res.armorAdd = (live.stats.armor || 0) - d.armor;
        res.resistanceAdd = (live.stats.resistance || 0) - d.resistance;
        res.hpAdd = (live.stats.max_hp || 0) - d.max_hp;
        return { ctype: ctype, level: level, map: live.map || null, slots: Object.assign({}, live.slots || {}), res: res, model: d, live: live.stats };
    }
    // The stats the conditions give (server: apply_stats with the condition's own fields and G.conditions'), all of
    // them and the short ones (a G.conditions duration below shortBuffMs: combat buffs, not the day's buffs).
    const COND_KEYS = PRIMARY.concat(["crit", "critdamage", "apiercing", "rpiercing", "frequency", "attack", "output"]);
    function conditionStats(conds) {
        const all = {}, short = {}, shortNames = [];
        Object.keys(conds || {}).forEach(function (k) {
            const def = (G.conditions || {})[k] || {};
            const isShort = typeof def.duration === "number" && def.duration < shortBuffMs;
            [def, conds[k] || {}].forEach(function (src) {
                COND_KEYS.forEach(function (key) {
                    if (typeof src[key] !== "number") return;
                    all[key] = (all[key] || 0) + src[key];
                    if (isShort) short[key] = (short[key] || 0) + src[key];
                });
            });
            if (isShort && COND_KEYS.some(function (key) { return typeof def[key] === "number"; })) shortNames.push(k);
        });
        return { all: all, short: short, shortNames: shortNames };
    }
    // Stats the fighter would have with these worn pieces.
    function stats(p, slots) {
        const raw = rawStats(p.ctype, p.level, slots);
        Object.keys(p.res).forEach(function (k) { if (raw[k] !== undefined && PRIMARY.concat(["crit", "critdamage", "apiercing", "rpiercing"]).indexOf(k) !== -1) raw[k] += p.res[k]; });
        raw.outputAdd = p.res.outputAdd;
        raw.attackAdd = p.res.attackAdd;
        const d = derive(p.ctype, p.level, raw);
        d.frequency += p.res.frequencyAdd;
        d.armor += p.res.armorAdd;
        d.resistance += p.res.resistanceAdd;
        d.max_hp += p.res.hpAdd;
        d.sets = raw.sets;
        return d;
    }
    // The one map a monster spawns on (the burn multiplier is the fighter's map, where it fights that monster); null
    // when it spawns on several or none (then the fighter's own map counts).
    const spawnMaps = {};
    function spawnMap(name) {
        if (spawnMaps[name] !== undefined) return spawnMaps[name];
        const found = [];
        Object.keys(G.maps || {}).forEach(function (k) {
            const m = G.maps[k];
            if (!m || m.ignore || m.instance) return;
            if ((m.monsters || []).some(function (x) { return x.type === name; })) found.push(k);
        });
        spawnMaps[name] = found.length === 1 ? found[0] : null;
        return spawnMaps[name];
    }
    function targetDef(target) {
        if (!target) return { armor: 0, resistance: 0 };
        if (typeof target === "string") {
            const m = G.monsters[target] || {};
            return { armor: m.armor || 0, resistance: m.resistance || 0, firesistance: m.firesistance || 0, immune: !!m.immune, name: target,
                map: spawnMap(target) };
        }
        return target;
    }
    // dps (priest: heal per second) and the tie-breakers.
    function value(p, slots, target) {
        const s = stats(p, slots), c = cls(p.ctype), t = targetDef(target);
        const critF = 1 + Math.max(0, s.crit) / 100 * (1 + Math.max(0, s.critdamage) / 100);
        let dps, burnDps = 0;
        if (p.ctype === "priest") dps = s.heal * s.frequency;
        else {
            const def = c.damage_type === "magical" ? (t.resistance || 0) - (s.rpiercing || 0) : (t.armor || 0) - (s.apiercing || 0);
            const hit = s.attack * critF * dm(def); // the average hit; a burn's intensity is the hit that set it
            dps = hit * s.frequency;
            burnDps = burnValue(s, hit, t, t.map); // no target (the default): no map bonus
            dps += burnDps;
        }
        return { dps: dps, burnDps: burnDps, armor: s.armor, resistance: s.resistance, max_hp: s.max_hp, stats: s, critF: critF };
    }
    // Burn (server: chance attr0 % x the map's burn_multiplier per attack, intensity = the hit, ticks over 5 s, less by
    // the target's firesistance). A new burn on a burning target replaces it (keeping a third of the old intensity), so
    // with frequent procs part of the 5 s is cut off: the expected burning time per proc is (1 - e^-(rate x 5 s)) / rate,
    // and a proc that lands on a burning target gets a third of the old intensity for its full 5 s.
    function burnValue(s, hit, t, map) {
        const attr0 = (s.abilities || {}).burn || 0;
        if (!attr0 || t.immune) return 0;
        const mapMult = (map && G.maps && G.maps[map] && G.maps[map].burn_multiplier) || 1;
        const chance = Math.min(1, attr0 * mapMult / 100);
        const rate = s.frequency * chance; // procs per second
        if (rate <= 0) return 0;
        const d = BURN_MS / 1000;
        const overlap = 1 - Math.exp(-rate * d); // chance the next proc comes while this burn still runs
        const kept = overlap / (rate * d);
        return rate * hit * burnFactor * (kept + overlap / 3) * Math.max(0, 1 - (t.firesistance || 0) / 100);
    }
    function withPiece(p, slot, item) {
        const slots = Object.assign({}, p.slots);
        slots[slot] = item || null;
        return slots;
    }
    // 1: a is better, -1: b is better, 0: equal. Within 0.1 % dps: armor, resistance, max hp.
    function compare(p, slot, a, b, target) {
        const va = value(p, withPiece(p, slot, a), target), vb = value(p, withPiece(p, slot, b), target);
        const rel = (va.dps - vb.dps) / Math.max(1e-9, Math.max(va.dps, vb.dps));
        if (Math.abs(rel) > 0.001) return rel > 0 ? 1 : -1;
        const keys = ["armor", "resistance", "max_hp"];
        for (const k of keys) { if (Math.abs(va[k] - vb[k]) > 0.5) return va[k] > vb[k] ? 1 : -1; }
        return 0;
    }
    // The lowest level <= maxLevel at which `item` beats what is worn in `slot`, or null.
    function firstBetterLevel(p, slot, item, maxLevel, target) {
        const worn = p.slots[slot] || null;
        for (let l = 0; l <= maxLevel; l++) {
            const cand = Object.assign({}, item, { level: l });
            if (compare(p, slot, cand, worn, target) > 0) return l;
        }
        return null;
    }

    return { profile: profile, stats: stats, value: value, compare: compare, firstBetterLevel: firstBetterLevel,
        rawStats: rawStats, derive: derive };
};
