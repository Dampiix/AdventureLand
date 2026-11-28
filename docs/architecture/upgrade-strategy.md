# Upgrade strategy: which path per step, valued by replaceability (plan, 2026-11-27)

Status: **built on the branch `upgrade-strategy` (v1.240.0 - v1.240.9-pilot, 2026-11-28), deployed for a live test 2026-11-28, not merged.** Live test finding (v1.240.9): without the leader's drop costs the copy values fell back to resale and ~9 Fiery Staffs burnt with plain scrolls - such steps now wait (`valuePending` / `needValues` in scrolls.js); fire weapons and Lolipop Maces are back at +7 for now. Was: draft. Design talks 2026-11-25 and 2026-11-27 with the player; the rules below marked
*decided* are agreed, the ones marked *open* are not. Simulator: `scripts/sim-upgrades.cjs` (exact server formulas).
The income-based job limit (R7) comes last, once these rules exist.

## Why

- Brute force stops working above +7. The workshop today picks the cheapest scroll per step
  (`roles/workshop/scrolls.js` `bestScroll`, up to `risk.maxScrollGrade` 2) with a copy value from sell price, NPC price,
  drop hours x team gold/h or game value x 3 (`copyValue`). Rare copies are valued far too low (orange Lolipop Mace
  150k, Fiery Staff 160k), so the cheapest path burns them: one Lolipop Mace +8 costs ~170 +0 copies, about 51 days of
  Jr. kills.
- Primlings, Legendary scrolls and waiting are not part of the choice at all.
- The bot must stay independent of the player market (self-sufficient, works on a private server too).

## Server facts used

- **Upgrade / compound chance:** node/server.js socket `upgrade` / `compound` - base chance from `G.upgrades` /
  `G.compounds`, the higher-scroll bonus (upgrade `x1.2 + 0.01` up to the step to +10), offering branches by offering
  grade vs item grade, grace terms (item grace, own failure grace per level, offering grace) and the caps. Reproduced in
  the simulator; it matches the live previews of 2026-11-25 (14.3 / 24.9 / 30.3 %).
- **Legendary scrolls are NPC goods:** Crun (npc `thief`, map `level2` Underground, entrance from Spookytown, about
  -133, -187) sells the Legendary Upgrade Scroll for 480M and the Legendary Compound Scroll for 1.84B gold
  (`G.items.g`, no surcharge - the server's `buy` charges `g x quantity`, `p2w` items only x inflation). `markup` 10 / 20
  only lowers the NPC resale value (scroll3: 28.8M). The Ultimate scroll has no NPC.
- **Primling** (`offeringp`, grade 1): sources in `G.drops` - Fairy 100 % (rare, Halloween), Black Scorpion 5 %,
  Ms. Dracul 2.5 %, Phoenix 1/600, spider 1/5000, Merrit's Market Parcel 0.4 %. Real inflow without bonuses about
  1 per day (party with Welcome Back x3 gave 4.2/day, mage solo Phoenix x9 gave 9.8/day).
- **Essences:** Fiery Staff = Staff + Essence of Fire + 20k (craft); every fire weapon dismantles into one Essence of Fire.
  Blaster = Staff +8 + Essence of Greed + 180k; Essence of Greed has no `G.drops` source.

## Rules

### R1 - the path per step (*decided*)

A path is one way to try a step: scroll grade (the item's grade up to one above, Legendary included) x offering
(none / Primling). Per step the bot takes the path with the lowest cost:

```
cost = (V_copy + scroll + offering) / p  +  delay penalty
```

`p` = the live preview (grace included), `V_copy` = what the risked copy is worth (R2). Compounds risk three copies.

### R2 - copy value from replacement time (*decided*)

A +0 copy is worth its gold part plus the **hours a new copy takes** (live drop hours, see "The numbers come live
from the bot") x the **gold per hour**. Higher levels are built up from it with the same rule, carrying the
copy-farm hours H along (`H[L+1] = k x H[L] / p`).

- **Stock is not counted.** A full bank (635 Essences of Fire today) must not make copies cheap - the bot would burn
  them first and notice the shortage only when it is too late.
- Examples (estimates, see *open*): Helmet 3.2k (NPC, 0 h) / Fiery Staff 32k + ~0.6 h / orange Lolipop Mace 7.2 h
  (Jr. respawn) / Vampiric Hammer "days" (Lestat 2 x 0.5 % per kill, Crypt keys) / Blaster ~800M (the player's own-farm
  estimate for an Essence of Greed).
- Shop items have 0 h: nothing changes for them, brute force stays brute force.

### R3 - the delay penalty (*decided*)

Every path also pays **(its copy-farm hours - the fastest path's) x base gold per hour**: the time we have to do
without the upgrade, and every upgrade speeds up all further farming. Together with R2 the copy time counts twice (lost
farming + time without the upgrade) - accepted as a reasoned rule instead of a made-up factor.

Rejected: forecasting the gold per hour with the upgrade (too complex, and armor / resistance upgrades would show almost
no gain, so the long cheap path would always win); a fixed factor; the gear gain per day (the power curve flattens, late
upgrades look small but are wanted).

### R4 - constraints mean waiting, never a worse path (*decided*)

When the chosen path cannot run now - no Primling, the pot cannot pay the scroll - the step **waits or saves up**.
It never falls back to a cheaper, riskier path: that would burn the copies this whole rule protects (and risk the
Blaster, which cannot be replaced). There is **no maximum wait** - "waited long enough, go without" is exactly the case
that costs a fortune on expensive weapons. The choice depends only on values, never on how long a step has waited.

Fodder grace (failing a cheap item to fill our failure grace) is dropped: it never paid off in the simulator.

### R5 - the savings pot (*decided in part*)

The pots today (`roles/workshop/budget.js`): gear 70 %, ladder 25 % of the last 24 h income minus consumables, as a
sliding window - money a pot does not spend simply drops out after 24 h. A 480M scroll can never be paid that way.

- **Fed FIFO** (*decided*): every income piece adds its share to the pot as its own packet with a time stamp; spends
  take the oldest money first; a packet still unspent after 24 h moves into the savings pot. No reset, no start at 0
  each day, no double counting, no fixed time. The pot behaves for the workshop as it does today.
- It grows by itself when the normal upgrades dry up - just when the big steps become interesting.
- The reserve is **capped at the real gold** (the player may buy things by hand) and only the savings job may touch it
  (like `keepGold`). It survives reloads.
- *Decided 2026-11-28 (player):*
  - **Only the leftovers** feed it - the unassigned 5 % of the income does not.
  - **Only big purchases** draw from it: single purchases a day's gear pot can never pay (today the Legendary scroll).
    Normal upgrades never touch it.
  - **No cap:** it keeps everything, also while no big purchase waits.
  - **First come, first served:** when several big purchases wait, the one that started saving first is paid first.

### R6 - Primlings (*open*)

The player wants the bot to decide by itself whether a Primling pays off now - no fixed value, no value by stock alone;
buying Primlings by hand should make the bot use more.

- Candidate A, **shadow price**: every planned step's saving per Primling (live preview), stock plus measured inflow over
  the plan's horizon go to the best steps first; a step uses a Primling when its saving is at least the last one's that
  still gets one. In the bot the demand list is all open ladder rungs, not a small program. Simulated 2026-11-27
  (stock 20, 1/day): 292M (never) -> 210M (shadow), Primlings land on Fiery Staff +7/+8, Loaded Die, Lolipop +8,
  Ring of Intelligence +4.
- Candidate B, **replacement time** like the copies: 1/day -> 24 h -> 72M at 3M/h. Consistent with R2, but stock would
  not count, so buying Primlings would not change anything.
- *Decided 2026-11-27: candidate A* with two adjustments: the saving per Primling is computed with the R1-R3 costs
  (copy value from replacement time, delay penalty), the inflow counts at base rates (bought Primlings are stock, not
  inflow); and **reservation**: a step that wants a Primling and has none claims the next one and waits for it - a new,
  more important demand queues behind it instead of taking it away, and the step never goes on without.
- **Strict R4** (*decided 2026-11-28*): a step that wants a Primling waits for one when none is in stock - also the Fire
  weapons +8, whose saving (38M per Primling) is smaller than a day of delay. A delay price on the wait (tried
  2026-11-27) would send such steps on without a Primling, which is R4's "no worse path because of a constraint" again.
  With no inflow at all the step stays put (R7).
- The demand list never runs empty in the bot (every open ladder rung, new ones keep coming). The simulator models that
  as "the rest of the plan plus the whole plan once more"; without it the threshold fell to 0 near the plan's end and
  steps waited a day per Primling even on Helmets.
- Results (`--r6`; plan: 2 Fiery Staff +8, 3 Lolipop Mace +8, Helmet +8, Vampiric Hammer +6, Blaster +5; 1 Primling/day,
  200 runs; gold includes Legendary scrolls paid at once):

  | Stock | none | shadow (no waiting) | reserve, strict R4 |
  |---|---|---|---|
  | 0 | 2.39B, 153 d | 1.45B, 107 d | 1.20B, 146 d (85 d waiting) |
  | 20 | 2.39B, 153 d | 1.34B, 101 d | 1.20B, 126 d (65 d waiting) |
  | 50 | 2.39B, 153 d | 1.32B, 84 d | 1.20B, 97 d (36 d waiting) |

  Copies burned with reserve vs none: Fiery Staff 90 vs 229, Lolipop Mace 17 vs 140, Helmet 181 vs 194 (brute force
  stays), Vampiric Hammer 4.6 vs 9.9, Blaster 1.6 vs 2.8. With strict R4 more stock means less waiting, not other
  choices. For comparison the delay-priced wait gave 1.23B, 101 d (36 d waiting) at stock 20. The simulator's clock runs
  one job at a time, so its waiting days overstate the delay (the merchant works other jobs meanwhile).
- Today's jobs (`--now --stock 22`, snapshot 2026-11-28). The workshop never risks worn gear or a fighter's bag, so
  jobs start from new +0 copies; the one Blaster (the mage's) is not upgraded at all. Fire weapons (crafted from essence,
  goal +8 - `materialGoals.essenceoffire.upTo` raised to 8 in v1.240.6): High scrolls to +5, Rare from +5, Primlings on +6 -> +7
  (42 %) and +7 -> +8 (25 %). Lolipop Mace from the bank's +0: Primlings from +4 -> +5 on, +7 -> +8 High + Primling
  29 %. Threshold 11.1M.
- Finding for R7: even with Legendary + Primling, Blaster +5 burns ~1.6 copies per finished one - roughly a 35-40 %
  chance to lose the only Blaster on the way. The rule accepts it because the copy is valued at ~800M; whether an
  irreplaceable item needs a stop level instead is R7's question.
- Finite-plan artifact: near the plan's end the threshold falls to 0 and "shadow" spends ~30 Primlings on Lolipop Mace
  +2. In the bot the demand list is every open ladder rung and keeps growing.

### R7 - job gate (*decided 2026-11-28*)

R7 does not judge whether an item is worth it - the ladders and the gear plan decide that (player). It only covers how
a job is paid and when it stops:

- **No size cap** (player): a job may start whatever its expected cost; the pots pace it day by day. The fixed
  `budgetPerWish` (shop 1M / rare 4M, which stopped a Heavy Underarmor at +6 and blocks the Loaded Die +1 with its 9.2M
  Rare compound scroll) goes away.
- **Hard stop:** a step that wants a Primling while stock and inflow are both 0 stays put; the wish shows why ("waits
  for a Primling, no inflow").
- Money: the gear pot pays every step; the savings pot (R5) only single purchases a day's pot can never pay.
- Consequence to keep in mind: without a cap a very large job takes a share of the gear pot every day for weeks, so
  the order of the jobs (wish priority) decides who waits.

## Simulator results (2026-11-27, `--time`, 3M/h, 1000 finished copies per item)

+0 copies burned per finished item. Rules: *gold* = hours ignored (today), *once* = hours in the copy value (R2 only),
*twice* = R2 + R3. The Primling price is only a stand-in (8M / 72M) until R6 is decided.

| Item | gold | once | twice (8M / 72M) |
|---|---|---|---|
| Helmet +8 | 170 | 170 | 170 |
| Fiery Staff +8 | 170 | 68 / 139 | 46 / 113 |
| Lolipop Mace +8 | 170 (1,225 Jr. hours) | 9 / 28 | 7 / 14 |
| Vampiric Hammer +6 | 11.5 | 5.1 / 7.6 | 4.8 / 5.6 |
| Blaster +5 | 3.6 | 2.1 / 2.3 | 1.8 / 1.9 |

*Twice* picks the Legendary scroll on the last step of Vampiric Hammer +6 and Blaster +5 (+650M to 1B gold for 0.3-2
copies) - by R4 and R5 that means saving up for it, not falling back.

Run: `node scripts/sim-upgrades.cjs <G.js> --time [--rate 3000000] [--primling 8000000] [--targets 1500]`;
`--program` for the Primling policies (never / always / shadow / wait / unlimited).

## The numbers come live from the bot (*decided 2026-11-28*)

No separate measurement (player: the income follows from what the bot does and changes all the time). R2 and R3 read
the values the bot already keeps, as they are at the moment of the decision:

- **Gold per hour:** the merchant's net income of the last 24 h (`budget.js` `goalBudget().earned` / 24). The simulator's
  3M/h stands in for it.
- **Replacement hours per item:** the leader's guide already sends drop hours per item (`droptimes` ->
  `wks.dropTimes`, the best spot it knows) and the team gold per hour given up while farming that drop
  (`wks.dropCosts`, player decision 2026-11-20). The lost-farming part of R2 is drop hours x that given-up gold
  (farming the source earns gold meanwhile - player, 2026-11-27); the delay part (R3) is drop hours x the full gold per
  hour.
- **Gaps:** items the guide has no drop hours for (timer bosses like Jr., Crypt drops, crafted-only materials like
  Essence of Greed) need a fallback - a short config list (e.g. Lolipop Mace = Jr.'s respawn), else today's
  `scrollChoice.unknownValue`. What is missing is checked when building step 1.
- Shop items stay at their NPC price (0 h).

## Build steps (done on `upgrade-strategy`, each its own version; tests: `scripts/test-upgrade-strategy.cjs`)

1. v1.240.0 copy values (R2) - 2. v1.240.1 delay penalty + Legendary (R1/R3) - 3. v1.240.2 waiting instead of a worse scroll (R4) - 4. v1.240.3 savings pot (R5) - 5. v1.240.4 Primlings (R6) - 6. v1.240.5 no cap per wish (R7) - 7. v1.240.6 goals: fire weapons (`materialGoals.essenceoffire.upTo`, `weaponCaps`) and the carried Lolipop Maces to +8 (player 2026-11-28). Not covered by a test: the walk to Crun and a real Legendary purchase, an attempt with a Primling in the game. The plan as written before the build:

1. Copy values by R2 (base hours per item, config list for what data cannot give) in `scrolls.js copyValue`.
2. Path choice by R1 + R3 in `bestScroll` / the compound twin, Legendary scrolls included (`maxScrollGrade` 3, a buy
   trip to Crun).
3. R4: a step whose path cannot run waits (no fallback) - the wish shows why.
4. R5: FIFO packets in `budget.js`, the savings pot, its job.
5. R6 Primlings.
6. R7 job gate.
