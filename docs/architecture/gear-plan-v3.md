# Gear plan v3 – ladders per slot and the gear evaluation

> v1.240.75 (2026-12-01): `wishes` / `bonus` (carried pieces), `classes.<c>.luckSwap.items` and `classes.mage.blaster.names`
> became **swap sets** (`gearPlan.swapSets`, `gear/swap-sets.js`); a ladder entry may name a character. Both are edited on
> the web app's Gear page (README §20).
> v1.240.77 (2026-12-01, branch `weapon-ladders`): **weapons** have ladders too (section 12 done): `slots.mainhand` per class,
> a weapon `offhand` for the dual wielders, switch `ladders.weapons`; material weapons stay with the material goals,
> which read the same ladders (README §20).

Status: **steps 1 - 6 built** (2026-11-26, branch `gear-plan-v3`, live; the old way is gone - v1.239.3): the evaluation (`gear/gear-evaluation.js`,
checked live on the mage: attack / frequency / armor / resistance exact; burn measured), the ladder config
(`gearPlan.ladders`, `gear/ladders.js`, guide pages) and the merchant's ladder round (`roles/workshop/ladders.js`,
`scripts/test-ladder-round.cjs`) and the fighter's ladder equip (`gear/ladder-equip.js`, `scripts/test-ladder-equip.cjs`).
Next: the whole team live (the player starts the priest as leader), then the merge into main. Its own branch (`gear-plan-v3`, a big rebuild – see the
branch rule); pushed without asking while on the branch, merged into main after the live comparison.
Weapons stay on today's system for now (weapon lists, fire-weapon caps, the essence ladder); a ladder for weapons is a
separate plan afterwards (section 12).

## 1. Why

Today a slot is a chain of fixed steps: the warrior's helmet goes shop helmet → gear-goals stage +7 → stage +8 →
Rugged +7 (`replace`) → Rugged +8. Problems:

- A Rugged helmet that drops early waits until the shop helmet is at +8 - it is not even upgraded before.
- Every new item needs a decision "from which level is it worth it", written down as steps.
- A goal like the Loaded Die +3 needs every level as its own step (+0, +1, +2, +3).
- "Better" is decided in different places with different rules (the guide's valuation in the equip pass, a power
  model for the value report, stat checks in the merchant).

The new rule: write down only **which items, in which order, up to which level** per slot. The merchant decides each
round what the next improvement is by comparing against what the fighter wears **now**, with **one** evaluation that
uses the game's own formulas.

## 2. Terms

- **Ladder**: the ordered list of items for one slot of one class (or group), worst → best.
- **Rung**: one entry `[item, maxLevel, stop]`.
- **Stop**: a rung that is always better than everything before it - a fighter wearing it (or a later rung) is never
  offered an earlier one.
- **Better**: the gear evaluation (section 4) says the fighter's damage (priest: healing) per second is higher.

## 3. Config format

```js
gearPlan.ladders = {
    enabled: true,                      // off: today's chains / gear goals (rollback)
    slots: {
        // [item, max level, stop?]; for: a class or a group of gearPlan.groups (as today); pair: rings / earrings
        helmet:  [{ for: "tank",     ladder: [["helmet", 8], ["helmet1", 8], ["hhelmet", 8, true]] },
                  { for: "priest",   ladder: [["helmet", 8], ["wcap", 8]] },
                  { for: ["ranger", "rogue", "mage"], ladder: [["helmet", 8]] }],
        orb:     [{ for: "damage",   ladder: [["orbg", 1], ["orbof{stat}", 3], ["cave_loaded_die", 3, true]] },
                  { for: "priest",   ladder: [["orbg", 1], ["orbof{stat}", 3]] }],
        earring: [{ for: "priest",   pair: true, ladder: [["intearring", 4], ["moonshardearring", 2, true]] },
                  { for: "damage",   pair: true, ladder: [["{stat}earring", 4]] }],
        ...
    },
};
gearPlan.groups.damage = ["warrior", "ranger", "rogue", "mage", "paladin"];   // new group
```

- `{stat}` = the class's main stat (as today). A set from `SETS` may be used for a group of slots later; one rung per
  slot stays the rule.
- One ladder per slot and class: the first entry whose `for` matches the class is the class's ladder.
- `wishes` (chains with `replace`, `anytime`, `alts`, `from/to`), `gearGoals.stages` / `upTo` for armor, `equivalent`,
  `parallel` and `boxArmor` go away for slots that have a ladder (section 9). `bonus` (luck swap sets) and the
  `carry` entries (Blaster, Lolipops) stay as they are. The guide's own wishes stay for slots without a ladder.

## 4. The gear evaluation (`gear/gear-evaluation.js`)

Player idea 2026-11-26: not the guide, not guessed weights - the game's own formulas.

### 4.1 Interface

```js
const ev = createGearEvaluation({ G, calc: calculate_item_properties, dmg: damage_multiplier, config });
ev.value(profile, slotItems)                     // -> { dps, burnDps, armor, resistance, max_hp, stats }
ev.compare(profile, slot, a, b)                  // -> 1 (a better) | -1 (b better) | 0 (equal)
ev.firstBetterLevel(profile, slot, item, maxLevel) // -> the lowest level <= max that beats worn, or null
// a target is optional (tests only); the plan compares without one (decision 1, section 13)
```

- `fighterStats`: the fighter's report (4.4).
- `a`, `b`, `item`: `{ name, level, stat_type, p }` like an inventory item; `stat_type` is filled with the main stat
  when the merchant would scroll it at delivery (`statOnDelivery`).
- Pure: no game state is read except what is passed in; the merchant and the fighter's equip pass use it the same way.

### 4.2 Stats with a piece

The fighter's totals minus the worn piece plus the candidate:

1. Item properties of both with `calculate_item_properties(item)` (the client's own function: base stats, level
   growth, grades, stat scroll).
2. **Set bonuses** (`G.sets`): count the set pieces before and after; remove the old bonus level, add the new one
   (the priest's Wanderer's set: 4 pieces +10 % gold, 5 pieces +16 luck).
3. Derived stats with the server's `calculate_player_stats` (node_server.js) - only the parts that move:
   - attack = class attack (mage 30) + item attack (≥ 5) × main stat / 20 (`weapon_stat_attack`; paladin: str / 20 +
     int / 40) + flat attack (items, monster achievements), ×1.6 for the priest; `output` scales it (conditions too:
     Halloween Spirit +3 %);
   - frequency += level / 164 (to 80) + dex / 640 (to 160, then / 925) + int / 1575;
   - armor += str (to 160, then × 0.25); resistance += int (to 180, then × 0.25);
   - max_hp += str × 21 + vit × (48 + level / 3); max_mp += int × 15 + level × 5;
   - mp_cost += crit × 1.25 + lifesteal × 1.5 + manasteal / 5 + piercing / 15 (a mage's MP matters little - noted,
     not valued for now).

### 4.3 Value

- **Damage per second** = attack × frequency × crit factor × mitigation:
  - crit factor = 1 + crit / 100 × (1 + critdamage / 100) (server: a crit is × (2 + critdamage / 100));
  - mitigation = `damage_multiplier(target armor − apiercing)` for physical classes, `(target resistance − rpiercing)`
    for magical ones;
  - **burn** (weapon ability, e.g. the fire staff): chance attr0 % per attack (summed over worn pieces), a proc adds
    4.12 × the hit over 5 s (measured live 2026-11-26: 20.6 ticks of intensity / 5; crits count); a proc on a burning
    target cuts the old burn short but keeps a third of its intensity;
  - priest: healing per second (heal = attack) - the same formula without the target's defense.
- **No reference target** (decision 1): defense 0 and no map bonus (desert burn ×1.6 etc.) - only the fighter's own
  stats count, so zones and monster armor never change what is better.
- **Profile without short buffs**: what the gear doesn't explain is a residual per stat (achievements, elixir,
  conditions). Short combat buffs (seen live: +0.8 frequency for a few seconds) must not end up in it - known
  conditions are taken out explicitly before the residuals are measured (step 1 follow-up).
- **Tie** (equal to 0.1 %): armor, then resistance, then max hp, then the item's game value (`g`).
- **Stop** overrides: a stop rung (or a later one) worn → earlier rungs never win.
- Not valued (on purpose, for now): luck, gold, xp bonuses, speed, MP. Luck pieces live in the `bonus` swap sets.

### 4.4 The fighter's report

The `wishes` message (every 5 min and on change) gains `stats`: level, class, main stat, str/int/dex/vit, attack,
frequency, crit, critdamage, apiercing, rpiercing, armor, resistance, max_hp, output, damage_type - the server's
totals as the client has them. With the luck gear on, the stats from before the swap are sent (the worn report does
the same today).

### 4.5 Tests (`scripts/test-gear-evaluation.cjs`, real G)

- Mage: Loaded Die +0 vs Orb of Intelligence +1 (die wins - ~ +8.8 % vs ~ +1-2 %).
- Warrior helmet: shop +7 vs Rugged +5, Rugged +6 vs shop +7 (the player's example, section 5.3).
- Earrings as a pair; a piece without stat vs the same piece with the main stat; the Wanderer's set complete vs one
  piece swapped out; a tie decided by armor.
- The numbers next to the game's own numbers for the current fighters (their reported attack / frequency must come
  out of 4.2 within 1 %).

## 5. The merchant's ladder round (`roles/workshop/ladders.js`)

### 5.1 Per fighter and slot

```
worn   = the fighter's worn piece in this slot (pair: the weaker of the two first)
ladder = the class's ladder for this slot
stopAt = index of the last stop rung at or before the worn piece's rung (or -1)
for rung i from the back to max(stopAt, 0):
    item = rung.item, max = rung.maxLevel
    if item == worn.name:
        copies = our copies of item (bag + bank, unlocked, not worn, not reserved for another fighter)
        target = ev.firstBetterLevel(stats, slot, item, max, worn)        // a higher copy of the same item
        if target and a copy can reach it: return job(i, item, target)
        continue                                                          // nothing better from this rung
    target = ev.firstBetterLevel(stats, slot, item, max, worn)
    if target == null: continue                                          // even at max not better than worn
    if a copy can reach it (we hold one, or can get a base - 5.4): return job(i, item, target)
return none                                                               // slot done until something new shows up
```

`job(i, item, target)`: build `item` to `target` (upgrade or compound, whatever the item needs) from our best copy,
then deliver. The worn piece comes back with the next pickup and is a base for a later step.

### 5.2 Which job first

All fighters' jobs together, ordered like today's value report: gain (from the evaluation, % dps) per expected gold
(scroll choice cost, section 6) first; equal gain → the team-wide stage rule as a tie-breaker (the item at the lower
level first). One unit of work per round (one upgrade / compound attempt, a purchase, a craft), as today.

### 5.3 The player's example (warrior helmet: shop +8 → Rugged +8 → Heavy +8)

| worn | the round finds | delivers |
|---|---|---|
| Rugged +5 | Heavy: none; Rugged: no 2nd copy; shop: +8 beats Rugged +5 → first better level +7 | shop +7 (Rugged +5 back) |
| shop +7 | Rugged +5 → +6 beats shop +7 | Rugged +6 (shop +7 back) |
| Rugged +6 | shop +7 → +8 beats Rugged +6 | shop +8 |
| shop +8 | Rugged +6 → +7 beats shop +8 | Rugged +7 |
| Rugged +7 | shop at max does not beat it; no 2nd Rugged → none | – |
| Rugged +7 | a 2nd Rugged drops → up to +8 | Rugged +8 - max, done until a Heavy helmet |

### 5.4 Bases

In this order: our copies (bag, bank, pieces fighters handed back), the NPC shop, Ponty / players' stands (today's
wish orders and Ponty rules read the ladder targets instead of the wishes), craft (`G.craft`: Wanderer's pieces,
Winged Boots, Loaded Die from Cave Amber - only with every ingredient in stock, as `craftFromStock` today), boxes /
exchanges. A missing drop goes on the merchant's missing list (the leader's drop farming, later the item farm target).

### 5.5 Delivery

As soon as the built copy is better than the worn one (even by one stat point) - no fixed levels. The handover is
today's (`handOver`, stat scroll on delivery, earmark until the fighter has it, redelivery pause). The fighter's equip
pass puts it on because the same evaluation calls it better.

### 5.6 Rules kept

- Never upgrade a worn piece; copies earmarked for another fighter are not used.
- Locked / shiny copies stay out (as today). Daily tries (`dailyTries`), risk floors and the budget (gear pot, the
  per-job cap `budgetPerWish`) as today.
- Copies above a ladder's max level, or of items on no ladder, are spares: off-plan / sell rules as today
  (`off-plan-armor.js` reads the ladders).

## 6. Costs and risk

Per upgrade / compound step the existing scroll choice (`scrolls.js` bestScroll: expected gold per success). The
upgrade strategy (2026-11-25/26: offerings as options, the Primling's value from stock / farm time, grace) plugs into
this same step later; the ladder only decides **what** to build, the scroll choice **how**.

## 7. The fighter side

- `gear/wishes.js`: no class wishes for ladder slots; the report carries `stats` (4.4); the guide's wishes stay for
  slots without a ladder.
- `gear/equip.js`: for ladder slots the equip pass uses `ev.compare` instead of the guide; a stop rung worn keeps
  earlier rungs off; pairs as today (the weaker slot first).
- `gear/luck-swap.js`, `bonus`, `carry`: unchanged.

## 8. Logs and journal

- Merchant: `[workshop] ladder <fighter> <slot>: <item> +<target> beats <worn> (+x % dps)` when a job starts, and
  the delivery line. Journal tag `ladder` (new) - a few lines per hour at most.
- A slot that is "done" (max reached, nothing better possible) is logged once per day.

## 9. What it replaces

| today | v3 |
|---|---|
| `gearPlan.wishes` chains (`replace`, `anytime`, `alts`, `from/to`) for armor, orb, cape, jewelry, offhand quiver | `gearPlan.ladders.slots` |
| `workshop.gearGoals` stages / `upTo` / `capBy` for armor | the shop piece is the first rung (`["helmet", 8]`) |
| `fromTheBack` (later steps in stock first) | the round starts at the back |
| `boxArmor` (Rugged copies up to +8 while wished) | Rugged pieces are rungs |
| `equivalent`, `parallel: "opener"` (Wanderer's pieces next to shop armor) | Wanderer's pieces are rungs of the priest's ladders |
| fighter: class wishes per chain, `chainUpgrade`, `chainDowngrade` | the merchant's round + `ev.compare` in the equip pass |
| equip pass by the guide's valuation (ladder slots) | `ev.compare` |
| `gear/value.js` power model (value report gain) | the evaluation's dps (later; the value report keeps working meanwhile) |

Kept: weapons (weapon lists, fire caps, material goals, better weapons), `bonus` / `carry`, the guide's wishes for
slots without a ladder, the merchant's own wishes, sell / hold lists.

## 10. Migration (today's config → ladders)

| class | slot | ladder |
|---|---|---|
| all | cape | `["cape", 0]` (better capes: found, later rungs) |
| warrior, paladin | helmet | `["helmet", 8], ["helmet1", 8]` |
| warrior, paladin | pants | `["pants", 8], ["pants1", 8]` |
| warrior | chest | `["coat", 8], ["coat1", 7], ["mcape", 8, true]` |
| paladin | chest | `["coat", 8], ["coat1", 8]` |
| warrior | gloves | `["gloves", 8], ["gloves1", 8], ["fierygloves", 8, true]` |
| paladin | gloves | `["gloves", 8], ["gloves1", 8]` |
| warrior, paladin | shoes | `["shoes", 8], ["shoes1", 8], ["wingedboots", 7]` |
| priest | helmet / chest / pants | `["helmet", 8], ["wcap", 8, true]` / `["coat", 8], ["wattire", 8, true]` / `["pants", 8], ["wbreeches", 8, true]` |
| priest | gloves | `["gloves", 8], ["wgloves", 8, true], ["fierygloves", 8, true]` |
| priest | shoes | `["shoes", 8], ["wshoes", 8, true], ["wingedboots", 7, true]` |
| ranger, rogue, mage | helmet / chest / pants / gloves | the shop piece +8 (ranger gloves: `["gloves", 8], ["thundergrips", 8, true]`) |
| ranger, rogue, mage | shoes | `["shoes", 8], ["wingedboots", 7]` |
| ranger | offhand | `["quiver", 8]` |
| damage classes | orb | `["orbg", 1], ["orbof{stat}", 3], ["cave_loaded_die", 3, true]` |
| priest | orb | `["orbg", 1], ["orbof{stat}", 3]` (Loaded Die: the evaluation decides if it is ever offered) |
| warrior | ring (pair) | `["strring", 4], ["emberseal", 2, true]` |
| priest | ring (pair) | `["intring", 4], ["glacierseal", 2, true]` |
| ranger | ring (pair) | `["dexring", 4], ["suckerpunch", 2, true]` |
| rogue, mage, paladin | ring (pair) | `["{stat}ring", 4]` |
| priest | earring (pair) | `["intearring", 4], ["moonshardearring", 2, true]` |
| others | earring (pair) | `["{stat}earring", 4]` |
| all | amulet | `["{stat}amulet", 4]` |
| warrior, priest, mage, paladin | belt | `["{stat}belt", 4]` |
| rogue | belt | `["dexbelt", 4], ["knifebelt", 0, true]` (Fan of Knives from level 65) |
| ranger | belt | `["dexbelt", 4], ["windbelt", 2, true]` |

Where the evaluation and today's decisions might disagree (the Wanderer's pieces beat shop +8 only by their
small extras; Winged Boots vs Rugged Shoes +8 for tanks), the live comparison shows it; a stop flag or the rung order
settles it.

## 11. Steps (each with its tests; the branch stays deployable)

1. **Evaluation** `gear/gear-evaluation.js` + `test-gear-evaluation.cjs` (4.5). The fighters send `stats` (4.4).
   Check live: the module's attack / frequency for each fighter match the game's within 1 %.
   *Done for the mage (2026-11-26, `scripts/gear-eval-live.mjs`); open: warrior / priest live, the node test, the
   fighters' `stats` report, short buffs out of the profile.*
2. **Config**: `gearPlan.ladders` next to today's plan (switch off), the migration table (10), `groups.damage`;
   `gear-plan-guide.mjs` renders the ladders. Test: every class gets exactly one ladder per slot, `{stat}` resolves.
   *Done 2026-11-26: `gear/ladders.js` (laddersFor, checkLadders), `scripts/test-ladders.cjs`, four guide pages.*
3. **Merchant** `roles/workshop/ladders.js`: the round (5.1), job order (5.2), bases (5.4), delivery (5.5) on the
   existing develop / developCompound / handOver; switch per slot (`ladders.slots.<slot>.enabled`, start with orb and
   one armor slot). Tests: the helmet example (5.3) step by step, the Loaded Die +0 → +1 with three copies, stop rung,
   pairs, a base from the shop, nothing to do.
   *Built 2026-11-26.* How it plugs in:
   - The round's job per fighter and slot becomes one **wish** `{ name, level, stat, ladder: slot, gain, full }` in
     `wishList` - develop / compound, budget, value order (`gain` = % dps), earmarks, Ponty and delivery are today's.
     The fighter's own wishes for that slot are dropped (`replacedByLadder`); carried / bonus items stay.
   - The switch per slot is `gearPlan.ladders.onSlots` (`["orb", "helmet"]`; missing = all) next to `enabled`.
   - A job needs a copy that can reach the level (`canReach`: one copy or a shop / craft base for upgrade items; for
     compound items 3^level in +0 units) - else the round steps to an earlier rung. Ponty and buy orders therefore only
     see rungs we can already build (a missing Rugged helmet is not hunted yet - later, 5.4).
   - For running slots the gear goals, off-plan armor, empty-slot fill and better-copy delivery stay out.
   - Kept as bases (`isLadderStock`, checked by selling): copies on a team fighter's ladder up to the rung's max, not
     behind a stop rung the fighter wears; upgrade items only the best (fighters + 1).
   - The fighters send their stats with the wishes (not while the luck gear or a mode's weapons are on); the profile
     leaves short combat buffs out (G.conditions duration < 10 min, e.g. energized).
   - Seen in the helmet test: the evaluation values DPS only, so for the warrior a helmet step is +0.3 - 0.7 %; the
     Rugged piece wins by STR, armor only breaks ties.
4. **Fighter**: no class wishes for ladder slots, equip pass with `ev.compare` there. Tests: equip pass picks the
   evaluation's better piece, never undoes a stop rung.
   *Built 2026-11-26* (`gear/ladder-equip.js`): first in the equip pass, the bag piece with the most dps gain for a running
   ladder slot goes on (pairs: into the weaker slot); a stop rung worn keeps earlier rungs and pieces off the ladder away.
   Guide rows, chain steps, better-copy and empty-slot rules and the off-stat take-off leave those slots. A carried /
   luck-swap piece goes on only when it is a rung of our own ladder (the priest's Wanderer's pieces; the mage's swap set
   stays off). The piece it would put on is kept from the merchant (isReserved); our wishes for those slots are not sent.
5. **Live on the branch** (Viz team): slot by slot on; snapshots before / after (gear, gold spent, deliveries per
   hour); the merchant's ladder journal.
   *Started 2026-11-26 evening* (v1.239.0-pilot, `onSlots: orb, helmet, shoes`). The player's test with the mage: Loaded Die
   and Winged Boots +7 taken off and handed to the merchant. The boots came back at once (the ladder wish at the lowest
   better level +0 takes our best copy, +7). The orb: the merchant delivered Loaded Die, Orb of Intelligence, Orb of
   Beginnings +1 - strongest first - while the mage's luck swap (Snowman event) paused its equip pass; when it ended,
   the mage put on the die. Fixed on the way: copies marked "p" (cavefound) count as delivered as they are, never
   worked on; ladder wishes wait 15 min after a delivery instead of 6 h (`ladderRedeliverAfterMs`); the worn report
   carries "p"; `BOT_DEBUG_CTX` (main.js) for a look from the console (`workshop.ladderState()`, `gear.ladderState()`).
   *Player decision:* the merchant reads only what is worn - no report of the fighter's bag. A piece that is not put on
   in time gets the next copy delivered after it, a safety net (the extra pieces go back with the next pickup).
   *Every slot on* since v1.239.1. **Hunts** (v1.239.2, player decision): every rung behind the job that would beat the
   worn piece but cannot be built from what we hold is a hunt - in parallel (Heavy and Rugged at once), never built
   from. Ponty, players' stands and buy orders read them (`pontyWants` / `pontyCounts`); drop-only hunts of fighters
   playing now go on the farm list (`noteShortage`). Ponty for ladder items: one copy per item and visit (players'
   stands: the best offer per item), and no base below the target while we hold as many as the ladder keeps (fighter
   slots needing it + 1; compound items keep their own rule) - bought copies are never sold again. The fighter keeps
   sending its carried bonus wishes by item and level (the priest's Wanderer's Shoes +0 for the swap while it has none).
   Live: the mage's hunts are the Loaded Die +1 and the jewelry levels it used to wish itself.
6. **Clean-up**: remove the old chains, gear-goal stages, `fromTheBack`, `boxArmor`, `equivalent` for armor; README;
   merge into main.
   *Done 2026-11-26 (v1.239.3), merge after the team test:* `gearPlan.wishes` keeps only carried pieces; `shop`,
   `equivalent`, `parallel`, `found`, `caps`, `onSlots` and `workshop.boxArmor` are gone; `gearGoals` covers shop weapons only
   (`capBy` became the ranger's ladder `["coat", 9]`); `off-plan-armor.js` is `goals-core.js` without the off-plan rule;
   `fromTheBack`, the equivalents, `chainUpgrade` / `chainDowngrade` and the box-armor jobs are out. Selling: `isLadderSpare`
   (armor on a ladder no fighter needs) replaces the orphan-stat / done-box-armor rules; copies above a rung's max are
   kept (delivered as they are). An armor box is no base (player decision: what comes out is chance) - a Rugged piece without a copy is hunted; `exchange.hold` keeps the boxes shut as before.
   `ladders.enabled` is a kill switch now. The gear plan PDF shows the ladders, the class pages their ladder ends.

Rollback until step 6: `gearPlan.ladders.enabled = false` brought back the old behaviour; since step 6 it only stops the ladders (the branch's earlier commits keep the old way).

## 12. Afterwards / related

- **Weapons** with the same idea (ladders per class: shop weapon → fire weapon → ...; fire caps become max levels;
  the essence ladder stays the base source).
- **Upgrade strategy** (2026-11-25/26): offerings in the scroll choice, Primling value from stock / farm time, merchant
  permission rules - plugs into 6.
- **Item farm target** and **targeted upgrades** (`drops.target`, `workshop.upgradeGoals`, 2026-11-26) - their own
  small plans; targeted upgrades may become "a ladder without a fighter".

## 13. Decisions (player, 2026-11-26)

1. **No reference target**: the evaluation uses only the fighter's own stats (defense 0, no map bonus) - no zone
   differences (desert burn bonus) and no armor differences between monsters.
2. **Max levels**: orb of stat +3 (+4 is grade 2), Winged Boots +7 (+8 is grade 2). Capes: Horse Leather Cape +0 stays
   the end for now, a cape ladder comes later.
3. **Sucker Punch** (ranger ring) and **Knife Belt** (rogue belt) are both stop rungs.
4. **Wanderer's pieces of the priest are stop rungs**, on the condition that a Wanderer's piece replaced by a later
   rung (Fiery Gloves, Winged Boots) is kept for the luck swap as a `bonus` piece (it is not sold or used up).
