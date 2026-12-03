// =====================================================================
// bot_config - our decisions: the account and team, prices, the gear plan, bosses, farm targets, item names. Classes come
// from character.ctype (all six have skill modules).
// The tuning (timings, distances, thresholds) lives in the defaults.js files next to the modules (module plan, stage
// 7b): at load every setting missing here is filled from them, ours always win - so a value set here overrides the
// default for us only. Every character loads this one complete config.
// =====================================================================

// ---- gear sets (2026-11-26, player decision) ------------------------------------------------------------------------
// Predefined sets, used by name below: swap set slots (setSlots, gearPlan.swapSets), so a set is written in one place
// and several classes can share it. Later e.g. a default kit every class gets (Winged Boots).
const SETS = {
    // Wanderer's set: +16 luck for all five pieces (set bonus - the level adds none), +10 % gold for four.
    wanderers: { helmet: "wcap", chest: "wattire", pants: "wbreeches", gloves: "wgloves", shoes: "wshoes" },
};
// A swap set's slots from a predefined set: { slot: [[item, level]] } (gear/swap-sets.js).
function setSlots(name, level) {
    const out = {};
    Object.keys(SETS[name]).forEach(function (slot) { out[slot] = [[SETS[name][slot], level]]; });
    return out;
}
const swapSets = require("./gear/swap-sets.js");

const config = {
    version: "1.240.100-pilot",

    // One account per player (2026-11-25, docs/architecture/team-config.md). A new character goes into
    // account.characters; who plays together is leader + team. How a character was started decides its mode: the leader
    // starts the merchant and the team (members, in its party); a team member the player starts in its own window plays
    // solo, like every other account character. A member started by the leader restarts the leader's code when it goes
    // silent (party.leaderRescue). The old main account's characters are an item archive: never list them.
    account: {
        characters: ["VizPri", "VizWar", "VizMage", "VizRng"],
        merchant: "VizMerch",                           // null for no merchant
        farm: {},                                       // optional per-character farm override, e.g. { VizRng: "bee" }
    },
    leader: "VizPri",
    team: ["VizWar", "VizMage"],                        // at most three fighters online

    market: {
        buy: [
            // Wanderer's set materials at about 3x the NPC value; they keep the stand open for Merrit's parcels too.
            { item: "beewings",      price:     75, want: 600 },
            { item: "crabclaw",      price:    360, want: 300 },
            { item: "spores",        price:    360, want: 200 },
            { item: "gslime",        price:     60, want: 100 },
            { item: "frogt",         price:     10, want: 10  },
            { item: "seashell",      price:    900, want: 3000 }, // elixirs: 20 of each main-stat elixir need ~2,100
            { item: "essenceoffire", price: 140000, want: 10 }, // = a fire weapon (+ shop weapon, 20k at Leo)
            { item: "ololipop",      price: 150000, want: 4  }, // orange Lolipop Mace (a player pays 300k)
            { item: "glolipop",      price:  80000, want: 4, whileWished: true }, // green one as a stand-in, only while wished
            { item: "offeringp",     price: 350000, want: 2  }, // Primling
            { item: "crossbow",      price: 400000, want: 1  }, // the ranger's long-term bow
        ],
        sell: [

            // Monster Tokens are not sold: saved for the Monster Hunter sets at Daisy (53 tokens per class).
        ],
        // Selling into players' buy orders on any server: every scanEveryMs (each trip hops out and home) a buy order at
        // minPrice+ for what is above "keep" starts a trip. buyFromPlayers: buy what Ponty would buy from players' stands.
        sellTo: {
            enabled: true,
            scanEveryMs: 20 * 60 * 1000,
            buyFromPlayers: true,
            items: [
                // Vitality earrings: +0 sold while a buyer pays minPrice, else compounded after demandHours (+1 never sold).
                // holdMax (2026-11-26): only 6 held for the buyer, the rest is compounded (24 had piled up in the bank).
                { item: "vitearring", level: 0, minPrice: 500000, keep: 0, demandHours: 3, holdMax: 6 },
                // keep 3 (2026-11-26): the priest's two Clover Studs and still one compound of three; the rest goes on to +5.
                { item: "vitearring", level: 2, minPrice: 8000000, keep: 3 },
            ],
        },
        // Buy orders for wished items / gear goals: priceShare of our own expected cost, at most maxShareOfPot of the gear
        // pot and max orders; not for +0 NPC stock, taken down once we hold a copy.
        wishOrders: { enabled: true, priceShare: 1.2, maxShareOfPot: 0.2, minPrice: 1000, max: 8 },
        // Ponty every everyMs: buys wished / gear-goal items better than ours at most at maxShareOfOwn of our own cost and
        // maxShareOfPot of the gear pot (also caps players' stands). reportFinds / buyFinds: other upgrades worth the gold.
        ponty: { enabled: true, everyMs: 20 * 60 * 1000, maxShareOfOwn: 1.2, maxShareOfPot: 0.2, reportFinds: true, buyFinds: true, findMinGain: 0.5 },
    },

    // Dismantle at Leo: spare copies (up to maxLevel) become material - fire weapons Essence of Fire, of-the-Dead weapons
    // Bones (materialGoals). Never: worn, wished, earmarked, locked or titled copies, or copies up to a market.buy "want".
    dismantle: {
        enabled: true,
        // Not listed: the Sword of the Dead (its Short Sword base is rare), Spear and Hand of the Dead (worth more sold).
        names: ["fireblade", "firestaff", "firebow",
            "maceofthedead", "bowofthedead", "daggerofthedead", "staffofthedead"],
        maxLevel: 0, // +1 and higher copies stay (they would only give one essence as well)
    },

    // Material goals (workshop materialGoals): weapons crafted from Essence of Fire or Bones and upgraded one copy at a time.
    //   goals:   material items of a fighter's gearPlan.weapons list that beat the worn weapon; the last list item first.
    //   deliver: "better" - each copy that beats the worn weapon; "goal" - only at the goal level (upTo, else weaponCaps).
    //   budget:  "ladder" - the workshop.bruteForce pot; "goals" - the gear goals' pot. buyCopies: buy bases;
    //   sources + sourceMaxPrice: +0 items bought to dismantle; rareBases: { item: max price }; extra: { item, level, count }.
    materialGoals: {
        enabled: true,
        auto: true,
        reserve: 0,            // material units that always stay in the bank
        maxPerGoal: null,      // null = no limit
        borrowFrom: "goals",   // "ladder" materials may borrow from the idle gear goals' pot
        skip: ["firestars"],
        materials: {
            // Fire weapons go to +8 before the Fiery Gloves and Ember Seals get any essence (workshop.materialHold).
            // upTo 8 (v1.240.18, player 2026-11-28): steps wait for the leader's drop costs (v1.240.9) and, since v1.240.18,
            // for its answer on items it was never asked about (the Fiery Blade burnt one copy at +3 in v1.240.16). Paused at 7 in v1.240.8: at +8 (v1.240.6) the copy values had no live drop costs (no
            // measured normal spot while the team farmed the Phoenix), fell back to resale and burnt ~9 Fiery Staffs.
            // holdReserve (v1.240.39, player 2026-11-29): recipes that are no weapon (Ember Seal, Fiery Gloves) may take essence
            // while the weapon goals are open, as long as this many stay for the fire weapons.
            essenceoffire: { upTo: 8, budget: "ladder", deliver: "better", buyCopies: false, extra: [], holdReserve: 300 },
            mbones: {
                upTo: 7, budget: "goals", deliver: "better", buyCopies: true,
                sources: ["maceofthedead", "staffofthedead", "bowofthedead", "daggerofthedead"], // not the Sword of the Dead: kept, never Bones
                sourceMaxPrice: 300000,
                rareBases: { sword: 150000 }, // Short Sword, the Sword of the Dead's base (no shop sells it)
            },
        },
    },

    // Our waypoints: a map behind a dangerous one is reached through a safe one (via), and left through it (leaveVia).
    travel: { via: { spookytown: "halloween" }, leaveVia: { spookytown: "halloween" } },

    // "solo":  only the leader fights (Lone Wolf bonus); the merchant still supports it.
    // "party": all fighters form a party around the leader.
    phase: "party",

    // Events and world bosses (encounters/): ours - which events and bosses, from which level, who searches what.
    events: {
        policy: {                       // "always" or "never" (default)
            snowman: "always",          // holiday season world boss, 1,200 HP
            goobrawl: "always",         // daily goo fight
            phoenix: "always",          // roaming coop boss, weak hits, 180k XP, fire weapons
            mvampire: "always",         // Dracul (cave): 240k HP, magical hits; never taken from another player
            fvampire: "always",         // Ms. Dracul (halloween): 240k HP, 875 magical; the warrior tanks her
            jr: "always",               // Jr. (Spooky Town): orange Lolipop Mace on every kill
            greenjr: "always",          // Green Jr. (Spooky Forest): green Lolipop Mace on every kill
            skeletor: "always",         // Skeletor (arena): 1,800 physical hits, see boss.minHitsNonTankBy
            // Giga Crab (main beach, daily): 16,000 physical hits (one kills priest or ranger); see the join settings.
            crabxx: "always",
            franky: "never", icegolem: "never",
            horseman: "never", abtesting: "never",
            graveyard: "always",          // Halloween: zombies/ghouls in Spooky Town's graveyard - Bones
            // Reindeer Rescue (Holiday Season, v1.240.40, player decision 2026-11-29): the frozen Reindeer at Santa's camp
            // (winterland 1175,-1562, server.status.rudolph) - every attack heals it; rewards by healing (4M XP, Candy
            // Canes, Sleighbell Charm 3 %). Back frozen about an hour after each rescue.
            rudolph: "always",
            // The Grinch (Holiday Season, v1.240.41, player decision 2026-11-29): 24M HP, passive, 9 damage, portals between
            // players; loot by contribution when it dies (Starlight Scepter 3 %, Ugly Sweater). Fought while in sight only
            // (engage + seenOnly), never travelled to.
            grinch: "always",
        },
        // "always" only applies once every fighter has reached this level
        minLevel: { phoenix: 40, goobrawl: 20, snowman: 10, graveyard: 40, mvampire: 50, fvampire: 60, jr: 40, greenjr: 40, skeletor: 60 },
        // search: the whole team searches these; engage: fought when met (searched by the scout or the runner).
        search: ["phoenix"],
        engage: ["mvampire", "fvampire", "jr", "greenjr", "skeletor", "grinch"],
        // Bosses with a server.status entry that are fought only while in sight (ours or a member's), never travelled to as
        // a live event (v1.240.41: the Grinch portals around all the time).
        seenOnly: ["grinch"],
        // Bosses that go before every live event while one of us sees them (v1.240.44, player decision 2026-11-29: the
        // Grinch before the Reindeer).
        firstWhenSeen: ["grinch"],
        // Bosses every fighter attacks whenever one is in sight, before adds, a current target or another boss (v1.240.46,
        // player decision 2026-11-29: the Grinch is gone again in 10-20 s; the rest is tanked and healed meanwhile).
        targetFirst: ["grinch"],
        // Kill credits of these bosses and what their chests gave go into the journal (v1.240.47, player request 2026-11-29).
        lootLog: ["grinch", "rudolph", "snowman"],
        // New Year Tree (Holiday Season, v1.240.43, player decision 2026-11-29): every character renews Holiday Spirit there
        // once it ran out (+20 % XP, gold, luck for 24 h; a Fun Token with each renewal after it expired).
        holidayTree: { enabled: true },
        // Witch's Cipher: the spots per ingredient (highest HP first).
        witchCipher: {
            spots: {
                embercoal: ["gscorpion", "plantoid"],
                frostscale: ["wolfie", "boar", "arcticbee", "iceroamer"],
                gloomfeather: ["ghost", "osnake", "snake", "minimush"],
                verdantspore: ["spider", "croc", "bee", "goo"],
            },
        },
        // The merchant's boss search: these bosses; watch: held until a fighter is near.
        scout: { enabled: true, bosses: ["phoenix", "mvampire", "fvampire", "skeletor", "greenjr"], watch: [] },
        // The runner's bosses (search interval each); solo: bosses it kills alone.
        runner: {
            enabled: true,
            bosses: { mvampire: 20 * 60 * 1000, fvampire: 25 * 60 * 1000, jr: 60 * 60 * 1000, greenjr: 60 * 60 * 1000, skeletor: 20 * 60 * 1000 },
            solo: [],
        },
        // Held for the team; otherwise the finder opens when the solo boss check passes, else waits by the spawn box.
        holdFor: [],
        // Empty since v1.240.7 (player decision 2026-11-28): no Phoenix farming, normal team play (the guide picks).
        // Was ["phoenix"] (2026-11-27, after a Water Spirit test). Bosses listed here are hunted nonstop by the whole team.
        farmBosses: [],
        // Boss drops in the merchant's copy values (v1.240.20, player decision 2026-11-28): per boss we fight, kills an hour =
        // 3600 / (respawn + kill time), the kill time at least this many minutes (search and walk; the Phoenix: ~11 an hour).
        bossMinCycleMin: 5,
        // Bosses without a map spawn come with a server event every N minutes (v1.240.22, from the server code): `normal`, or
        // a season's value while the server's event flag for it is on.
        bossEventEveryMin: { snowman: { normal: 1200, holidayseason: 60 } },
    },

    // Monster Hunts (farming/hunts.js): always hunt these (even if the guide calls them unsafe) / never these.
    // enabled again (player decision 2026-11-28, v1.240.26): no fixed farm target any more (Phoenix off) - a hunt goes before the
    // drop/XP choice. Was off since 2026-11-27 while the team farmed the Phoenix.
    hunts: { enabled: true, allow: [], deny: [] },

    // Drops: extra stock to collect even without a wish: { name, copies } (bag + bank, any level).
    drops: { want: [{ name: "armorbox", copies: 50 }] },

    targeting: {
        farm: null, // (2026-11-27: Water Spirits / Arctic Bees tested, back to the Phoenix via events.farmBosses); null = the guide picks; a monster or a list (the first one not too strong/crowded) to test or for a drop
        fallback: "goo",          // used when the progression guide has no answer
        // Rare monsters attacked first when in sight (range: farming/defaults.js).
        // v1.240.78 (player decision 2026-12-01, the bot research): the newer rare spawns too - Golden Bot (Hand of Midas
        // always), Mimic and Many Eye (Gem Fragments always), Pale Dino. They are tough (0.5-2.5M HP, hits up to 2,600):
        // `checked` ones only when the team model takes one of them (teamVerdict, pull 1 - the Many Eye's stone stare is
        // an ability the model refuses for now).
        rare: { types: ["goldenbat", "cutebee", "tinyp", "wabbit", "pinkgoo", "snowman", "goldenbot", "mimic", "manyeye", "paledino"],
            checked: ["goldenbot", "mimic", "manyeye", "paledino"] },
    },

    // Cavalry: spots nuked whenever it is ready (the rest: farming/defaults.js).
    cavalry: { targets: [] },

    // Classes: our item names and chosen modes; the thresholds and timings are in classes/<class>/defaults.js.
    classes: {
        priest: {
            // Luck swap: the pieces are the priest's luck swap set (gearPlan.swapSets, v1.240.75).
        },
        warrior: {
            swordSwap: { names: ["swordofthedead"] }, // Swords of the Dead on targets that die in a few hits
            agitate: {
                monsters: "auto", deny: [], // "auto": decided per farm target; a list forces these kinds; deny excludes
                weapons: "splash",    // "splash": put on the splash weapons; "keep": pull with the usual ones ("/agitate off|swords|splash|chain|splashstream|config" switches the mode at runtime)
                gather: "center",     // "center": walk into the pack, Agitate there, all arrive together; "step": Agitate, then step away
                swords: "stream",     // mode "swords": "stream" = Agitate on every cooldown where we stand (normal combat), "pull" = the pull-point version
                partyMode: "auto", // party: stream only, on the leash, allies' Taunt/Agitate first; "auto" = the solo stream
            },
        },
        mage: {
            // The Blaster weapons and the luck swap pieces: the mage's swap sets (gearPlan.swapSets, v1.240.75).
        },
    },

    // Elixirs: which one each class drinks; the merchant buys NPC elixirs below min (bag + bank) up to max.
    elixirs: {
        byClass: { priest: "elixirluck", mage: "elixirint0", warrior: "elixirstr0", ranger: "elixirdex0", rogue: "elixirdex0", paladin: "elixirstr0" },
        buy: { elixirluck: { min: 10, max: 30 } },
    },

    // Cave of Many Dreams (cave/cave.js, docs/cave-of-many-dreams.md): the player enters at Dorr and walks the leader.
    // mode "manual": the bot fights only the player's target or attackers - no own travel, pulls or area skills.
    cave: {
        mode: "manual",
        neverFight: ["cave_darkmage"], // never attacked, also when it hits us
    },

    // Items fighters never hand to the merchant; skill ingredients per class.
    supply: {
        keep: ["tracker"],
        keepByClass: { priest: ["essenceoflife"], ranger: ["poison"] },
    },

    // Fighters' gear (gear/): never equipped automatically (taken off when worn), never put on below a level, at most
    // this many worn at once.
    gear: {
        noEquip: ["handofmidas"],
        minLevel: { mcape: 7, hpants: 7 },
        maxWorn: { zapper: 1 },
    },

    // =================================================================
    // Gear plan: the ONE place for our gear progression. Armor, cape, orb and jewelry: `ladders` (gear plan v3,
    // docs/architecture/gear-plan-v3.md); weapons: `weapons` / `weaponCaps` and the class modes; carried pieces:
    // `swapSets` (gear/swap-sets.js, chainsFor, called by gear/). scripts/gear-plan-guide.mjs renders the block as
    // docs/gear-guide/gear-plan.pdf. The web app's Gear page edits ladders and swap sets as live settings (v1.240.75).
    // Items: "{stat}" = the class's main stat (str/int/dex). `for`: a class, a group or a character's name.
    // =================================================================
    gearPlan: {
        version: "3.1",
        updated: "2026-11-27",
        about: "General gear progression rules the bot follows. Derived from the community chart and our own decisions.",
        principles: [
            "Every slot has a ladder per class: items worst to best, each with its highest level; a stop rung is never undone.",
            "The merchant builds, from the back, the first rung that beats what the fighter wears now - at the lowest level that does - and delivers it at once.",
            "Better is the game's own formula: damage per second (the priest: healing), no target, no zone bonus; ties go to armor, resistance, HP.",
            "What would be better but can't be built from our copies is hunted: Ponty, players' stands, buy orders, the farm list - one copy per item and visit, never more bases than the ladder keeps.",
            "The fighter puts on what the same evaluation calls better; carried pieces (luck swap sets, mode weapons) stay in the bag.",
            "Weapons keep their own lists: shop weapons through the gear goals, drop and fire weapons through the weapon lists and the essence ladder.",
        ],
        decisions: {
            "2026-11-19": [
                "Elixirs: not for now.",
                "Dagger of the Dead may be crafted from Bones for the rogue; it joins the weapon ladder.",
                "Jewelry (rings, earrings, amulets, belts) to +4 with item stages.",
                "Wanderer's set runs in parallel with the shop armor (drops only, no spare copies kept).",
                "No risk floors and no grace preparation.",
                "The merchant works on wishes by value (gain per gold / per hour).",
                "Winged Boots built to +7 (rare scrolls from +8).",
                "The warrior stays on Fiery Blades (no Swords of the Dead).",
                "Shop weapons run through the stages with the armor: everything to +7 first, then +8.",
            ],
            "2026-11-20": [
                "The fighter with the highest gold bonus opens the party's chests (the opener's gold multiplier counts for the whole chest).",
                "The priest (our opener) wishes Wanderer's Attire, Breeches and Gloves +8 once its shop gear is done - with the cap +10% gold. Bases from Ponty; never a stat loss (delivered only at +8).",
                "Wanderer's Shoes +8 stand in for the Winged Boots on the priest (full set: +16 luck); finished Winged Boots replace them.",
                "Shop gear and armor take the High scroll from +5 -> +6 on.",
                "Stages are team-wide: everyone's shop gear to +7, then everyone to +8.",
                "Weapon wishes and Ponty finds only for the weapon types of the class's plan.",
            ],
            "2026-11-23": [
                "Wanderer's set only for the priest (chest opener, luck catch); spare copies are sold once its goals are done.",
                "Rugged +0 copies nobody wears and nobody wishes are sold (e.g. Rugged Coats after the warrior's Dracul's Attire).",
            ],
            "2026-12-01": [
                "Swap sets: per character or class, a rule (luck, aoe) says when they go on, per slot the pieces best first like a ladder - the old wishes / bonus / luckSwap.items / blaster.names are gone.",
                "Warrior AoE set: Vampiric Hammer (found only) before the orange Lolipop Mace, the green one as stand-in; offhand orange, then green.",
                "Swap sets read worst -> best like the ladders (v1.240.76): green Lolipop, orange Lolipop, Vampiric Hammer.",
                "Weapon ladders like the armor (v1.240.77): main hand per class, the dual wielders' offhand too; the material goals build fire / of-the-Dead weapons from them; switch gearPlan.ladders.weapons.",
                "Ladders and swap sets are edited in the web app's Gear page (live settings); a ladder entry may name a character. Removed pieces are not sold for 24 h.",
            ],
            "2026-11-27": [
                "Armor steps from the armor tier list (every piece against the shop piece +8): reachable steps to the end goals, max levels before the legendary grade, no Darkforge (legendary from +8).",
                "Warrior: helmet Heavy then Band of Fury, chest Dracul's Attire then Spike's Attire, pants Heavy then Pants of the Fallen Master +7.",
                "Priest: tanky too (may tank magic mobs later) - Rugged and Heavy after the Wanderer's pieces; helmet Cybernetic Implants last.",
                "Mage: helmet Heavy then Hat of the Hunter Mage (Monster Tokens; Mage's Hood does not exist in the game), chest Heavy, pants Heavy then Star Killer's Pants, gloves Fiery Gloves.",
                "Weapons next: a single-target comparison; the AoE sets stay set by hand.",
                "No stop rungs any more on Fiery Gloves, Winged Boots, Ember Seal, Glacier Seal, Moonshard Earring: worn only when really better (unlike the Loaded Die).",
                "Weapons: no axes (no cleave - MP cost); the warrior keeps its weapons (Fiery Blades, AoE Lolipops); priest stops at the Lunar Mace (Worldroot Crook: 250M craft); mage stays on the Fiery Staff, AoE Blaster (Spark Staff later).",
                "Offhand: priest and mage Book of Knowledge +4, the Scribe Orb to +3, then the Laughing Grimoire (stop).",
                "Mage: no Heavy pieces - rare grade from +0, every step a Rare scroll (helmet: shop -> Hat of the Hunter Mage, chest: shop, pants: shop -> Star Killer's).",
                "Mage ring: Ring of Intelligence +4, then the Glacier Seal +2 like the priest (essence of frost is the bottleneck - 6 per seal).",
                "No Heavy pieces for anyone (warrior, priest too): ~1,725 Rare scrolls (~2.76B, ~37x daily income) to +8 for +0.3-0.4 % dps over Rugged +8; Rugged is the armor limit for now, upgrades come from special pieces (Fiery Gloves ...). Where Heavy was planned is noted at the ladders; armor value to be weighed later.",
                "Everything craftable on a ladder is crafted (ingredients in stock, missing ones on the farm list); token pieces (Hat of the Hunter Mage) are only hunted, never exchanged automatically.",
            ],
            "2026-11-26": [
                "Gear plan v3: ladders per slot and class with max levels and stop rungs, the game's formulas decide (gear evaluation); the old chains, armor gear goals, box armor and equivalents are gone.",
                "Ladders: Orb of stat to +3, Winged Boots to +7, the Loaded Die the damage classes' end, Sucker Punch and Knife Belt stop rungs, the priest's Wanderer's pieces stop rungs (a replaced one stays for the luck swap).",
                "The merchant reads only what is worn; hunts for every better rung in parallel; Ponty one copy per item and visit.",
                "The mage carries a +0 Wanderer's set as its luck swap set (the +16 luck is the five-piece set bonus; the level adds none).",
                "Gear plan split: `wishes` for the class's own strength, `bonus` for extras (the luck swap sets).",
                "Predefined sets (SETS, setItems, setWishes at the top of config.js) - the Wanderer's set first; later e.g. a default kit for every class.",
            ],
        },
        groups: {
            physical: ["warrior", "ranger", "rogue", "paladin"],
            caster: ["mage", "priest"],
            tank: ["warrior", "paladin"],
            nontank: ["ranger", "priest", "rogue", "mage"],
            opener: ["priest"], // the chest opener and luck catcher: the only class on the Wanderer's set
            damage: ["warrior", "ranger", "rogue", "mage", "paladin"], // everyone but the healer (gear plan v3 ladders)
        },
        // Class wish chains for one character ({ name, level } or { steps: [...], replace, anytime, ... }); used by gear/
        // classChains and the workshop. The carried pieces come from the character's swap sets (v1.240.75).
        chainsFor: function (ctype, mainStat, name) {
            const groups = this.groups;
            const inGroup = function (f) {
                if (!f) return true;
                return (Array.isArray(f) ? f : [f]).some(function (x) { return x === ctype || (groups[x] || []).includes(ctype); });
            };
            const res = function (n) { return n.replace('{stat}', mainStat || ''); };
            const own = (this.wishes || []).concat(this.bonus || []).filter(function (w) { return inGroup(w.for); });
            return own.concat(swapSets.chainEntries(this, ctype, mainStat, name)).map(function (w) {
                if (w.single) return { name: res(w.item), level: w.to };
                let steps;
                if (w.steps) steps = w.steps.map(function (s) { return { name: res(s[0]), level: s[1] }; });
                else {
                    steps = [];
                    for (let l = (w.from != null ? w.from : w.to); l <= w.to; l++) steps.push({ name: res(w.item), level: l });
                }
                const e = { steps: steps };
                if (w.replace) e.replace = true;
                if (w.anytime) e.anytime = true;
                const alts = (w.alts || []).filter(function (a) { return inGroup(a.for); }).map(function (a) { return a.item; });
                if (alts.length) e.alts = alts;
                if (w.carry) e.carry = true;
                if (w.count) e.count = w.count;
                if (w.insteadOf) e.insteadOf = w.insteadOf;
                if (w.slots) e.slots = w.slots;
                if (w.found) e.found = true;
                if (w.rule) e.rule = w.rule;
                return e;
            });
        },
        // Only while gearPlan.ladders.weapons is false (v1.240.77: the weapon ladders replace these lists and caps).
        // Weapon lists, worst to best: the merchant upgrades the last item we hold while a step beats the weaker worn weapon
        // (util.weaponPower), else the one before it. The front shop weapon: gear goals; material weapons: materialGoals.
        weapons: {
            warrior: ["blade", "swordofthedead", "fireblade"],
            priest: ["staff", "firestaff", "staffofthedead"],
            ranger: ["bow", "hbow", "firebow", "crossbow"],
            rogue: ["stinger", "daggerofthedead"],
            // The Blaster is carried (wishes below), not listed; with burn the Fiery Staff beats the Staff of the Dead.
            mage: ["staff", "staffofthedead", "firestaff"],
        },
        // Highest level the list items are upgraded to (per item, else default).
        weaponCaps: { default: 7, fireblade: 8, firestaff: 8, firebow: 8 }, // fire weapons to +8 (v1.240.18, 2026-11-28, see materialGoals)
        // Crafted only when every ingredient is in stock (never a reason to farm; market.buy keeps materials coming) - the
        // ladder round counts these as bases it can get.
        craftFromStock: ["wcap", "wattire", "wbreeches", "wgloves", "wshoes"],
        // Swap sets (v1.240.75, player decision 2026-12-01; gear/swap-sets.js): what a character carries for a swap and
        // puts on when its class's rule says so - luck: the priest's luck catch, the mage's kill swap; aoe: the warrior's
        // Agitate splash, the mage's Blaster (the ranger only carries its set: no AoE mode yet). Per slot the pieces worst
        // -> best like the ladders (v1.240.76), [item, level, standIn]: the best one held goes on; level = what the merchant
        // builds it to, null = only if found (kept, never wished); standIn: only for the missing copies of the next better
        // wished piece. Rings and
        // earrings are pairs (each piece twice), a weapon in both hands counts twice. The merchant builds and keeps them
        // (chainsFor); the luck sets are bonus wishes. how: for the gear plan PDF. Editable in the web app (live layer).
        swapSets: [
            // Warrior Agitate mode: green Lolipop Maces stand in for the two orange ones; a found Vampiric Hammer is best.
            // to 7 again for now (v1.240.9, player decision 2026-11-28: paused after the first Primling attempts); +8 was v1.240.6.
            { for: "warrior", rule: "aoe", slots: {
                mainhand: [["glolipop", 7, true], ["ololipop", 7], ["vhammer", null]],
                offhand: [["glolipop", 7, true], ["ololipop", 7]] },
                how: { vhammer: "found only", ololipop: "drop: Jr.", glolipop: "drop: Green Jr." } },
            // Mage Blaster (classes.mage.blaster). +0 - upgraded by hand with Primlings, never by the workshop.
            { for: "mage", rule: "aoe", slots: { mainhand: [["gstaff", 0]] },
                how: { gstaff: "craft: staff +8 + Essence of Greed (crafted 2026-11-23)" } },
            // Ranger AoE: Poucher and Alloy Quiver are held in the bag for a later AoE mode.
            { for: "ranger", rule: "aoe", slots: { mainhand: [["pouchbow", 7]], offhand: [["alloyquiver", 0]] },
                how: { pouchbow: "craft: bow + Pouch of Poof", alloyquiver: "drop: targetrons 1:4,000" } },
            // Priest luck swap set (2026-11-22): the Wanderer's set (its worn / carried +8 pieces count, so only a missing piece
            // is wished at +0), Shield M (the book stays off), Rabbit's Foot, Clover Studs. Holiday pieces (v1.240.58, player
            // decision 2026-11-30): +0, all of them (the server gives their set bonus, luck +6, only at exactly 4 pieces);
            // Mistletoe Earrings (luck 8) over the Clover Studs (6), which fill the earring slots meanwhile.
            { for: "priest", rule: "luck", slots: Object.assign(setSlots("wanderers", 0), {
                mainhand: [["ornamentstaff", 0]], offhand: [["mshield", 7]], orb: [["rabbitsfoot", 0]], ring: [["ringhs", 0]],
                earring: [["cloverstud", 0], ["mearring", 0]], amulet: [["jinglebell", 0]], belt: [["santasbelt", 0]] }),
                how: { wcap: "Ponty / craft (the worn +8 pieces count)", wattire: "Ponty / craft (the worn +8 pieces count)",
                    wbreeches: "Ponty / craft (the worn +8 pieces count)", wgloves: "Ponty / craft (the worn +8 pieces count)",
                    wshoes: "Ponty / craft (the worn +8 pieces count)", rabbitsfoot: "120 Fun Tokens",
                    mshield: "10 Fun Tokens (after the Rabbit's Foot: workshop.tokenOrder)",
                    cloverstud: "craft: vit earring +2 + verdant core + 40 ash leaf + 40 spores + 5 green slime (x2, one per earring slot)",
                    mearring: "Mistletoe exchange (Faith), very rare", ringhs: "Grinch drop", jinglebell: "Grinch drop",
                    ornamentstaff: "Candy Cane / Mistletoe / Ornament exchange", santasbelt: "Candy Cane / Mistletoe / Ornament exchange" } },
            // Mage luck swap set (2026-11-26): a +0 Wanderer's set - the luck is the set bonus (+16 for all five), the level adds none.
            { for: "mage", rule: "luck", slots: setSlots("wanderers", 0),
                how: { wcap: "Ponty / craft", wattire: "Ponty / craft", wbreeches: "Ponty / craft", wgloves: "Ponty / craft", wshoes: "Ponty / craft" } },
        ],
        // Gear plan v3 (docs/architecture/gear-plan-v3.md, player decisions 2026-11-26): per slot one ladder per class,
        // worst -> best, each rung [item, max level, stop]. The merchant builds, from the back, the first rung whose item
        // at some level <= max beats what the fighter wears now (gear/gear-evaluation.js: the game's own formulas, no
        // target); stop: once worn (or a later rung), earlier rungs never come back. Better rungs it can't build are hunted
        // (Ponty, stands, buy orders, farm list). "{stat}" = the class's main stat; for: a class or a group; the first entry
        // whose for matches is the class's ladder (gear/ladders.js). Rings and earrings are pairs. The fighters send their
        // stats with the wishes for the evaluation.
        ladders: {
            enabled: true, // the kill switch: false = no armor / jewelry progression at all (there is no old way any more)
            // Weapon ladders (v1.240.77, player decision 2026-12-01): mainhand and the dual-wield offhand like the armor. false =
            // the old weapon system again (gearPlan.weapons / weaponCaps, gear goals, better weapons, Ponty list wants).
            weapons: true,
            slots: {
                // Armor steps from the armor tier list (player decisions 2026-11-27, docs/gear-guide/gear-tierlist.pdf): reachable
                // steps up to the end goals; max levels before the legendary grade; no Darkforge (legendary from +8).
                helmet: [
                    { for: "warrior", ladder: [["helmet", 8], ["helmet1", 8], ["fury", 8]] }, // planned: Heavy Helmet +8 between Rugged and Band of Fury - Heavy removed 2026-11-27 (rare grade from +0: ~1,725 Rare scrolls, ~2.76B to +8; Rugged is the armor limit for now)
                    { for: "paladin", ladder: [["helmet", 8], ["helmet1", 8]] },
                    // Priest: tanky too (it may tank magic mobs later) - Rugged after the Wanderer's Cap.
                    { for: "priest", ladder: [["helmet", 8], ["wcap", 8, true], ["helmet1", 8], ["cyber", 8]] }, // planned: Heavy Helmet +8 between Rugged and Cybernetic Implants - Heavy removed 2026-11-27 (rare grade from +0: ~1,725 Rare scrolls, ~2.76B to +8; Rugged is the armor limit for now)
                    { for: "mage", ladder: [["helmet", 8], ["mmhat", 8]] }, // planned: Heavy Helmet +8 between shop and Hat of the Hunter Mage - Heavy removed 2026-11-27 (rare grade from +0: ~1,725 Rare scrolls, ~2.76B to +8; Rugged is the armor limit for now)
                    { for: ["ranger", "rogue"], ladder: [["helmet", 8]] },
                ],
                chest: [
                    // Warrior: no Rugged Coat +8 (2026-11-23), Dracul's Attire then Spike's Attire (Heavy stats + HP + lifesteal).
                    { for: "warrior", ladder: [["coat", 8], ["coat1", 7], ["mcape", 8, true], ["vattire", 8, true]] },
                    { for: "paladin", ladder: [["coat", 8], ["coat1", 8]] },
                    { for: "priest", ladder: [["coat", 8], ["wattire", 8, true], ["coat1", 8]] }, // planned: Heavy Armor +8 after Rugged - Heavy removed 2026-11-27 (rare grade from +0: ~1,725 Rare scrolls, ~2.76B to +8; Rugged is the armor limit for now)
                    { for: "ranger", ladder: [["coat", 9]] }, // the ranger's coat to +9 (was gearGoals.capBy, 2026-11-22)
                    { for: "mage", ladder: [["coat", 8]] }, // planned: Heavy Armor +8 after shop - Heavy removed 2026-11-27 (rare grade from +0: ~1,725 Rare scrolls, ~2.76B to +8; Rugged is the armor limit for now)
                    { for: "rogue", ladder: [["coat", 8]] },
                ],
                pants: [
                    // Pants of the Fallen Master to +7 (+8 is legendary).
                    { for: "warrior", ladder: [["pants", 8], ["pants1", 8], ["fallen", 7]] }, // planned: Heavy Underarmor +8 between Rugged and Fallen Master - Heavy removed 2026-11-27 (rare grade from +0: ~1,725 Rare scrolls, ~2.76B to +8; Rugged is the armor limit for now)
                    { for: "paladin", ladder: [["pants", 8], ["pants1", 8]] },
                    { for: "priest", ladder: [["pants", 8], ["wbreeches", 8, true], ["pants1", 8]] }, // planned: Heavy Underarmor +8 after Rugged - Heavy removed 2026-11-27 (rare grade from +0: ~1,725 Rare scrolls, ~2.76B to +8; Rugged is the armor limit for now)
                    { for: "mage", ladder: [["pants", 8], ["starkillers", 8]] }, // planned: Heavy Underarmor +8 between shop and Star Killer's - Heavy removed 2026-11-27 (rare grade from +0: ~1,725 Rare scrolls, ~2.76B to +8; Rugged is the armor limit for now)
                    { for: ["ranger", "rogue"], ladder: [["pants", 8]] },
                ],
                gloves: [
                    // Holiday gloves (v1.240.55, player decision 2026-11-30): Super Mittens are every class's end goal, Mittens +8
                    // the step before for the damage classes (piercing; live: warrior +3.5 %, mage +3.8 % at +8, better than
                    // Fiery Gloves +8). Event items only on top - the non-event rungs before them stay (the season ends 2027-01-04).
                    { for: "warrior", ladder: [["gloves", 8], ["gloves1", 8], ["fierygloves", 8], ["mittens", 8], ["supermittens", 8]] },
                    { for: "paladin", ladder: [["gloves", 8], ["gloves1", 8], ["mittens", 8], ["supermittens", 8]] },
                    // Priest: Wanderer's pieces are stop rungs; one replaced by a later rung stays as its luck swap piece.
                    { for: "priest", ladder: [["gloves", 8], ["wgloves", 8, true], ["fierygloves", 8], ["supermittens", 8]] }, // no Mittens: piercing doesn't heal
                    { for: "ranger", ladder: [["gloves", 8], ["thundergrips", 8, true], ["mittens", 8], ["supermittens", 8]] },
                    { for: "mage", ladder: [["gloves", 8], ["fierygloves", 8], ["mittens", 8], ["supermittens", 8]] }, // Fiery: +2.9 % from +4 (2026-11-27)
                    { for: "rogue", ladder: [["gloves", 8], ["mittens", 8], ["supermittens", 8]] },
                ],
                shoes: [
                    // Winged Boots +7 (+8 is grade 2, decision 2026-11-26); for tanks the evaluation decides vs Rugged +8.
                    { for: "tank", ladder: [["shoes", 8], ["shoes1", 8], ["wingedboots", 7]] },
                    { for: "priest", ladder: [["shoes", 8], ["wshoes", 8, true], ["wingedboots", 7]] },
                    { for: ["ranger", "rogue", "mage"], ladder: [["shoes", 8], ["wingedboots", 7]] },
                ],
                // Capes: the Horse Leather Cape and other found capes win by the evaluation; a cape ladder comes later.
                cape: [{ ladder: [["cape", 0]] }],
                // Weapons (v1.240.77, player decision 2026-12-01: "the same system as the armor"): taken over from gearPlan.weapons,
                // the caps as max levels (fire weapons +8, the rest +7; shop weapons +8 - the gear goals' upTo). The evaluation
                // decides like for armor (burn counted). Weapons made from a material (fire: essence of fire; of the Dead: bones)
                // are built by the material goals (workshop.materialGoals) up to their rung's level; the ladder round builds the
                // rest. Carried AoE weapons are swap sets; the Swords of the Dead swap (classes.warrior.swordSwap) stays.
                mainhand: [
                    { for: "warrior", ladder: [["blade", 8], ["swordofthedead", 7], ["fireblade", 8]] },
                    { for: "priest", ladder: [["staff", 8], ["firestaff", 8], ["staffofthedead", 7]] }, // the priest has no burn: the Staff of the Dead last
                    { for: "mage", ladder: [["staff", 8], ["staffofthedead", 7], ["firestaff", 8]] }, // with burn the Fiery Staff wins (v1.226.4)
                    { for: "ranger", ladder: [["bow", 8], ["hbow", 7], ["firebow", 8], ["crossbow", 7]] },
                    { for: "rogue", ladder: [["stinger", 7], ["daggerofthedead", 7]] },
                    { for: "paladin", ladder: [["mace", 8], ["maceofthedead", 9], ["concordmace", 9]] }, // from the class modes (no list before)
                ],
                offhand: [
                    // Dual wield (v1.240.77): the second weapon has its own ladder - the same steps as the main hand for now.
                    { for: "warrior", ladder: [["blade", 8], ["swordofthedead", 7], ["fireblade", 8]] },
                    { for: "rogue", ladder: [["stinger", 7], ["daggerofthedead", 7]] },
                    // Ranger: the Agile Quiver after the Quiver (+2 already beats a Quiver +8 in DEX; max +7 for now, 2026-11-26).
                    { for: "ranger", ladder: [["quiver", 8], ["t2quiver", 7]] },
                    // Priest and mage: the Book of Knowledge to +4 (2026-11-26), then the Laughing Grimoire (crafted at the witch:
                    // 50 witch parcels + gold ingot + ectoplasm + 4M; better than the book at +0 already) - a stop rung (2026-11-27).
                    // In between the Scribe Orb to +3 (craft: book +3, 12 void thread, 50 bat wings, 4 essence of ether, 280k;
                    // beats the book +4 from +2, +3 is rare) - whichever comes first (2026-11-27).
                    { for: ["priest", "mage"], ladder: [["wbook0", 4], ["scribeorb", 3], ["laughingbook", 0, true]] },
                ],
                // Orb of stat to +3 (+4 is grade 2); the Loaded Die is the damage classes' end goal.
                orb: [
                    { for: "damage", ladder: [["orbg", 1], ["orbof{stat}", 3], ["cave_loaded_die", 3, true]] },
                    { for: "priest", ladder: [["orbg", 1], ["orbof{stat}", 3]] },
                ],
                ring: [
                    { for: "warrior", ladder: [["strring", 4], ["emberseal", 2]] },
                    { for: "priest", ladder: [["intring", 4], ["glacierseal", 2]] },
                    { for: "mage", ladder: [["intring", 4], ["glacierseal", 2]] }, // the Glacier Seal for the mage too (2026-11-27)
                    { for: "ranger", ladder: [["dexring", 4], ["suckerpunch", 2, true]] },
                    { for: ["rogue", "paladin"], ladder: [["{stat}ring", 4]] },
                ],
                earring: [
                    // The mage too (v1.240.56, player decision 2026-11-30, like the priest): Moonshard +2 beats INT earring +4 by 0.7 % dps.
                    { for: ["priest", "mage"], ladder: [["intearring", 4], ["moonshardearring", 2]] },
                    { for: ["warrior", "ranger", "rogue", "paladin"], ladder: [["{stat}earring", 4]] },
                ],
                // T2 stat amulets after the +4 amulet (v1.240.56, player decision 2026-11-30): Gem Fragment exchange (50 a try, a
                // third each kind) or players; +2 main stat over the normal one at the same level, plus armor / resistance / vit.
                amulet: [{ ladder: [["{stat}amulet", 4], ["t2{stat}amulet", 4]] }],
                belt: [
                    { for: "ranger", ladder: [["dexbelt", 4], ["windbelt", 2, true]] },
                    // Knife Belt: Fan of Knives from rogue level 65 - the evaluation can't value a skill, so a stop rung.
                    { for: "rogue", ladder: [["dexbelt", 4], ["knifebelt", 0, true]] },
                    { for: ["warrior", "priest", "mage", "paladin"], ladder: [["{stat}belt", 4]] },
                ],
            },
        },
        // Rarity tiers (v1.240.34, player decisions 2026-11-29, docs/architecture/rarity-tiers-draft.md): a frame around the
        // computed strategy (copy values, scroll choice, Primling threshold). The tier decides WHETHER and FROM WHICH STEP a
        // Primling may be used and the HIGHEST scroll; inside the frame the bot decides as before. An item without a tier
        // never gets a Primling. No automatic floor for copy values (player 2026-11-29).
        //   primlingFrom: the copy's level from which a step may take a Primling (upgrade / compound); null = never.
        //   maxScroll: "normal" = the step's normal scroll only (High where the normal one is the plain scroll - a Rugged
        //   +7 -> +8 is Rare by its grade, never Legendary), or a scroll grade (2 Rare, 3 Legendary).
        //   manual: no automatic upgrade or compound at all.
        rarity: {
            tiers: {
                common: { primlingFrom: null, maxScroll: "normal" },
                farm: { primlingFrom: { upgrade: 6, compound: 2 }, maxScroll: 2 },
                rare: { primlingFrom: { upgrade: 4, compound: 1 }, maxScroll: 3 },
                unique: { primlingFrom: null, manual: true },
            },
            items: {
                common: ["blade", "bow", "mace", "staff", "helmet", "coat", "pants", "gloves", "shoes", "wshield",
                    "helmet1", "coat1", "pants1", "gloves1", "shoes1", // Rugged: Armor Boxes and Ponty
                    "wcap", "wattire", "wbreeches", "wgloves", "wshoes", "cape", "orbg", "quiver", "stinger", "pouchbow", "knifebelt"],
                farm: ["strring", "intring", "dexring", "stramulet", "intamulet", "dexamulet", "strbelt", "intbelt", "dexbelt",
                    "strearring", "intearring", "dexearring", // only from bosses, but often
                    "wingedboots", "fierygloves", "wbook0", "swordofthedead", "staffofthedead", "maceofthedead", "daggerofthedead",
                    "hbow", "mmhat", "concordmace", "emberseal", "glacierseal", "cloverstud",
                    "mittens", // Holiday exchange (v1.240.57, player decision 2026-11-30: farmbar, was selten)
                    "ornamentstaff"], // Holiday exchange (v1.240.93, player decision 2026-12-03)
                rare: ["fireblade", "firestaff", "firebow", "ololipop", "glolipop", "mcape", "vattire", "cyber",
                    "cave_loaded_die", "cave_counterweight", "moonshardearring", "scribeorb", "windbelt", "thundergrips",
                    "t2stramulet", "t2intamulet", "t2dexamulet", // Gem Fragments only (v1.240.56)
                    "rabbitsfoot", "mshield", // scarce Fun Tokens
                    "orbofint", "orbofstr", "orbofdex", "t2quiver", "crossbow", "alloyquiver", "sparkstaff", "lmace", "suckerpunch",
                    "vdagger", "vhammer"],
                unique: ["gstaff", "exoarm", "laughingbook", "starkillers", "fury", "fallen", "supermittens"], // Super Mittens: v1.240.55
            },
            // Per item: Primlings only from this level (stat jewelry: the last step +3 -> +4 only).
            primlingFrom: { strring: 3, intring: 3, dexring: 3, stramulet: 3, intamulet: 3, dexamulet: 3, strbelt: 3, intbelt: 3, dexbelt: 3 },
        },
        // Upgrade plan by groups (v1.240.35, player 2026-11-29, docs/architecture/upgrade-plan-groups-draft.md): the scroll and
        // the Primling per step come from here - no live numbers. Levels are the copy's level now; relative to the step's
        // normal scroll (the game's grades): up1 = one above it from this level, up2 = two above, primling = take one from
        // this level when one is held (else the step goes on without). null = never. Inside the rarity frame (highest
        // scroll, earliest Primling). Start values from scripts/sim-tiers-relative.cjs. Items without a row: their tier's
        // default.
        upgradePlan: {
            groups: [
                { name: "Shop weapons", items: ["blade", "bow", "mace", "staff"], up1: null, up2: null, primling: null },
                { name: "Shop armor", items: ["helmet", "coat", "pants", "gloves", "shoes", "wshield"], up1: null, up2: null, primling: null },
                { name: "Rugged", items: ["helmet1", "coat1", "pants1", "gloves1", "shoes1"], up1: null, up2: null, primling: null },
                { name: "Wanderer's", items: ["wcap", "wattire", "wbreeches", "wgloves", "wshoes"], up1: 1, up2: null, primling: null },
                { name: "Ranger/rogue crafts", items: ["quiver", "stinger", "pouchbow"], up1: 3, up2: null, primling: null },
                { name: "Stat rings", items: ["strring", "intring", "dexring"], up1: 0, up2: 3, primling: 3 },
                { name: "Stat amulets", items: ["stramulet", "intamulet", "dexamulet"], up1: 1, up2: 3, primling: 3 },
                { name: "T2 amulets", items: ["t2stramulet", "t2intamulet", "t2dexamulet"], up1: 1, up2: 3, primling: 3 }, // v1.240.56: as the stat amulets
                { name: "Stat belts", items: ["strbelt", "intbelt", "dexbelt"], up1: 0, up2: 2, primling: 3 },
                { name: "Stat earrings", items: ["strearring", "intearring", "dexearring"], up1: 2, up2: null, primling: null },
                { name: "Book", items: ["wbook0"], up1: 1, up2: null, primling: 3 },
                { name: "Seals", items: ["emberseal", "glacierseal"], up1: 0, up2: 1, primling: null },
                { name: "Feather crafts", items: ["wingedboots", "fierygloves"], up1: 6, up2: null, primling: null },
                { name: "Holiday gloves", items: ["mittens"], up1: 6, up2: null, primling: null }, // v1.240.55: like the Fiery Gloves; Super Mittens are unique (by hand)
                { name: "Ornament Staff", items: ["ornamentstaff"], up1: 6, up2: null, primling: null }, // v1.240.93, player 2026-12-03: like the Mittens
                { name: "Dead weapons", items: ["swordofthedead", "staffofthedead", "maceofthedead", "daggerofthedead"], up1: 1, up2: null, primling: 6 },
                { name: "Token weapons", items: ["mmhat", "concordmace", "hbow"], up1: null, up2: null, primling: 8 },
                { name: "Fire weapons", items: ["fireblade", "firestaff", "firebow"], up1: 5, up2: null, primling: 7, waitPrimling: true, parkMax: 2 }, // Rare from +5 (v1.240.38, player 2026-11-29; was +4: the Fiery Blade emptied both pots); +7 -> +8 waits for a Primling, up to 2 copies parked at +7 (v1.240.39)
                { name: "Lolipops", items: ["ololipop", "glolipop"], up1: 1, up2: null, primling: 7 },
                { name: "Boss/crypt armor", items: ["mcape", "vattire", "cyber"], up1: null, up2: null, primling: null },
                { name: "Ether crafts", items: ["moonshardearring", "scribeorb", "windbelt", "thundergrips"], up1: 1, up2: null, primling: 2 },
                { name: "Cave", items: ["cave_loaded_die", "cave_counterweight"], up1: null, up2: null, primling: 2 },
                { name: "Shield M", items: ["mshield"], up1: null, up2: null, primling: null },
                { name: "Orbs", items: ["orbofint", "orbofstr", "orbofdex"], up1: 1, up2: null, primling: null },
                { name: "Rare finds", items: ["t2quiver", "crossbow", "alloyquiver", "sparkstaff", "lmace", "suckerpunch", "vdagger", "vhammer"], up1: null, up2: null, primling: null },
            ],
            // Items of a tier without a row of their own.
            defaults: {
                common: { up1: null, up2: null, primling: null },
                farm: { up1: 1, up2: null, primling: null },
                rare: { up1: 3, up2: null, primling: 7 },
            },
        },
        // Documentation only - the bot follows config.elixirs.
        elixirs: { off: true, note: "Superseded by config.elixirs (2026-11-23): Liquid Luck for the priest, main stat tier 0 for the others.", options: [{ item: "pumpkinspice", for: "physical" }, { item: "elixirluck", for: "priest" }] },
        // Weapons per class (PDF documentation); the bot rates guide weapon wishes and Ponty finds only for these types.
        classes: {
            warrior: {
                modes: {
                    single: { mainhand: [["blade", 8], ["swordofthedead", 7], ["fireblade", 8]], offhand: [["blade", 8], ["swordofthedead", 7], ["fireblade", 8]] },
                    aoe: { mainhand: [["glolipop", 8], ["ololipop", 8], ["vhammer", null, "found"]], offhand: [["glolipop", 8], ["ololipop", 8]],
                        note: "Missing Vampiric Hammer: a second Lolipop. Missing orange Lolipop: the green one." },
                },
                rules: ["Armor: shop pieces and the Rugged set leapfrog on the ladder - whatever the evaluation rates higher is worn (gear plan v3).", "Swords of the Dead +5/+6/+7 as steps until the Fiery Blades +7 (2026-11-21; was: no Swords of the Dead, 2026-11-19)."],
            },
            ranger: {
                modes: {
                    single: { mainhand: [["bow", 8], ["hbow", null, "craft"], ["firebow", 8], ["crossbow", null, "found"]], offhand: [["quiver", 8], ["t2quiver", 7]] },
                    aoe: { mainhand: [["pouchbow", 7, "craft"]], offhand: [["alloyquiver", null, "found"]], note: "Held in the bag for a later AoE mode." },
                },
            },
            priest: {
                modes: {
                    single: { mainhand: [["staff", 8], ["firestaff", 8], ["staffofthedead", 7], ["lmace", null, "found"]], offhand: [["wbook0", 4], ["scribeorb", 3, "craft"], ["laughingbook", 0, "craft"]],
                        note: "Shield M, Rabbit's Foot, the Wanderer's set and a Clover Stud are the luck swap set (classes.priest.luckSwap)." },
                },
            },
            rogue: {
                modes: {
                    single: { mainhand: [["stinger", 7], ["daggerofthedead", 7, "craft"], ["vdagger", null, "found"]], offhand: [["stinger", 7], ["daggerofthedead", 7, "craft"], ["vdagger", null, "found"]],
                        note: "First the main hand, then the offhand; spares climb the weapon ladder." },
                },
                rules: ["Knife Belt as soon as it can be crafted: it unlocks Fan of Knives."],
            },
            mage: {
                modes: {
                    single: { mainhand: [["staff", 8], ["firestaff", 8]], offhand: [["wbook0", 4], ["scribeorb", 3, "craft"], ["laughingbook", 0, "craft"]] },
                    aoe: { mainhand: [["gstaff", 3, "craft"], ["sparkstaff", null, "found"]], offhand: [] }, // the Blaster takes both hands
                },
            },
            paladin: {
                modes: {
                    single: { mainhand: [["mace", 8], ["maceofthedead", 9, "craft"], ["concordmace", 9]], offhand: [["wshield", 6], ["cave_counterweight", 7, "craft"]] },
                    aoe: { mainhand: [["glolipop", 8], ["ololipop", 8], ["vhammer", null, "found"]], offhand: [["wshield", 6], ["exoarm", null, "found"]] },
                },
                rules: ["Armor: shop pieces and the Rugged set on the ladder, like the warrior (gear plan v3)."],
            },
        },
    },

    // Merchant: fulfil wishes from bag, bank or by upgrading own copies. Ours: risk floors, budgets, item lists, goals
    // (the tuning is in roles/workshop/defaults.js).
    workshop: {
        // Minimum success chance per upgrade step, by how the item is replaced (0: a failure only costs the attempt).
        risk: {
            shop: 0,               // re-buyable from an NPC
            compound: 0,           // compound items (three copies from drops)
            rare: 0,               // token / drop items (Hunter set, Phoenix weapons, ...)
            graceWindow: 0.25,     // grace farming only when the chance is at most this far below the floor
            // No floor (like shop gear): copies come from boxes we hold in numbers.
            free: ["helmet1", "gloves1", "pants1", "coat1", "shoes1",
                "ololipop", "glolipop"], // Lolipop Maces: no floor; the scroll choice weighs their copy value (replaceHours)
            // Up to Legendary (Crun, 480M) since v1.240.1 (upgrade strategy R1): the scroll choice weighs it like the others.
            maxScrollGrade: 3,
            // Only with scrollChoice off: the High scroll from this level (drop weapons / shop gear and armor).
            higherScrollFrom: 5,
            gearHighScrollFrom: 5,
            buyStrongerScrolls: true, // within the gear pot; owned/banked ones are used first
        },
        // No gold cap per wish since v1.240.5 (upgrade strategy R7, player decision 2026-11-28): a job may start whatever
        // it costs, the pots pace it day by day (was budgetPerWish { shop 1M, rare 4M, byItem 8M for Wanderer's pieces } -
        // it stopped a Heavy Underarmor at +6 and blocked the Loaded Die +1 with its 9.2M Rare compound scroll).
        // Upgrade strategy R2 (docs/architecture/upgrade-strategy.md): hours a new +0 copy takes for drops the leader's
        // guide has no route for (it skips bosses) - the Lolipop Maces drop only from Jr. (respawn 7.2 h) and Green Jr.
        // (14.4 h), one per kill. Everything else comes live from the leader's drop hours.
        // Fire weapons (v1.240.19, player 2026-11-28): Phoenix drops each at 4 %, and while the team farms normally it kills
        // about 3 Phoenixes an hour - 25 kills = ~8.3 h per copy. Since v1.240.20 the fallback only: the leader's boss route
        // (events.bossMinCycleMin) is faster and the cheapest way wins. The leader's guide counts the Phoenix as a boss and its
        // other routes (Weapon Box, glitches) came back as "practically never" on the scorpions - the resale value again.
        replaceHours: { ololipop: 7.2, glolipop: 14.4, firestaff: 8.3, fireblade: 8.3, firebow: 8.3 },
        // Grace farming (off): the fodder - a cheap upgradeable shop item no gear goal uses (Wooden Basher, 4,900 gold).
        grace: { enabled: false, fodder: "wbasher" },
        // Ladder pot: income share (last 24 h) for the materialGoals "ladder" budget; optional extra: { amount, until }.
        // (The 25M extra for the 100M bank slot, 2026-11-25 until 23:12Z, was removed after its review on 2026-11-26.)
        // No extra (player 2026-11-29, v1.240.31: from now on the pots run on income only). Was 100M from the stock
        // (2026-11-28 19:15Z and 20:25Z, v1.240.14 / v1.240.27) until 2026-11-29T20:30Z.
        bruteForce: { incomeShare: 0.25 },
        // At most this many upgrade tries per day for "item:level" (rare copies).
        dailyTries: { "mcape:8": 3 },
        // Shared material: a recipe waits while an item listed before it (or a material weapon goal) is still wished.
        materialOrder: { essenceofether: ["thundergrips", "moonshardearring", "windbelt"] },
        tokenOrder: { funtoken: ["rabbitsfoot", "mshield"] }, // token purchases in this order
        // Drop weapons that beat a fighter's worn one. With a gearPlan.weapons list that list rules; names, maxLevel,
        // craft and buy only matter for classes without one.
        betterWeapons: {
            names: ["fireblade", "firestaff", "firebow", "concordmace", "maceofthedead", "staffofthedead", "bowofthedead",
                "daggerofthedead"],
            maxLevel: 7,
            craft: ["daggerofthedead"], // crafted once the fighter's weapon is at gearGoals.upTo
            buy: [],        // bought with tokens when we hold none
            minChance: {},  // per item: chance each upgrade step needs
        },
        // The workshop never spends below share x the merchant's highest gold of the last 24 h (at most max).
        keepGold: { share: 0.2, max: 5000000 },
        // Gear goals: worn shop weapons to `upTo` (armor: the ladders since gear plan v3).
        gearGoals: {
            upTo: 8,                  // shop weapons
            stages: [7, 8],           // team-wide: every fighter's shop weapons reach a stage before anyone goes on
            // offhand: a second shop weapon (dual wield) goes to upTo too; shields, books, quivers stay out.
            slots: ["mainhand", "offhand"],
            weapons: [], // drop weapons: materialGoals and gearPlan.weapons
            // The gear pot: incomeShare of the last 24 h of income (minus consumables); everything on gear pays from it.
            budget: {
                incomeShare: 0.7,
                // One-time fresh start of every pot (no effect after 24 h). Optional: extra: { amount, until } on top.
                // Fresh start 2026-11-29 07:28Z (player, v1.240.31: every pot, income and spending from 0, the savings pot
                // too; no extras any more - the pots run on income only). Before: 2026-11-26 23:50Z (a new bank slot);
                // the extras of 2026-11-28 (50M gear, 100M ladder) were removed with this reset.
                resetAt: "2026-11-29T07:28:00Z",
                // (The 70M extra for the 100M bank slot, 2026-11-25 until 23:12Z, was removed after its review on 2026-11-26.)
            },
        },
        wishes: {}, // fixed wishes on top of the guide's, e.g. DmpxPala: [{ name: "concordmace", level: 4 }]
        compound: {
            autoUpTo: 3,  // auto compounding up to this level (each step still needs the risk tier's chance)
            // Jewelry to +5 (player decision 2026-11-26): a sink for the Phoenix's earrings - each step makes one of three,
            // a failure takes all three; per +0 copy it costs a few k. Wishes are served first (only spare copies compound).
            autoUpToByType: { earring: 5, ring: 5, amulet: 5, belt: 5 },
            keep: { "dexbelt:2": 2 }, // copies held back from auto compounding ("name:level": count)
            // v1.240.84 (player decision 2026-12-02): auto compounding gets a turn this often even while the material goals work;
            // Rings of Small Joys kept for a character that joins or is new (the rest are sold once every fighter wears +2 rings).
            everyMs: 5 * 60 * 1000, joyRingReserve: 2,
        },
        exchange: {
            items: ["gem0", "gem1", "seashell", "leather", "xbox", "candycane", "mistletoe", "ornament"], // seashell only while config.elixirs.exchange asks for it; xbox: Xmas Box at Xyn (v1.240.42); Holiday exchanges at Santa / Faith / Jayson (v1.240.58)
            // Crafted as soon as every ingredient is held (v1.240.42, player 2026-11-29): the Xmas Box from the nine Quantum Pieces.
            craftWhenComplete: ["xbox"],
            // Opened only when a wished item comes out of them.
            onDemand: ["armorbox"],
            // Hoarded, not exchanged, opened or used as a craft ingredient (v1.240.94) (empty the list for a big batch). holdLive: the web app's changes (lib/live-settings.js).
            holdLive: {},
            hold: ["gem0", "gem1", "marketparcel", "armorbox", "xbox"], // + Merrit's parcels; xbox: crafted, opened by hand for now (v1.240.49, player 2026-11-29); the Holiday exchangeables (candycane, mistletoe, ornament) were collected first (v1.240.58) and are exchanged since v1.240.88 (player 2026-12-02)
        },
    },

    // Merchant role. Ours: own wishes, the stand's home, what is sold, gifts, the Ponty round, class items, the bank's keep
    // list (the tuning is in roles/merchant/defaults.js).
    merchantRole: {
        // The merchant's own wishes: bought, crafted at Leo or reported as a drop shortage; kept in his bag, never
        // delivered, sold or banked. They come before the fighters' wishes and only keep the potion reserve.
        ownWishes: [
            { name: "stand0" },       // market stand (buy orders, Merrit's parcels)
            { name: "rod" },          // fishing: Rugged pieces
            { name: "pickaxe" },      // mining (later: the Mining Tunnel has moles)
        ],
        // Gathering with the merchant's own tools: the mainland pier by the fisherman (water within 24 px).
        gather: { fishing: { spot: { map: "main", x: -1560, y: 470 } } },
        // Market stand: the merchant's home on the town square with the stand open (buy orders, Merrit's hourly parcel).
        // Upgrade, compound, Xyn, Lucas and the potion shop are within reach; keep 40+ px from fixed NPCs. Orders: market.
        stand: { home: { x: -120, y: -112 } },
        goldReserve: { ratio: 0.2, min: 0, max: 1000000 }, // never spend below 20% of our gold (max 1M)
        // A plain name sells +0 copies, { name, maxLevel } up to that level. Never listed: Phoenix/event weapons, craft or
        // Witch's Cipher ingredients, Short Swords, Rugged/Heavy armor, accessories and books other than HP/VIT ones.
        sellLive: {}, // the web app's changes to the list below (lib/live-settings.js, v1.240.90)
        sellList: [
            "slimestaff", "mushroomstaff",
            { name: "stinger", maxLevel: 2 }, // +3 and up are rogue daggers
            // Wanderer's set: sold only when no ladder keeps the copy (workshop.isLadderStock) and no swap set carries it.
            "wcap", "wshoes", "wattire", "wbreeches", "wgloves",
            "snowball",
            // Holiday Season weapons (v1.240.48, player decision 2026-11-29): weaker than what we wear; one Ornament Staff
            // stays as a Holiday set piece for the priest's luck swap.
            "candycanesword", "xmace", "merry", "snowflakes",
            { name: "ornamentstaff", keep: 1 },
            // Grinch drops (v1.240.50, player decision 2026-11-29: the bank was full): one pair of Ice Skates (+25 speed in
            // Winterland) and one Grinch's Cape stay as event pieces, the rest is sold.
            { name: "iceskates", keep: 1 }, { name: "gcape", keep: 1 },
            // Holiday exchange rewards (v1.240.66, player decision 2026-11-30 - the exchange itself stays on hold): the Xmas
            // clothing and the Warm Scarf are sold, one Red Nose and one Santa's Belt (the priest's luck swap) stay. Hot
            // Chocolate and Eggnog are never sold (player: they stack, keeping all costs one slot each). Mittens: only what
            // the gloves ladders don't keep (ladder stock is never sold) - the budget can't upgrade ~78 of them.
            "warmscarf", "xmashat", "xmasshoes", "xmassweater", "xmaspants",
            { name: "rednose", keep: 1 }, { name: "santasbelt", keep: 1 },
            // Angel Wings (v1.240.89, player decision 2026-12-02): worse than the Horse Leather Cape the casters wear (+3 stat,
            // no armor), upgrades add little - one kept, the rest sold.
            { name: "angelwings", keep: 1 },
            "mittens",
            // Cave of Many Dreams weapons (v1.240.54, player decision 2026-11-30): Reed Scythe and Locktooth are sold, also
            // with the "cavefound" title (titles: a titled copy is sold too; other titles and shiny stay).
            { name: "cave_reedscythe", titles: ["cavefound"] }, { name: "cave_locktooth", titles: ["cavefound"] },
            { name: "hpamulet", maxLevel: 10 },
            { name: "vitring", maxLevel: 10 },  // STR beats VIT for the warrior too
            { name: "hpbelt", maxLevel: 10 },   // stat belts replace them; a worn copy stays
            { name: "helmet", maxLevel: 3 },
            // Shop weapons and the old quiver that did their job; a copy anyone wishes for is never sold (isReserved).
            { name: "mace", maxLevel: 7 },
            { name: "staff", maxLevel: 7 },
            { name: "blade", maxLevel: 5 },
            { name: "quiver", maxLevel: 2 },
            // Materials without a plan.
            "rattail", "smush",
            // Full bank (player decision 2026-11-25): Crab Claw weapons +0 (the Reed Scythe: see the cave weapons above). The
            // green Lolipop Mace is off the list since v1.240.90: the player keeps every Lolipop.
            "cclaw",
            "dawnwardaegis", // Skeletor drop, paladin-only shield
            "vitscroll", "lspores", // VIT stat scrolls (we use STR/INT/DEX; the shop sells them), Large Spores
        ],
        // Items the merchant hands to a fighter on its next delivery (one-off gifts).
        give: {
        },
        // Every online fighter gets one if it carries none - from the bank, else bought with tokens (Tracktrix: 4 at Daisy).
        onePerCharacter: ["tracker"],
        onePerCharacterKeepOwn: false, // the merchant keeps no copy for itself
        // Ponty round over other servers (main.js hop watcher): every everyHours full local hours (0 = off) and once at
        // testAt the merchant serves every fighter, banks, visits Ponty on each server and comes home.
        pontyRound: {
            enabled: true,
            // Home = the leader's server (util.teamServer); this one only until the leader's first heartbeat is stored.
            home: ["EU", "IV"], // EU IV since the team moved there (player decision 2026-11-30, was EU III)
            // Every server, PvP ones too (worth the risk); the home server is skipped automatically.
            servers: [["EU", "I"], ["EU", "II"], ["EU", "III"], ["EU", "IV"], ["US", "I"], ["US", "II"], ["US", "III"], ["US", "IV"], ["US", "V"], ["ASIA", "I"], ["ASIA", "II"],
                ["EU", "PVP"], ["US", "PVP"]],
            // Hourly again since v1.239.4 (player decision 2026-11-26): the ladders hunt bases (Rugged pieces need many tries),
            // a round takes 2-3 min; the Lost and Found access a hop ends is not used yet (later: the leader could hold it).
            everyHours: 1,                     // every full hour local time
            testAt: null,                      // one extra round at this ISO time
        },
        classItems: { priest: ["essenceoflife"], ranger: ["poison"] }, // skill ingredients, sent with every delivery
        // Kept in the bag, never banked.
        bank: {
            keep: [
                "tracker",
                "scroll0", "scroll1", "scroll2", "cscroll0", "cscroll1", "cscroll2",
                "essenceoflife", "poison", // skill ingredients for priests / rangers
                "stand0", "stand1",        // the market stand stays in the bag
                "rod", "pickaxe",          // the merchant's tools stay in the bag
            ],
        },
    },
};

// The tuning from the modules' defaults.js files (stage 7b), filled in where config.js has no value of its own.
const DEFAULTS = [
    require("./defaults.js"),          // main: watchdog, ui
    require("./travel/defaults.js"),   // travel tuning, movement
    require("./team/defaults.js"),     // party
    require("./combat/defaults.js"),   // meter, tickMs, combat, potions
    require("./encounters/defaults.js"), // events tuning
    require("./safety/defaults.js"),   // targeting: team safety, isolation, spot check, hit factor, mobbing, rage, live
    require("./farming/defaults.js"),  // hunts, drops, targeting (farm choice, crowded, occupied), cavalry
    require("./cave/defaults.js"),     // cave recorder
    require("./supply/defaults.js"),   // supply, elixir rules
    require("./classes/paladin/defaults.js"),
    require("./classes/priest/defaults.js"),
    require("./classes/rogue/defaults.js"),
    require("./classes/ranger/defaults.js"),
    require("./classes/warrior/defaults.js"),
    require("./classes/mage/defaults.js"),
    require("./gear/defaults.js"),     // fighters' gear
    require("./roles/workshop/defaults.js"),
    require("./roles/merchant/defaults.js"),
];
DEFAULTS.forEach(function (d) { fillDefaults(config, d); });

// Deep fill: a key we don't have takes the default (a copy); two plain objects are filled key by key; anything else we
// have (a value, an array, null) stays as it is.
function fillDefaults(ours, defaults) {
    Object.keys(defaults).forEach(function (k) {
        const d = defaults[k];
        if (!(k in ours)) ours[k] = copyDefault(d);
        else if (isPlain(ours[k]) && isPlain(d)) fillDefaults(ours[k], d);
    });
    return ours;
}
function isPlain(v) { return !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof RegExp); }
function copyDefault(v) {
    if (Array.isArray(v)) return v.map(copyDefault);
    if (isPlain(v)) { const o = {}; Object.keys(v).forEach(function (k) { o[k] = copyDefault(v[k]); }); return o; }
    return v;
}

module.exports = config;
