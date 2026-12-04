# Adventure Land Bot (v1)

One bot for a whole Adventure Land team: up to three fighters and one merchant, all running the same code.
The fighters farm, hunt bosses and level up; the merchant supplies them, sells, banks, trades with other players and upgrades their gear.

> **Version:** `1.240.90-pilot` (`bot/config.js` → `version`) · **Teams:** `Dmpx…` (main account) and `Viz…` (second account) · **Code:** `bot/` → in-game CODE slots 20–44

## Repository

| Folder | Content |
|---|---|
| [`bot/`](bot/) | The bot (modular since stages 1-7, see [§6](#6-architecture)): `main.js`, `config.js` + a `defaults.js` per area, `core/` (the targeting and events facades), `combat/` (the fighter loop), `safety/`, `farming/`, `encounters/`, `events/`, `team/` (party, team stats, team view, formation, magiport), `travel/`, `cave/`, `supply/`, `gear/`, `classes/<class>/`, `roles/merchant/`, `roles/workshop/`, `lib/` (util, comms, bus, game layer) |
| [`scripts/`](scripts/) | `deploy-bot.mjs` (uploads the bot into its CODE slots), gear catalog and gear plan generators |
| [`docs/gear-guide/`](docs/gear-guide/) | Gear plan (HTML/PDF, built from `config.gearPlan` by `node scripts/gear-plan-guide.mjs --account viz` - one page per class, the ladders, live worn gear) and the source charts |
| [`docs/gear-catalog/`](docs/gear-catalog/) | Item data for the gear catalog |
| [`docs/snapshots/`](docs/snapshots/) | Account snapshots (levels, gear, gold) and stats pictures over time |
| [`docs/research/`](docs/research/) | Comparisons with other bots |
| [`docs/headless/`](docs/headless/) | Headless plan (caracAL path), the package and web app plan (`WEBAPP.md`), studies |
| [`headless/caracal/`](headless/caracal/) | caracAL entry file (`bot.js`), started by `scripts/caracal.mjs` |
| [`docs/architecture/`](docs/architecture/) | The modular rebuild: module plan (`module-plan.md`), one document per stage (`stage-*.md`), the team view (`team-view.md`), the upgrade strategy plan (`upgrade-strategy.md`, draft) and the interactive module map (`module-map.html`) |

File paths in this README are relative to `bot/` unless they start with another folder.

---

## Contents

**Control: what you need day to day**
1. [Chat commands](#1-chat-commands)
2. [Start, stop, reload, deploy](#2-start-stop-reload-deploy)
3. [Config switches you will use](#3-config-switches-you-will-use)
4. [Storage keys worth knowing](#4-storage-keys-worth-knowing)
5. [Reading the logs](#5-reading-the-logs)

**How the bot behaves**

6. [Architecture](#6-architecture)
7. [Team, phases and roles](#7-team-phases-and-roles)
8. [Fighter: the main loop](#8-fighter-the-main-loop)
9. [Potions, resting and survival](#9-potions-resting-and-survival)
10. [Choosing where to farm](#10-choosing-where-to-farm)
11. [Safety checks](#11-safety-checks)
12. [Crowded, taken and too-strong spots](#12-crowded-taken-and-too-strong-spots)
13. [Picking the next monster](#13-picking-the-next-monster)
14. [Kiting and spacing](#14-kiting-and-spacing)
15. [Cavalry (Tracktrix)](#15-cavalry-tracktrix)
16. [Party play](#16-party-play)
17. [Events and world bosses](#17-events-and-world-bosses)
18. [Monster Hunts](#18-monster-hunts)
19. [Drop farming](#19-drop-farming)
20. [Fighter gear: wishes and equipping](#20-fighter-gear-wishes-and-equipping)
21. [Supply: loot, gold and potions](#21-supply-loot-gold-and-potions)
22. [Death handling](#22-death-handling)
23. [Classes and skills](#23-classes-and-skills)
24. [Merchant: the main loop](#24-merchant-the-main-loop)
25. [Selling and banking](#25-selling-and-banking)
26. [Market stand and player trades](#26-market-stand-and-player-trades)
27. [Ponty rounds over all servers](#27-ponty-rounds-over-all-servers)
28. [Workshop: wishes and upgrades](#28-workshop-wishes-and-upgrades)
29. [Workshop: gear goals and stages](#29-workshop-gear-goals-and-stages)
30. [Workshop: weapons and material goals](#30-workshop-weapons-and-material-goals)
31. [Workshop: compounding, exchanges, dismantling](#31-workshop-compounding-exchanges-dismantling)
32. [Money: pots, budgets and prices](#32-money-pots-budgets-and-prices)
33. [Watchdog and server hops](#33-watchdog-and-server-hops)
34. [Rules the bot never breaks](#34-rules-the-bot-never-breaks)
35. [Inactive or surprising settings](#35-inactive-or-surprising-settings)

---

# Control

## 1. Chat commands

Type these in the chat box of a game client that runs the bot. The game passes unknown commands to the bot's `handle_command` (`main.js`).

| Command | Where | What it does |
|---|---|---|
| `/pickup` | any fighter | Ask the merchant to come now (potions, loot handover). |
| `/ponty` or `/ponti` | any of our clients | The merchant starts a Ponty round on its next check (shared storage `bot_ponty_force`, dropped after 10 min). Started in minutes 0–29 of an hour, it counts as that hour's round. |
| `/phoenix` | leader | Search the Phoenix now and lift its 3 h pause. |
| `/jr`, `/greenjr`, `/mvampire`, `/fvampire`, `/skeletor` | leader | The same for Jr., Green Jr., Dracul, Ms. Dracul and Skeletor. In the party phase a runner searches them; in solo it only lifts the pause. |
| `/search <boss>` | leader | The same for any watched boss (default `phoenix`, e.g. `/search fvampire` for Ms. Dracul). Aliases: `phönix`, `phonix` → phoenix · `vampire`, `vampir`, `dracul` → mvampire · `msdracul`, `missdracul` → fvampire · `gjr` → greenjr. |
| `/agitate off\|swords\|splash\|chain\|splashstream\|config` | warrior | The warrior's Agitate mode, kept across restarts (`agitate_mode:<name>`). `config` goes back to the config's choice. Solo only: in a party the automatic decision applies. |
| `/dps` | leader or solo fighter | Print the damage meter now ([§16](#16-party-play)). |
| `/kills` | leader or solo fighter | Kills by target at death over the last 10 min, with the average luck the game rolled them with (v1.217.1, for the luck catch). Logged on its own every 10 min (`kills` tag, also in the journal). |
| `/safety [map]` | leader | Log every member's guide verdict and the team model's verdict for every monster on the map. |
| `/manual [on|off]` | leader | The player walks the leader without stopping its code; the members follow ([§17](#17-events-and-world-bosses)). Without an argument it toggles. |
| `/team` | any of our clients | What the team view shows from this character: every teammate in this client, its age, server, map, HP, farm, goal, event and status, plus how many messages went directly and how many through the server. |

Boss commands answer in chat with `[bot] …` (for example `only the leader (X) searches`).

## 2. Start, stop, reload, deploy

### Starting

1. Open the **leader** (`leader` in config.js) in the game client - or, to play one fighter solo, just that fighter.
2. Load CODE slot **20 `bot_main`** and press **Run**.
3. The leader starts the merchant and every `team` member as CODE-only characters in the same client (they play as members). A fighter you start yourself plays solo and starts the merchant if it is not running ([§7](#7-team-phases-and-roles)).

### Stopping

- **Stop** on the leader stops only the leader. CODE-only characters keep running until they are stopped too.
- While the [watchdog](#33-watchdog-and-server-hops) is on, a member that stops beating is restarted. Stop the leader first, or switch `watchdog.enabled` off.

### Deploying new code

The repo is the source of truth. `scripts/deploy-bot.mjs` uploads changed files into their slots through the Adventure Land JSON API.

```powershell
# main account (token from ADVENTURELAND_TOKEN)
node scripts/deploy-bot.mjs
# second account (token from ADVENTURELAND_TOKEN_VIZ)
node scripts/deploy-bot.mjs --account viz
```

[`deploy.bat`](deploy.bat) in the repo root does the second one by double-click: it reads the token from the user environment if the window lacks it, stops before uploading when `config.js` does not load, passes extra arguments on (`deploy.bat --dry-run`) and waits for a key at the end. Running code does not change on upload: reload each character afterwards.

| Flag | Effect |
|---|---|
| *(none)* | Upload the files that differ from their slot. |
| `--dry-run` | Only show what would change. |
| `--pull` | Copy slots that were edited in game into the repo. |
| `--force` | Upload even over in-game edits. |
| `--account <name>` | Another account; token from `ADVENTURELAND_TOKEN_<NAME>`. |

`scripts/.deploy-state*.json` remembers what was last deployed. A slot edited in game since then is not overwritten: run `--pull` first, or `--force`.

### Uploading is not running

Saving a slot does not change running code. Reload each character:

1. **Members first** (in party: the other fighters), then about 10 s later **the leader**. Reloading the leader does **not** reload running members.
2. **The merchant** only when it is idle: no trade trip, no Ponty round, empty upgrade queue. Check that `get("bot_trade_trip:<merchant>")` and `get("bot_ponty_round:<merchant>")` are `null` and `character.q` is empty.

### Headless with caracAL (in progress)

Since v1.240.60 the bot can also run headless under [caracAL](https://github.com/numbereself/caracAL) (plan and phases: [`docs/headless/PLAN.md`](docs/headless/PLAN.md)). caracAL runs one local entry file per character, [`headless/caracal/bot.js`](headless/caracal/bot.js); it loads the same CODE slots from the server (so `deploy-bot.mjs` stays the way to ship code) with its own `require_code`, because caracAL's `eval` runs at global scope and the game's `require_code` fails there.

`util.underCaracal()` (true only when `parent.caracAL` exists) is the one switch. The Steam / browser client is unchanged. Under caracAL:

- caracAL starts every character from its `config.js` (each in its own process), so no `start_character`; a team member counts as a member there (v1.240.62 - in Steam only a frame in the leader's page does).
- [`caracal/caracal.js`](bot/caracal/caracal.js) (v1.240.62) does what the leader's page does in Steam, through `parent.caracAL`: the merchant does its own server hops (`bot_hop_request`; caracAL restarts its process on the other server, realm key `SR_<REGION><ID>`, an unknown server is given up instead of landing on EU I); a watchdog in every character restarts a sibling whose heartbeat is silent for `watchdog.silentMs` where it was (one claim per character, `gapMs`, `maxPerHour`), and brings the merchant home when it is silent 6 min on a Ponty round or sell trip. It covers the leader too (the leader rescue) and never touches a character that doesn't run in caracAL.
- Chat commands come as files: `node scripts/caracal.mjs cmd <name|*> <command> [args]` (the bot runs them through `handle_command` within 2 s and logs the result).
- The market query uses the full address and the auth cookie; caracAL keeps its own storage (apart from Steam); without a leader heartbeat the team's home server is the one caracAL logged in to (v1.240.61), not `pontyRound.home` (EU IV).
- The team view has one registry per process there, so every reader falls back to messages (as for characters in different clients).

By double-click in the repo root: [`headless-stop.bat`](headless-stop.bat) stops the headless team and shows that nothing runs any more (then log in through Steam); [`headless-start.bat`](headless-start.bat) starts it again - close the Steam client first - and shows the report after 30 s. The team keeps running when the window is closed. The same from any terminal:

```powershell
node scripts/caracal.mjs start
node scripts/caracal.mjs status
node scripts/caracal.mjs team
node scripts/caracal.mjs report
node scripts/caracal.mjs cmd VizPri ponty
node scripts/caracal.mjs release VizWar
node scripts/caracal.mjs take VizWar
node scripts/caracal.mjs stop
```

**caracAL and the web app run as one unit** (phase A of [`docs/headless/WEBAPP.md`](docs/headless/WEBAPP.md)): the launcher [`headless/run.mjs`](headless/run.mjs) `start` copies the entry to `<caracAL>/CODE/viz/bot.js` and starts a supervisor in the background, which starts caracAL and the web server ([`headless/web/server.mjs`](headless/web/server.mjs)) as its own processes, notes them in `<caracAL>/run.pid` and starts either again if it ends (logs: `<caracAL>/logs/run.log`, `web.log`, `caracal-out.log`; the game and bot log in `logs/caracAL.log.jsonl`); `stop` ends exactly that process tree (`taskkill /T` on Windows, the process group on Linux) plus leftovers of an older run; `status` shows what runs, its memory and the web app's addresses. `scripts/caracal.mjs start|stop|status` and the `.bat` files call it. No fixed paths: the caracAL folder is `CARACAL_DIR`, else `../AdventureLand-headless/caracAL` next to the repo; the launcher's settings are `<caracAL>/headless.json` (created with `{ "port": 925, "listen": "0.0.0.0", "password": "" }`). No autostart on the PC - that comes with the box. **The web app** (`http://localhost:925`, from the phone `http://<the PC's home network address>:925`) shows the report live, every 10 s: a card per character (heartbeat, HP, level, XP/h, starts by cause, what it does), merchant gold, the last Ponty round, deaths, errors, the last warnings. It answers private addresses only (home network, never the internet) and only reads in this phase. **State files** (v1.240.67, phase B, [`caracal/live.js`](bot/caracal/live.js)): under caracAL every bot writes `<caracAL>/live/<name>.json` every 5 s - level, XP, XP per hour over the last hour and the time to the next level, gold, HP/MP, where, status, farm target, team goal, event, manual mode, worn gear, the bag, the last 50 drops we looted (with the monster: from the fighter's target notes, the chest matched to the death within 1.5 s before or after it - the server sends either first, v1.240.68) and our own gold from every chest of the party (v1.240.72: the server sends each member its own amount in `chest_opened` - chest gold x its party share x the opener's gold bonus, after tax; the overview's "Team chest gold" is the sum over the fighters, with the real split), the last 30 journal lines; the web server serves them as `/api/live`. **Pages** (phase C, `headless/web/app.js`, `style.css`): **Overview** - a card per character (XP bar, XP/h, time to level-up, gold, HP/MP bars, status, farm target / event / team goal, manual mode, starts by cause), team chests and chest gold of the last hour, drops per hour per item (v1.240.107: the items looted in the last hour, summed over the team), a Reset of all per-hour numbers (v1.240.108, logged in: every character measures from then on), merchant gold, deaths, errors, the latest drops; a click on a card opens the **character page** - gear and bag drawn like the game's character sheet and inventory (the 4 x 4 slots in the game's order with the empty-slot shades, 7 columns, the game's item icons, level and stack size in the corners, a light border for +9 and up / compound +5 and up; a tap shows the item's name), its drops, its journal; **Drops** - every character's drops, newest first, filter by character and item / monster; **Run** - the report (starts by cause, last death and error, warnings). Names and icons come from caracAL's game data (`/api/names`: `gem0` shows as Raw Emerald); the game's sprite sheets are fetched once from adventure.land into `<caracAL>/web-cache` and served as `/img/<sheet>.png` (only the sheets the game data names). Updated every 5 s. **Control** (phase D, v1.240.69): needs the password from `headless.json` (`"password": "…"`; none set: steering is off; read on every request, no restart needed), then an HttpOnly cookie; every steering request also needs the page's own `X-Viz` header. Control has two parts (v1.240.70): **Switches** (events, hunts, Ponty, bosses, actions) and **Monsters** - every monster of the game data as a tile with its picture as the game cuts it (G.sprites / G.dimensions), its name **and key** (three monsters are called Scorpion: `scorpion`, `gscorpion`, `xscorpion`), HP, XP and maps; unreachable ones (no spawn, only an instance or a map the game hides, the Cave of Many Dreams) are greyed out with the reason and can't be picked; search by name, key or map, sort by HP / XP / name; tapping picks monsters in order and "Farm these" sets them as the farm list. Each reachable tile also shows the **leader's team model** (v1.240.71, [`caracal/live-model.js`](bot/caracal/live-model.js), `live/team-model.json` every 60 s): the bot's own check (✓ safe, or why not - abilities, cooperative, not safe for a member, spots taken), the abilities, kills/h = 3600 / (HP / team damage per second + 1.5 s), XP/h and gold/h with gold per kill = (1 + 1.04 x base gold) x 1.412 x gold bonus x 0.9 (`G.base_gold` of the map, sent by the server at login), how long the team farmed it; spots killed faster than the walk to the next target are marked walking-limited (≤, ranked at half); sort by gold/h or XP/h, filter safe only. Single-target damage only, so splash spots (Agitate) come out low. **Items** (`/api/item`, `headless/web/drops.mjs` = the drop module's arithmetic through tables, chests, boxes and exchanges): every item with its icon; tapping one lists its sources with the chance per kill, kills/h and time per copy, reachable and safe or not; "Farm this item" sets the up to 3 fastest safe sources within 30 days per copy as the farm list (else it says there is no sensible spot). **Live settings** ([`caracal/live-settings.js`](bot/caracal/live-settings.js)): the farm target for the team (`targeting.farm`, a monster, an ordered list of 1-10 - the first one not blocked - or "the bot decides" - hunts, Witch's Cipher and boss events still come first; the leader picks again at once), events and bosses on/off (`events.enabled`), always / never per boss of `events.policy`, Daisy's hunts (`hunts.enabled`), the Ponty round (`merchantRole.pontyRound.enabled`) - only settings the bot reads on every step. The web app writes a command file (`set <key> <json>` / `clear <key>`, also `node scripts/caracal.mjs cmd '*' set targeting.farm '"bee"'`); one bot takes it, checks it against the whitelist and stores `bot_live_settings` in caracAL's storage; every character lays the values over its config within 2 s, a cleared one gets config.js's value back, and they stay over restarts and deploys until set back to config.js. Buttons: `/manual` on/off for the leader, Ponty round now, release / take. Tests: `node scripts/test-live-settings.cjs`, steering in `scripts/test-headless-run.mjs`. Tests: `node scripts/test-live.cjs`. Merchant commands through `cmd VizMerch …`: `why <item>` (v1.240.110) logs for every copy we hold (bag, bank) whether the merchant sells or keeps it and the rule that decides it (the sell check itself returns the reason); `unprotect <item> [item …]` (v1.240.109) lifts the 24 h sell protection of a piece a gear edit dropped off the plan. `unlist <item>` (v1.240.114) takes the stand's sell listings of an item down (the stand leaves listings of items off `market.sell` alone); with the stand closed it waits in `bot_unlist` until the stand is open. Book of Cheer (player decision 2026-12-04): only into players' buy orders (`market.sellTo`, +0 from 5M, +1 from 40M, +2 from 100M), never to the NPC, not at our stand. The full bank round that takes sellables out of the bank runs every 30 min again (v1.240.111: the store-only visit before a pickup pushed it back, it ran 4 times in 17 h; test `scripts/test-bank-trips.cjs`). `team` shows the heartbeats in caracAL's storage; `report` sums up the run since caracAL's start, read only from its log and storage (`scripts/caracal-report.mjs`): per character server, heartbeat age, level, XP/h, starts and what it does now; the starts split into server hops, takes, watchdog restarts, login retries and UNPLANNED restarts (crashes); our own deaths, caught errors, the last warnings, the last Ponty round and the merchant's gold since the start - the session key never appears. `release <name>` stops one character in caracAL so the player can log it in through Steam; `take <name> [REGION ID]` starts it in caracAL again (close it in Steam first) - a caracAL restart starts every character of its config again. The caracAL folder's `config.js` holds the session key and the characters (script `viz/bot.js`, realm `SR_EUIV`) and stays outside the repo. A character runs either in caracAL or in Steam, never both. Tests: `node scripts/test-caracal.cjs`, `node scripts/test-caracal-report.mjs`, `node scripts/test-headless-run.mjs`.

## 3. Config switches you will use

Our decisions live in [`config.js`](bot/config.js) (slot 21 `bot_config`): the team, prices, the gear plan, bosses, farm targets, item names. The tuning (timings, distances, thresholds) lives in the `defaults.js` file next to the modules that use it (`combat/`, `safety/`, `farming/`, `encounters/`, `team/`, `travel/`, `supply/`, `cave/`, `gear/`, `classes/<class>/`, `roles/workshop/`, `roles/merchant/`, and `bot/defaults.js` for main). At load config.js fills in every setting it has no value for; a value set in config.js always wins, so a tuning value can be overridden there for us only. Some of the switches below live in a defaults file now - setting them in config.js works the same. These are the ones you change most often.

### Solo or party

No config change for solo play (v1.238.4, [team-config.md](docs/architecture/team-config.md)): **how** a character is started decides.

| Goal | What to do |
|---|---|
| **The party** | start the leader (`leader`); it starts the merchant and every `team` member in its window |
| **One fighter solo** (e.g. the warrior, Lone Wolf) | start just that fighter in its own window - a team member started by you plays solo, also when the leader comes online later; it brings the merchant along |
| **A new character** | add it to `account.characters`; into `team` if it should play in the party |
| **Who plays together** | `leader` + `team` (at most three fighters online) |

### Where to farm

| Goal | Change |
|---|---|
| Force a farm target for the whole team | `targeting.farm: "cgoo"` or a list `["mummy", "booboo"]` (the first one not blocked). `null` = the bot decides. |
| Force a target for one character | `team.farm: { VizRng: "bee" }` |
| Fallback when the progression guide has no answer | `targeting.fallback: "goo"` |
| Rare monsters attacked first | `targeting.rare.types` |
| Take a crowded or shared spot sooner or later | `targeting.crowdedAfterMs`, `crowdedForMs`, `occupiedForMs`, `stayIfKills` |
| Waypoints for dangerous routes | `travel.via: { spookytown: "halloween" }` (there), `travel.leaveVia: { spookytown: "halloween" }` (back) |

### Bosses and events

| Goal | Change |
|---|---|
| Join or skip an event or boss | `events.policy.<name>: "always" \| "never"` |
| Minimum team level per event | `events.minLevel` |
| How often the Phoenix is searched | `events.searchEveryMs` (20 min) |
| Bosses the team searches / only fights when met | `events.search` / `events.engage` |
| Parallel search in the party | `events.splitSearch` |
| Runner for Dracul, Ms. Dracul, Jr., Green Jr., Skeletor | `events.runner.enabled`, `runner.bosses` (interval per boss) |
| Hunt a boss nonstop with the runner | `events.farmBosses: ["phoenix"]` |
| Pause after a death at a boss | `events.boss.pauseAfterDeathMs` (3 h); lift it with `/phoenix` etc. |

### Combat

| Goal | Change |
|---|---|
| HP potion thresholds | `combat.potionHpBelow` (0.8), `hpCriticalBelow` (0.3), `hpWhenFits` (true) |
| MP potion thresholds | `combat.potionMpBelow` (0.5), `mpFirstAboveHp` (0.65), `mpTopUp` (0.5) |
| Resting after a fight (solo) | `combat.recover` |
| Kiting | `combat.kite.enabled` |
| Warrior Dash | `classes.warrior.dash.enabled` (now `false`) |
| Warrior Agitate | `classes.warrior.agitate.enabled`, `.monsters` (`"auto"`), or `/agitate` in chat |
| Warrior sword swap | `classes.warrior.swordSwap.enabled` |
| Priest heal thresholds (a heal also goes out as soon as a full one fits: `healWhenFits`, v1.240.97) | `classes.priest.healBelow`, `partyHealBelow`, `partyHealOne` |

### Merchant, market and money

| Goal | Change |
|---|---|
| Stand buy orders | `market.buy: [{ item, price, want }]` |
| Stand sell orders | `market.sell: [{ item, price, keep, max }]` |
| Sell into other players' buy orders | `market.sellTo.items: [{ item, level, minPrice, keep }]` |
| Buy from other players' stands | `market.sellTo.buyFromPlayers` |
| Ponty buying rules | `market.ponty` (`maxShareOfOwn` 1.2, `maxShareOfPot` 0.2) |
| Ponty rounds over all servers | `merchantRole.pontyRound.enabled`, `everyHours` (1) |
| What the merchant sells to NPCs | `merchantRole.sellList`, `merchantRole.sellBuyable` |
| What stays in the bag at the bank | `merchantRole.bank.keep` |
| Share of income for gear | `workshop.gearGoals.budget.incomeShare` (0.7) |
| One-off extra gold for a pot | `gearGoals.budget.extra: { amount, until }`, `bruteForce.extra` |
| Fresh start of every pot | `gearGoals.budget.resetAt: "<ISO time>"` |
| Never spend below | `workshop.keepGold`, `merchantRole.goldReserve` |

### Gear and weapons

| Goal | Change |
|---|---|
| Weapon list per class (worst → best) | `gearPlan.weapons` |
| Highest level for list weapons | `gearPlan.weaponCaps` (`default: 7`) |
| Essence and Bones goals | `materialGoals.materials.<material>` (`upTo`, `deliver`, `budget`, `buyCopies`, `sources`) |
| Items turned into material | `dismantle.names` |
| Gear ladders per slot and class (gear plan v3) | `gearPlan.ladders` (`enabled`: kill switch) |
| Weapon ladders (main hand, dual-wield offhand), v1.240.77 - also a switch on the web app's Control page | `gearPlan.ladders.slots.mainhand` / `offhand`, `gearPlan.ladders.weapons` (switch) |
| Swap sets (carried pieces: AoE weapons, luck sets), v1.240.75 - also on the web app's Gear page | `gearPlan.swapSets` |
| Predefined sets (Wanderer's …), v1.238.10 | `SETS` + `setItems(name)` / `setWishes(name, entry)` at the top of `config.js` |
| Shop weapon stages | `workshop.gearGoals.stages` (`[7, 8]`) |
| Never equip | `gear.noEquip` |
| Ponty base buying | `workshop.baseTargetPieces` (1), `maxBaseCopies` (20) |

### General

| Goal | Change |
|---|---|
| Restart silent members | `watchdog` |
| Hide gold and kill lines in the game log | `ui.hideGoldLogs`, `ui.hideKillLogs` |
| Use the Town teleport on long routes | `movement.useTown`, `townMinDistance` |

## 4. Storage keys worth knowing

The bot keeps state in the game's `get()` / `set()` storage, which all our windows share. Read a key with `get("key")` in a client console or a CODE snippet. Clear it with `set("key", null)`.

A running bot keeps most of these in memory and writes them back on every change. Clear a key and then **reload** that character, or use the chat command where one exists.

**Names** (v1.233.0, player decision 2026-11-24): the bot's own names carry no account name - storage keys `bot_…`, page variables `__bot…`, message protocol `bot1`. Until v1.232 they started with the first account's prefix; the first start of v1.233.0 moves the old stored keys to `bot_` (a key that already exists under the new name wins), takes the old socket listeners off and undoes the old `cave_request` wrapper (`main.js`, `migrateFromOldPrefix`). Character names in logs and the status box lose their team prefix (`util.shortName`: the fighters' common start, e.g. "Viz").

| Key | Holds | Clearing it… |
|---|---|---|
| `bot_ponty_round:<merchant>` | Running Ponty round | aborts a stuck round |
| `workshop_blocks:<merchant>` | Workshop jobs paused after a stop (until time) | retries every paused job at once |
| `bot_trade_trip:<merchant>` | Running trade trip | aborts a stuck trip |
| `bot_ponty_force` | `/ponty` request | cancels the request |
| `bot_hop_request:<merchant>` | Server hop request | — |
| `bot_boss_pause:<leader>` | Boss pauses after deaths | lifts them (better: `/phoenix` …) |
| `bot_boss_search:<leader>` | Next search time per boss | makes every boss due |
| `bot_farm_experience:<name>` | Proven spots, 1 h death blocks | removes death blocks |
| `bot_crowded:<name>` | Crowded spots and their doubling | frees crowded spots |
| `bot_strong_spots:<name>` | Spots waiting for the Cavalry | — |
| `bot_cavalry_next` | Next Cavalry call (account-wide) | — |
| `agitate_mode:<warrior>` | `/agitate` override | back to config |
| `agitate_stats:<warrior>` | Learned splash, scale and denies per monster | relearns from scratch |
| `workshop_earmarks:<merchant>` | Copies reserved for fighters | releases them |
| `workshop_delivered:<merchant>` | Delivered wishes (6 h pause) | allows redelivery now |
| `workshop_worn:<merchant>` | What each fighter wears | refilled on the next wishes |
| `workshop_wishes:<merchant>` | Each fighter's wish list | refilled every 5 min |
| `workshop_income:<merchant>` | 24 h income and spending (all pots) | **resets every pot** |
| `bot_beat:<name>` | Heartbeat `{at, server, hp, rip}` | — |
| `bot_journal:<name>` | Last 400 decision lines with timestamps | — |
| `bot_ponty_bought` | Last 200 purchases (Ponty, orders, players) | — |
| `bot_ponty_round_log` | Last 50 Ponty rounds | — |
| `bot_trade_log` | Last 100 player trades | — |
| `bot_value_report` | Last value report | — |

## 5. Reading the logs

Every bot line starts with a tag: `[tag] text`. The status box above the character shows the current action in about 13 characters (`util.shortStatus`, v1.236.2 player decision): the important word first - `>` walks to (`> cgoo`, `> Daisy`, `> phoenix`), `@` is there and waits (`@cgoo`, `@phoenix`), `?` searches (`? phoenix`, `?phoenix wait`); then e.g. `wait Pri`, `kite gscorp`, `strong booboo`, `cav booboo`, `agi 4 on us`, `rest 62%`, `helmet1 3>7`. Monster names of 8+ letters are cut to 6 when the text is still too long. The long texts stay in the code; the log keeps the details.

| Tag | Who | About |
|---|---|---|
| `bot` | all | start, version, watchdog, hops |
| `target` | fighters | farm target and why (`farm target: X (guide, team model)`) |
| `combat` | fighters | potions, resting, heal-up, danger |
| `safety` | fighters | skipped monsters, unsafe spots |
| `event` | fighters | live events, boss searches, kills, pauses |
| `hunt` | fighters | Monster Hunts and Daisy trips |
| `drops` | leader | drop farming and spot values |
| `gear` | fighters | wishes, equipping |
| `cavalry` | fighters | Cavalry calls and resets |
| `party` | fighters | invites, waiting, chest opener |
| `dps` | leader / solo | damage meter every 5 min |
| `death` | fighters | what killed us (last 10 s of hits, potions) |
| `warrior`, `priest`, `rogue`, `paladin` | that class | skill decisions (Agitate pulls, sword swap, Dark Blessing, Smoke …) |
| `move`, `loot`, `comms` | fighters | failed routes, chest diagnosis, failed messages |
| `supply` | fighters | handovers, self-buying |
| `merchant` | merchant | pickups, selling, banking, trips, rounds |
| `workshop` | merchant | upgrades, deliveries, budgets, purchases |
| `value` | merchant | value report (gain per hour per wish) |

The lines tagged `target`, `drops`, `hunt`, `event`, `party`, `cavalry`, `dps`, `kills`, `scout` and `rage` (rage zones and rage walls, v1.238.0) also go into the **decision journal** (`bot_journal:<name>`, last 400 lines).

The merchant logs a **workshop report** every 10 min, for example:

```
budget: goals Xk, ladder Yk, shopping 0k (24h: in G - fighters F, sales/other S; consumables C; gear spent P)
| working on: wcap+7 VizRng | essenceoffire goals: fireblade+7 p1 VizWar (U used) | mbones goals: …
```

---

# How the bot behaves

## 6. Architecture

`main.js` runs on every character. It loads the config, finds the character's role and team, and loads the modules for that role:

- **fighter:** party, team stats, cave, hunts, events, drops, class module, targeting, gear, supply, then the fighter loop;
- **merchant:** workshop, scout, then the merchant loop;
- **everyone:** the bus, comms and its entry in the team view.

Only `main.js` calls `require_code()`. Every other module is a factory: it gets either a view of the modules it uses (`moduleView(ctx, names)`, read and written through to `ctx`; `scripts/check-views.cjs` keeps the lists complete) or an explicit deps object. A slot whose entry file loads others with a relative `require("./x.js")` is a bundle; small stateless helpers (`lib/game.js`, `team/team-view.js`, `safety/spots.js`) may ride along in several bundles - they keep their state on the page, not in the module.

| File | Slot | Purpose |
|---|---|---|
| [`main.js`](bot/main.js) | 20 `bot_main` | Entry point, role lookup, starts the team, chat commands, watchdog, hop watcher |
| [`config.js`](bot/config.js) | 21 `bot_config` | Our decisions (team, prices, gear plan, bosses, farm targets, item names); the tuning comes from the `defaults.js` files next to the modules (bundle, stage 7b: filled in at load, ours win) |
| [`lib/util.js`](bot/lib/util.js) | 22 `bot_util` | Shared helpers (bundle, pilot step 2): a facade over `geometry`, `names`, `storage` (journal, heartbeat), `status`, `combat-math` (damage, hit factors, mobbing, fear, kite risk), `items`, `game` (the game layer: our HP/MP, skills, thin client wrappers), `walking`, `monster-rules`, `team`, `basics` |
| [`lib/comms.js`](bot/lib/comms.js) | 23 `bot_comms` | Messages between our own characters: directly to a teammate in our client (team view step 2), through the server otherwise (bundle with the team view) |
| [`core/targeting.js`](bot/core/targeting.js) | 24 `bot_targeting` | Farm spot, safety checks, target picking - the facade (bundle, stage 4b) of `safety/` (spots, deaths, team-safety, live-safety, rage-zones, spot-check, boss-hold) and `farming/` (spots-taken, farm-choice, cavalry-plan, target-pick); the parts share one internal state `tgt` |
| [`supply/supply.js`](bot/supply/supply.js) | 25 `bot_supply` | Fighter side of loot, gold and potions (deps: config, util, comms, gear, cave) |
| [`combat/fighter.js`](bot/combat/fighter.js) | 26 `bot_fighter` | Fighter main loop: the tick (bundle, stage 5) with its parts - `combat/` (meters, death, potions, movement, kiting, passing, combat, cavalry, strike-loop, chests), `team/formation.js` (team wait, to the healer, covering members), `events/giga-crab.js`; travel and rage walls in `travel/` (stage 3b); the parts share one internal state `ftr` |
| [`classes/paladin/`](bot/classes/paladin/) | 27 `bot_class_paladin` | Paladin (bundle, stage 2): `paladin.js` (class, self-heal, Smash), `mana-shield.js`, `oath.js`, `cleansing.js` |
| [`classes/mage/`](bot/classes/mage/) | 28 `bot_class_mage` | Mage (bundle, pilot step 4): `mage.js` - the class, `energize.js`, `reflect.js`, `blaster.js`, `blink.js`, `team-port.js` - one skill each, with own defaults and passed-in dependencies |
| [`classes/priest/`](bot/classes/priest/) | 29 `bot_class_priest` | Priest (bundle, stage 2): `priest.js` - the class, `heal.js` (heal, Party Heal), `absorb.js`, `luck-catch.js`, `revive.js`, `curse.js`, `dark-blessing.js` |
| [`roles/merchant/`](bot/roles/merchant/) | 30 `bot_merchant` | Merchant main loop - `merchant.js` is the facade (bundle, stage 6b: the loop, work, survive, canSupply) of stand, fishing, selling (NPC sales, potion restock), elixirs, delivery, bank-trips, ponty-round, sell-to (trade trips), mluck; the parts share one internal state `mer` |
| [`roles/merchant/scout.js`](bot/roles/merchant/scout.js) | 40 `bot_scout` | The merchant's boss search and safe walking (deps: config, util, comms) |
| [`team/party.js`](bot/team/party.js) | 31 `bot_party` | Invites, leader broadcast, following, team goal (bundle, stage 4a: with `safety/spots.js` and `team/team-view.js`; reads boss, search and manual from the bus) |
| [`farming/hunts.js`](bot/farming/hunts.js) | 32 `bot_hunts` | Monster Hunts and Daisy trips (stage 3c: explicit deps config, util, comms, party, targeting, drops) |
| [`gear/`](bot/gear/) | 33 `bot_gear` | Fighter wishes and equipping - `gear.js` is the facade (bundle, stage 7a: tick, reserved items) of wishes, equip, luck-swap, weapons, value; shared state `gr` |
| [`roles/workshop/`](bot/roles/workshop/) | 34 `bot_workshop` | Merchant: upgrades, gear goals, weapons, materials, pots, Ponty - `workshop.js` is the facade (bundle, stage 6a: one per character, the main step) of common, wishes, bank, budget, crafting, compound, dismantle, material-goals, exchange, grace, gear-goals, goals-core, better-weapons, scrolls, ponty, ladders; the parts share one internal state `wks` |
| [`core/events.js`](bot/core/events.js) | 35 `bot_events` | Events and world bosses - the facade (bundle, stage 4c) of `encounters/` (boss-check, boss-tracker, boss-search, encounters = the per-tick flow), `events/witch-cipher.js` and `team/team-port.js` (magiport consent); the parts share one internal state `evs` |
| [`classes/ranger/`](bot/classes/ranger/) | 36 `bot_class_ranger` | Ranger (bundle, stage 2): `ranger.js`, `three-shot.js`, `sturdy-shots.js` (Hunter's Mark, Supershot, Poison Arrow) |
| [`farming/drops.js`](bot/farming/drops.js) | 37 `bot_drops` | Drop farming and spot gold (deps: config, util, comms, bus, party, targeting) |
| [`classes/warrior/`](bot/classes/warrior/) | 38 `bot_class_warrior` | Warrior (bundle, stage 2): `warrior.js` (class, hooks, Hard Shell, War Cry, Cleave, Stomp), `common.js`, `protect.js` (Taunt, protective Agitate), `mobility.js` (Charge, Dash), `agitate-mode.js`, `agitate-point.js`, `agitate-stream.js`, `agitate.js` (pack tick), `splash.js`, `escape.js`, `sword-swap.js` - the Agitate parts share one internal state |
| [`classes/rogue/`](bot/classes/rogue/) | 39 `bot_class_rogue` | Rogue (bundle, stage 2): `rogue.js`, `swiftness.js`, `stealth.js` (Assassin's Smoke, hiding), `fanofknives.js` (Knife Belt), `strikes.js` (Quick Stab/Punch, Mental Burst, Poisonous Touch) |
| [`cave/cave.js`](bot/cave/cave.js) | 41 `bot_cave` | Cave of Many Dreams, manual mode and `/manual` ([§17](#17-events-and-world-bosses)); deps: config, util, comms, bus, party |
| [`lib/bus.js`](bot/lib/bus.js) | 42 `bot_bus` | The bus (stage 4a): state a lower module reads without calling a higher one (boss, search, manual, teamWaitAt, memberLuck) |
| [`team/team-stats.js`](bot/team/team-stats.js) | 43 `bot_team_stats` | Every fighter's combat stats for the team model (stage 4a, out of events); a teammate in our client counts live from its team view entry (step 2) |
| [`team/team-view.js`](bot/team/team-view.js) | 44 `bot_team_view` | The team view (docs/architecture/team-view.md): every bot publishes its entry (live game object, what it is doing) in the client's team registry; `/team` shows them |

[`slots.json`](bot/slots.json) holds the same file-to-slot mapping for the deploy script. A slot whose entry file loads other files with a relative `require("./x.js")` is uploaded as one bundle of them ([`scripts/bundle.mjs`](scripts/bundle.mjs), module plan pilot); tests: `node scripts/test-bundle.mjs`, `node scripts/test-mage.cjs`, `node scripts/test-classes.cjs <class>`, `node scripts/test-warrior.cjs`.

**Messages between characters** (`comms.js`): `send_cm` with the envelope `{ p: "bot1", t: type, d: payload }`. A message is accepted only from a character of our own team (`config.characters`) and only for a known type. Other players' messages are ignored. A recipient that runs in our client on our server (fresh team view entry with `actions.deliver`) gets the message handed over directly as a copy (a microtask after the send), every other one through the server; decided per message and recipient, the journal notes when a recipient switches ways and `/team` shows the counts.

**One rule per thing** (repo review 2026-12-03, v1.240.102-105): rules several modules need live in one place each, and modules reach each other's data only through its owner.

| Rule / data | Owner | Used by |
|---|---|---|
| Is it a boss, a rare spawn | `monsters/monsters.js` `isBoss`, `isRareSpawn` (`util.isBossKind`) | passing, kiting, escape, taunt, mage, drop routes, web app |
| The solo fight (n at once, burst and HP loss) | `safety/team-safety.js` `packVerdict` (+ `harmless`) | solo route check, live solo check, Agitate, Blaster |
| Hits until it dies, kills per hour | `lib/combat-math.js` `hitsToKill`, `killsPerHour` | sturdy-target skills, sword swap, spot sharing, web model |
| Spawn spots, edge margin, box distance | `safety/spots.js` `spawnSpots`, `edgeMargin`, `boxDist` | spots taken, Cavalry plan, spot check, rage walls |
| The leash | `team/party.js` `onLeash` | warrior Agitate parts, rage zones |
| Drop arithmetic | `farming/drop-math.js` | drop routes, hunts, web Items page |
| Buy-order rules and demand | `roles/sell-to-rules.js` | sell-to trips, copy values, compound hold-back |
| May a copy leave us | `roles/merchant/selling.js` `mayLeave` / `nameBlocked` | NPC sales, stand sell orders, buy-order trips |
| Merchant away, /ponty request | `roles/merchant/away.js` | hop watcher, caracAL watchdog, scout check, Ponty round |
| Heartbeats | `lib/storage.js` `beatOf` | every reader |
| Combat logs on the page, luck-gear time | `lib/combat-log.js` | meters, death, drops, spot sharing, farm choice, live state |
| The Cavalry's shared state | `lib/cavalry-state.js` | Cavalry call, Cavalry plan, spot checks |
| What a farm target is | its `kind` field (`source` is the label) | combat, travel, spot checks, drops, Cavalry |
| Live-settings whitelist | `caracal/live-settings.js` `rule` | the bots and the web server |

The caracAL-only modules (watchdog and commands, live state, team model, live settings) are in [`bot/caracal/`](bot/caracal/), not `lib/`. Kept apart on purpose: the Steam supervision in `main.js` (hop watcher, leader rescue - its shared rules come from the owners above), `teamElixirs` / `teamStatElixirs` (buying vs. the seashell exchange) and the NPC seller lookups (`sellerOf`: what the workshop buys in town; `npcSold`: what any NPC sells).

## 7. Team, phases and roles

- **Team** (v1.238.4, one account per player, [team-config.md](docs/architecture/team-config.md)). config.js has `account` (`characters`: every fighter of the account, `merchant`, optional `farm` overrides), `leader` and `team` (the members). `util.deriveTeam` fills in `config.team` (`fighters` = every account character: trusted for messages, served by the merchant, its gear protected; `members`; `solo` = the rest), `config.characters`, `config.phases` (party: leader + team; the leader starts team + merchant) and **our mode**:
  - `leader`: starts the merchant and the team, invites them and leads;
  - `member`: a team member the leader started (a hidden frame in the leader's page) - follows, assists, heals;
  - `solo`: every other fighter, also a team member the player started in its own window (it never joins later). No party: no following, spacing, team wait or runners; resting and heal-up before a costly fight are on. It starts the merchant if that is not running;
  - `merchant`.
  The heartbeat carries the mode (`bot_beat:<name>`.role): the merchant's team XP value counts the leader and the members only (v1.238.3). Since v1.238.5 the merchant keeps the fighters' XP values across its restarts (`workshop_values:<merchant>`; every Ponty hop is one) and keeps a fighter's last XP rate while the fighter, just restarted, reports none yet - both up to 30 min old. Before, each restart sent the team to the XP spot for 15-25 min.
- **Leader rescue** (`party.leaderRescue`): a member the leader started restarts the leader's code when its heartbeat is silent for `silentMs` (3 min) while the leader's page is there and its code was not stopped on purpose - the game's `/runcode` (`api_call("load_code", { name: 20, run: 1 })`), one member per `gapMs` (5 min), journal tag `party`.
- **Roles.**
  - The **leader** picks the farm spot and searches bosses.
  - **Members** follow, assist and heal.
  - The **merchant** supplies everyone.
- **Limits.** At most three fighters may be online. The archive characters of the main account are never listed in a team: the bot would hand their items to the merchant.

## 8. Fighter: the main loop

The fighter loop runs every `tickMs` (250 ms). Each pass writes the heartbeat `bot_beat:<name>`. Order of one tick:

1. **Death:** while dead nothing else runs ([§22](#22-death-handling)).
2. **Damage meter** (leader or solo): see [§16](#16-party-play).
3. **Survival:** the class's `survive()` (for example the priest's self-heal), otherwise the potion logic ([§9](#9-potions-resting-and-survival)).
4. Class `always()` (for example the warrior's Charge and sword swap).
5. **Chests** ([§16](#16-party-play)).
6. **Party:** invites, leader broadcast.
7. **Gear pass** ([§20](#20-fighter-gear-wishes-and-equipping)).
8. **Cavalry** ([§15](#15-cavalry-tracktrix)). While walking to a pack for a reset, the tick ends here.
9. **Busy steps**, in this order: leader waits for the team → handover to the merchant → event or boss search → Monster Hunt trip → members keep up with the leader → members follow a travelling leader.
   - While busy, the fighter only **defends in place**: it attacks monsters that already attack us or a member and are already in range, and never takes a step.
10. **Kiting** away from the current attacker ([§14](#14-kiting-and-spacing)).
11. **To the healer** (a member below `party.toHealerBelow` 50 % walks into the priest's range) and **cover** (a priest leader moves towards a member under attack).
12. The class's `support()` (heals, Taunt, Agitate …).
13. **Combat:** pick the farm spot and the target, walk or attack ([§10](#10-choosing-where-to-farm)–[§13](#13-picking-the-next-monster)).

**Strike loop.** A separate loop fires the attack, heal or multi-target skill the moment the attack cooldown ends, with ping compensation (`min(150, ping × 0.9)` ms). Targets already doomed by attacks in flight are not hit again.

**Travel.** Routes use `smart_move`.
- `travel.via` sends a route to `spookytown` through `halloween` first, avoiding the Vampire Rats.
- `travel.leaveVia` (v1.215.0) does the same on the way out: every path walk leaving `spookytown` for another map (travel, following the leader, pickups, bank and potion walks) goes to `halloween` first. Before, the way back went spookytown -> level2 -> level1 past the level-20 Vampire Rats. A direct neighbour (`level2`) and goals whose map can't be told are walked to as asked. The leg to `halloween` itself could still run through level2 and level1 (the halloween door is far from Jr.'s corner), so since v1.219.5 the Vampire Rats are walls for every path walk: `travel.wallMonsters: ["prat"]` turns the spawn boxes of packs without a rage box into rage zones.
- A failed route marks its point bad for 60 s; the bot then walks by monster name.
- The Town teleport (`movement.useTown`) is used only farther than 600 px from the map's center, never while monsters attack us, and never while following a leader.
- **Pass-through:** the leader or a solo fighter on its way to the farm spot leaves slower attackers of other kinds behind (HP ≥ 50 %, not within 400 px of the spot, never bosses). Any fighter stuck for 60 s fighting a non-farm kind walks out towards the farm target (`combat.passThrough`). Members pass through as well once the leader is gone (another map, or beyond `party.farmRadius`), and while passing through there are no kite steps (v1.217.7: the kite step cut the walk every time the monster came near - a step, a wait, a step). **No-chase kinds** (v1.219.6, player decision): on the way only the farm kind is fought back. Other kinds without `rage` are passed by every fighter - members too, leader present or not, at any HP and speed - as long as they are the only ones on us or ours and we are not within 400 px of the spot. Server rule (`node/server.js`): without rage a monster hits a passer-by in front of it but never takes up the chase; only our own hit, a taunt or Agitate makes it follow, and with rage 0 it gives up 20 s after our last hit. Hitting a Fire Spirit back is what keeps it on us.

## 9. Potions, resting and survival

HP and MP potions share one cooldown. Potion size is `"auto"`: `hpot1`/`mpot1` once max HP reaches 1500 / max MP 1000 (`potions.bigFrom`), small ones before.

**Decision order** (first match wins):

0. **Danger brake:** an HP potion when the predicted next hits of every attacker on us reach our HP. This even fires next to a healer.
1. **Town teleport channel:** no potion above 30 % HP (a potion would cancel the teleport).
2. HP below `hpCriticalBelow` (30 %): HP potion.
3. **`hpWhenFits: true`** (solo, without a healer): an HP potion whenever a whole one fits, unless MP is nearly empty (below 3 attacks' worth).
4. MP potion when MP is nearly empty, or when MP is below `potionMpBelow` (50 %) or a whole MP potion fits, and HP is above `mpFirstAboveHp` (65 %). With `hpWhenFits` on, MP takes the gaps between HP potions.
5. HP below `potionHpBelow` (80 % solo, 60 % with a healer): HP potion.
6. MP below `potionMpBelow`: MP potion.
7. `potionWhenMissing`: HP potion once a whole one fits.
8. `mpTopUp`: MP potion once half an MP potion is missing.

**With a healer** (a living priest within 600 px, or we are the priest), `combat.withHealer` overrides only `potionHpBelow` (60 %) and `potionWhenMissing` (off): HP potions only below 60 % (step 5) or 30 % (step 2), and no HP top-ups (steps 3 and 7 are off). The MP rules stay: step 4 still gives MP first (with `hpWhenFits` on, at any HP above 30 %), and `mpTopUp` still tops MP up. Exception: losing ≥ 6 % of max HP per second over ~3 s brings back the solo rules.

**Resting** (solo only, `combat.recover`):
- Starts after a fight below 50 % HP or MP. While resting, the fighter pulls nothing new and drinks up to 80 % HP and MP, for at most 90 s.
- A monster that attacks us is still fought.

**Heal-up before a costly fight** (solo): before pulling a level-2+ monster, the fighter drinks until HP covers the expected loss of the fight plus 30 % of max HP (`targeting.live.soloHpUse` 0.7). It does this for at most 90 s.

## 10. Choosing where to farm

`targeting.currentFarm()` decides the farm target. The first source that applies wins:

1. **A live event or world boss** ([§17](#17-events-and-world-bosses)).
2. **The leader's target** (for party members).
3. **A Monster Hunt** ([§18](#18-monster-hunts)), if `hunts.enabled`.
4. **A drop route** ([§19](#19-drop-farming)), only when no farm target is forced in config.
5. **A Cavalry plan** (reset or nuke a spot, [§15](#15-cavalry-tracktrix)).
6. The current target is kept until the next refresh (`targeting.refreshMs`, 5 min).
7. **A forced target:** `team.farm[name]`, else `targeting.farm`. With a list, the first entry that is not crowded, recently died at, or taken wins. A single forced monster is used even when blocked.
8. **The progression guide** (`get_progression`):
   - **Team model** (party leader): every walkable guide route that the [team model](#11-safety-checks) accepts, sorted by XP per second. The first one that is not crowded wins.
   - **Otherwise:** the guide's safe routes, the top 3 by XP per second, minus those a member objects to. Then the first one not crowded, otherwise a spare safe route.
9. **Fallback:** `targeting.fallback` (`goo`).

A change is logged as `[target] farm target: X (source)`.

**Rare monsters** (`targeting.rare`: Golden Bat, Cute Bee, Fairy, Wabbit, Pink Goo, Snowman; v1.240.78 also Golden Bot, Mimic, Many Eye, Pale Dino) are attacked first when they are free and within 400 px. Invulnerable ones are skipped. The tough newer ones (`rare.checked`: 0.5-2.5M HP, hits up to 2,600) only when the team model takes one of them (`teamVerdict`, pull 1) - else one log line "not for us (why)". Test: `node scripts/test-rare-targets.cjs`.

## 11. Safety checks

The bot never pulls what it can't survive. Several checks work together.

**Per-member guide verdicts.**
- Every member sends its own guide's safe list to the leader every 60 s.
- A spot counts as safe when every member calls it safe. With `avoidTrial`, a "trial" route counts only once it is proven: 15 min of farming without a death, or a harmless monster (every fighter survives 20 hits).
- An objection on the current spot must last `objectionGraceMs` (5 min) before the team leaves. A death counts at once. A death closes the monster that killed it (by damage, reported by the dead fighter) for an hour - since v1.219.2 the leader's own fallback check (a dead member near a farm monster) waits 15 s for that report and never adds the farm monster on top (a Fire Spirit death next to the Giant Scorpions used to close the gscorpion spot too).

**Team model** (`targeting.teamSafety`, the party leader). A spot is safe when the party can take it together. The "tank" is the sturdiest warrior or paladin; without one, it is whoever pulls (the leader), since v1.202.0:
- **Pull size:**
  - aggressive monsters (attack on sight): 3;
  - monsters pulled one at a time (isolation): 2;
  - others: 2;
  - passive ones (`pullPassive`): 1;
  - dense spawns (`denseArea`): the whole pack.
- **Checks:**
  - The tank survives 6 volleys of the pull (net of healing).
  - Incoming damage per second stays below the priests' healing × 1.5.
  - The HP lost over the whole fight stays below half the tank's max HP.
  - Everyone else survives 3 hits.
- **Kiteable monsters** count with only `combat.kite.farmRisk` (25 %) of their damage (`util.kiteRisk`). A monster is kiteable when it is slower than 0.9 × our speed and its range + 50 is below ours.
- `/safety [map]` logs every verdict.

**Live check for grown monsters** (`targeting.live`, level 2+). Monsters gain levels on spots that are not farmed, so their real stats are checked before a pull:
- **leader:** the team model with the live stats;
- **member:** survive 6 real hits;
- **solo:** the HP lost over the whole fight (damage minus potions and own healing) stays below 70 % of max HP.

**Isolation** (`targeting.isolation`). Monsters that join fights (aggro and rage ≥ 0.3) are pulled only when no other free one stands within 120 px of the target or of our way there. Otherwise the leader waits at a watch point outside the spawn box (`waiting for a lone X`).

**Spot check from the edge** (`targeting.spotCheck`, v1.201.0). Whoever picks the spot (solo, leader) stops at its edge before walking in:
- The edge is the spawn box (the rage box if the spot has one) plus the monster's range + 50 px, kept between `margin` and `maxMargin`. Both are 150 px now, so the edge is always 150 px out: monsters only join on contact or in their rage box, and from 450 px the 4-booboo spawn was out of sight.
- It watches for 3 s (`checking the X spot`) and judges what is in sight:
  - **rage zones** (since v1.235.4 only map rage zones - `aggroPack: false`; before: aggro and rage ≥ 0.3 too. Server: aggro is an attack on touch within 32 px, rage how long a monster pursues; the stoneworms (aggro 1, rage 1, no zone) come one by one and were wrongly judged as a pack of 4): all free ones come at once, so the pack check runs with the strongest of them (team model as leader, own hits and sustain solo). There is no "harmless" shortcut, because 20 single hits say nothing about 3 booboos at 1.2 hits/s each;
  - **passive kinds:** at least one of them passes the live check, and the largest group of free ones standing close (chained within `groupGap` 60 px, edge to edge) passes the pack check as one pull (v1.213.0). One at a time each X-scorpion passed ("6 of 6 fine", levels 10-11); the warrior's splash pulled 6 and he died. **Off since v1.233.1** (`spotCheck.groupRule: false`, player decision 2026-11-24): it judged 8 CGoos (rage 0, aggro 0.1, speed 9) as one pull from the edge; the splash users check their pull live (mage Blaster, warrior splash, Agitate via the team model).
- **Fails:** that spot is blocked as too strong and the next spawn of the kind is tried ([§12](#12-crowded-taken-and-too-strong-spots)). Log: `X spot <map> <x>,<y> too strong (...) - trying another X spot`.
- **Passes:** `spot check X: OK - ...`. No new check until we leave the map or the target changes.
- While the check is open, no free monster of the kind is picked and the warrior doesn't Agitate. Monsters on us are still fought.

**Mobbing** (`targeting.mobbing`, v1.202.0). A server rule (`server.js`, `commence_attack`), confirmed with a test on 9 goos:
- **Trigger:** more than 3 monsters target one player. Distance doesn't matter: a monster counts once it has taken the player as its target, for example right after Agitate.
- **Combo:** every hit that lands on that player raises a combo counter. The server sends it as `mobbing` in the hit event. It resets after 5 s without such a hit.
- **Multiplier per hit:** 1.62–2 for combo 2–10, then combo ÷ 4. The cap is max(300 ÷ the monster's attack, 1.2). In a mob every hit counts like about 300 raw attack, so **weak monsters get the biggest multiplier**:
  - iceroamers (120 attack): 2.5×;
  - bats (80): 3.75×;
  - goos (6): went from 8 to 76 per hit in 18 s in the test.
- **In the checks:** all pack checks count it, with the combo built up over the fight by the hits that land. This covers the solo pack check and Agitate, the solo live check for dense packs, the team model (on the tank, or on the puller without a tank), and the spot check. "Harmless" holds only for up to 3 at once.
- **Guard:** no new free monster while 3 are on one of our fighters (`maxOnOne`). The exception is a monster where mobbing adds at most 1.25× (attack 240+). Log: `not pulling X: 3 already on Y`.
- **Live (warrior, solo):** the warrior reads the real combo from every hit and carries it 4 s ahead (`projectSec`). Below 70 % HP, with more than 3 on it and a time-to-death under 8 s, it escapes (`escapeMobHp`, `escapeTtdSec`). It doesn't Agitate while the mob would kill it within 20 s (`mobStopTtdSec`). The escape ends only once the combo has run out.

**Rage zones** (`targeting.rage`, v1.203.0). Some spawns have a `rage` box in the map data (today in Spookytown: the mummies and both booboo spawns). Every 4.2 s, every monster of such a spawn takes a player standing in the box as its target. That happens wherever the monster is and whether you attacked it or not (`server.js`, `rage_logic`).
- **Counted as a whole:** the live members in and around the box, at least the spawn's `count`. They are judged with the strongest of them by the pack check (mobbing, fear) or the team model. A member uses the team model when the leader is within 300 px or stands at the zone (within 150 px of the box, v1.210.6); otherwise it judges the zone alone.
- **If that fails:** no monster of the kind is picked when it, our stand point or the straight way there lies in the box. Log: `not going into the X rage zone`.
- **Standing in such a box** (waiting, resting, handover): the fighter steps out first. Not while a path walk passes through, and not for a member whose leader farms that very spawn.
- **Cavalry reset:** the call goes out from just outside the box instead of its middle. The sentries only take level 3+, and the level-1/2 booboos would come at us.
- Why: three booboo deaths on 2026-11-22. Each time one booboo was picked and all 5 came (terrified, dead in 7 s).
- **The whole spawn in every choice** (v1.238.0, player decision 2026-11-25). Server facts (`server.js`): aggro above 0.99 behaves like 1 (attacks on touch, ~32-64 px, when facing us); rage above ~1.01 never gives up and beats aggro-reducing gear (`rage - aggro_diff`) - the 1.5 of mummies and booboos means "always", not a group pull. Only a spawn's rage box pulls the whole spawn. So far only the movement knew that: a mummy hunt passed the farm check as "3 at once", the members stopped before the 9-mummy box and the leader waited for them elsewhere. Now:
  - **Which spawns:** the monster rules (`bot/monsters/`: `default.js` for every monster, a `<type>.js` only for special cases) set `wholeSpawn`: `"auto"` (default) = the spawn has a rage box (the 9 mummies and both booboo spawns in Spooky Town, the d2 wizard, the spider instance - not the 3 mummies each in `level3` / `level4`); `true` / `false` override it per monster.
  - **The level:** the strongest monster seen at such a zone is remembered for 30 min in the shared storage (`bot_rage_seen`, every character's sightings); a partial view (fewer than half the spawn) never lowers a fresh higher level, a good view replaces it (after a Cavalry reset). Nothing seen yet: level 1. The zone verdict, the spot check at the edge and the choices below use it (`seen earlier` in the reason).
  - **Spawn choice:** a spawn whose whole spawn the team can't take is no free spot - a mummy hunt goes to `level3` / `level4`.
  - **Farm and hunt choice:** when every spawn of a monster is such a zone and the team takes none, it is not safe (`not safe for the team (booboo rage zone: 5 at once ...)`) - the hunt is skipped instead of taken and stuck.
  - Log lines about rage zones and walls carry the tag `rage` (journal).
  - **v1.238.1** (live test 2026-11-25, mummies as the config target: level3 / level4 were level 21 and too strong, then the fallback walked to the 9-mummy rage box and the deadlock came back): a spot whose whole spawn fails counts as taken (`allSpotsTaken` - the hunt / farm choice skips the monster: "every mummy spot taken or too strong"); the "every spot taken" fallback of `spotFor` takes the best spot whose whole spawn does not fail (its edge check holds us outside) and the rage box only when nothing else is left (a forced target). `densePack` leaves rage spawns to this rule - every mummy spawn had counted as a pack of 9 and every booboo spawn as 5.

**Wall fallback** (`travel.rageWallSteps`, v1.210.1). The rage walls can shut a fighter in: priest and warrior stood in the strip between the mummy zone and the big booboo zone, and every walk ended in "Path not found!". A failed path search (any `smart_move`: travel, following the leader, revives) now narrows the margin step by step (100, 50, 0 = the box itself, then walls off) and plans the walk again. A finished walk, a walk that fails even without walls (the goal itself is unreachable), or 2 minutes bring the full margin back. Since v1.238.0 only a walk a wall actually refused a step of is planned again: a plain failed path search (the cave has no rage box - after a magiport to Dracul's second spawn every character logged "no path with the rage walls" and planned its walk three more times) fails at once. Since v1.210.2 every rage zone on the way is a wall, not only the ones the team can't take (with the warrior next to him the booboo zone counted as takeable, and the priest walked right through it). Open stay the zone that holds the walk's own goal, and (v1.210.5) the zones of our own farm target the team can take: the priest could hardly step into the accepted 4-booboo zone.

The margin is `rageMargin` 100 px: aggro checks the neighbouring 32-px grid cells, up to about 64 px from a monster at the edge. (Before the walls, a route guard detoured after the path was planned; it went round in circles and was removed in v1.212.0.)

Normal aggro is different: a monster with aggro only attacks a player who passes within about 32 px in front of it. Isolation covers that. Monsters also give up a chase after 20 s without being attacked (by chance, depending on `rage`).

**Fear** (server rule, v1.202.1). More attackers of one damage type than our courage for it (`courage` physical, `mcourage` magical, `pcourage` pure) cause fear:
- attack drops to 60/40/20 %;
- speed drops by 20/40/70/80/90/100.

The solo pack checks count the attack loss when a pull goes over our courage. Since v1.203.1 the team model counts it for the tank too; fighters report their courage with their stats. The escape uses the real (slower) speed while scared. The warrior has pure courage 2, so 3 booboos already scare him. **Fear guard:** no new monster is pulled while the attackers of its damage type already reach our courage.

**Learned hit factor** (`targeting.hitFactor`, v1.201.0). Every hit a fighter takes is compared with the formula (attack × damage multiplier of our armor/resistance minus its piercing):
- Per monster kind, from 8 hits on, all checks multiply its hits by real ÷ predicted damage (at least 1, at most 5).
- All fighters' hits count together (`bot_hit_factor:<name>`). Above 400 hits the sums are halved, so old hits fade.
- `/safety` lists the factors at the end.
- Mobbed hits (with `mobbing`) are not learned, because the mobbing model covers them.
- Why: iceroamers hit for 337–365 where the formula says about 150, after Agitate pulled four of them. That turned out to be mobbing, so the factor is now only a safety net.

**Damage return.** Melee classes (warrior, paladin, rogue) never hit monsters with `dreturn` ≥ 20 (`targeting.melee`).

**Deaths:** see [§22](#22-death-handling).

## 12. Crowded, taken and too-strong spots

**Taken by another player.**
- Another player's fighter within 300 px of our spot for 20 s: the leader judges the spot with the rules below, in this order. A taken spot is left alone for 60 min (`occupiedForMs`).
- **Only the leader judges** (v1.240.92, player report 2026-12-03: next to Templar every fighter kept its own marks; once all three had one, hardly a Plantoid was left to attack and the team went away). Its marks go to the members with its report (`taken`).
- **Room for both, we stay** (v1.240.92): on average over the last 60 s at least 2 free monsters (`roomFree`) and at most 1.5 on us (`roomOurs`) - we fight one at a time, the other player takes nothing from us. Where the warrior pulls groups (Agitate) there are more on us: the kills below decide.
- **Spots within 300 px of each other are one place** (v1.240.92; the two Plantoid spots lie 122 px apart): next to a taken spot none is "free", its monsters are blocked by the mark as well.
- **A free spot of the same monster left** (v1.240.73): we go there (after 30 s on the spot, `roomMinMs`), no sharing test (2026-12-01: a rogue farmed the 8-bat spot in the cave, a bat or two stayed in reach, we stayed - worse for both while four bat spots were free).
- **Shared, not taken** (the last spot of the monster): we stay while our team's kills there reach 50 % (`stayIfKills`) of what the team makes alone - team attack x frequency over the HP + 1.5 s per kill, capped by the spot's respawns (count x 3600 / respawn s). Judged over the last 3 min on the spot once 2 min are known (`shareWindowMs`, `shareMinMs`), and not before the time the team alone needs for 10 kills (`judgeKills`, v1.240.92: ~5 min at the Plantoids; 50 min at most). A kill is ours when the monster's last target was one of us. Replaces "we had a target 75 % of the time" (`stayIfBusy`). Test: `node scripts/test-spot-share.cjs`.
- **No farm choice in luck gear** (v1.240.82, player report 2026-12-02): while our luck swap gear is on (and 5 s after; `parent.__botLuckUntil`, gear/luck-swap.js) the farm choice keeps its target - the guide rated every spot with the priest's luck-gear stats (ATK 256 instead of 895), and the target flipped Scorpions / Squigtoads / Bats every few minutes. A change of the farm target says why: "- was X; guide XP/s A a, X b" (crowded, recent death or every spot taken noted); a drop target (v1.240.83) "- was X; value M v%/h vs XP spot x%/h (needs x1.2)". The target also carries a standing reason `why` (v1.240.86) for the web app's Overview banner: a drop its value line, a guide pick "guide XP/s N", a config list the entries it skipped and why. Test: `node scripts/test-luck-freeze.cjs`.
- **Never judged** (v1.240.79, player report 2026-12-02 - the Reindeer event, 8 players on it, was marked taken 12 s before it died with our loot): cooperative monsters (everyone taking part gets credit), event and boss goals, and monsters whose respawns give less than one kill in the 3-min window.
- A taken spot we stand on with no foreign fighter for 30 s is free again.

**Crowded.**
- No free target for 90 s, or idle 70 % of a 3-min window, makes the spot crowded.
- The guide's next choice is then used for 60 min. The block doubles on each repeat within a day, up to 6 h.

**Too strong** (v1.206.1).
- **One spot:** a spot that fails the [spot check](#11-safety-checks) is blocked on its own until the Cavalry is ready: at least 10 min, in memory only (without the Cavalry: `crowdedForMs`). The next spawn of the kind is tried.
- **The whole kind:** when every spot of a kind fails, or the grown monsters in sight all fail the safety check, the kind is blocked until the Cavalry is ready to reset it ([§15](#15-cavalry-tracktrix)) (`bot_strong_spots`, log `X too strong here (...)`), and a hunt on it is skipped ("every X spot taken or too strong"). Without the Cavalry the kind is skipped like a crowded spot instead.

## 13. Picking the next monster

**Lowest HP first** (v1.240.106, player decision 2026-12-03, `targeting.lowestHp`): after Absorb Sins the nearly dead monster on the priest lived on while everyone hit a fresh one. Every fighter now takes the one with the fewest HP - one in its range first, the nearest among equals; one the damage in the air already kills is left. Splash weapons (the warrior's Lolipops, the mage's Blaster) keep aiming at the most neighbours, the fewest HP decide among equals.

1. A **rare monster** in reach.
2. The **current target**, while it is still valid. It is dropped if it is now fought by another player (cooperative bosses excepted), doomed, or no longer isolated - or one attacking us has at least 10 % fewer HP (`lowestHp.switchShare`) and is in our range (or the current one is out of it too).
3. The monster **attacking us or a party member** with the fewest HP (one in our range first).
4. In a **join event**: the nearest wave monster.
5. **Members:**
   - the event boss;
   - their own monster (fewest HP) if the leader's target is **easy**: it hits for at most 2 % of our HP, or dies in 3 of our hits and hits for at most 5 % (`party.spread`);
   - otherwise only the leader's target, and only once it is engaged. Members never open fights.
6. **Leader or solo:** the free, safe, isolated monster of the farm type with the fewest HP (the nearest among equals) that is not on a taken spot.

**Holding a boss.** In a party, an unengaged boss on `events.holdFor` (empty since 2026-11-22), or one too strong for this fighter alone (solo boss check, kiting included), gets no first hit until every living fighter is within 350 px. A boss already fighting someone is attacked at once.
- **Aggressive bosses** (aggro or rage ≥ 0.3, e.g. Jr.: aggro 1, rage 1), since v1.204.0: the fighter waits **outside the boss's spawn box**, by its range + its charge (or speed) + 50 px. Status: `waiting outside the X spawn`.
- That ring counts as "here" for the team as well. If the boss leaves our sight, the ring is kept for a minute, so nobody walks into the box looking for it.
- Why: on 2026-11-22 the ranger waited inside Jr.'s box, Jr. walked into him, and the fight began without the team.

Monsters fought by other players are never taken, except cooperative ones (Phoenix, Jr. …), where everyone who hits gets a reward.

## 14. Kiting and spacing

**Kiting** (`combat.kite`). A fighter that outranges an attacker by 30 px and is faster than it (its charge speed below 0.99 × ours) stands on a circle around it and only moves while inside.
- **Circle radius:** its speed + its range + 50, at most our range − 10.
- **Avoid:** points near free monsters (120 px), and points within the reach of monsters of other kinds than the farm target + 50 px (`kite.foreignMargin`, v1.218.0 - Fire Spirits, range 280, next to the Giant Scorpions). Escape points too.
- **Bosses:** kiting stays within 280 px of the boss's spawn area.
- **Solo spot safety** (v1.226.8, `targeting.soloOwnCheck`): alone, a route the guide calls unsafe is taken when our own solo check passes for the level-1 monster - we survive `live.ownHits` of its hits and the fight costs at most `live.soloHpUse` of our HP, a monster we can kite hitting with the residual risk only (the guide knows no kiting: it kept the mage off the Huge Crabs, speed 8). No bosses, no special abilities. The pack check (spot check, Agitate, splash) counts a kiteable monster the same way since v1.227.1 (two Huge Crabs together had blocked the spot). A Cavalry reset that finds nothing of level 3+ at the spot (any reset since v1.227.2, before only hunt resets) lifts the too-strong block after 20 s and lets the spot check judge again; no new reset for that monster for 10 min.
- **Normal monsters** (v1.225.2, `kite.farmAnchor`): kiting may leave the spawn area, but stays within 250 px of the monster's nearest spawn box (`farmAnchorMargin`) - room to kite, not far away. Without it the new mage kited Porcupines far from their spot.
- **Cornered:** the fighter looks for an escape point; if there is none, it stands and fights.

A single attacker that can't be kited switches kiting off. The warrior (range 38) never kites. Check a monster's `charge` in `G.monsters` before tuning: the Phoenix charges at 65, faster than a ranger.

**Spacing** (party, `party.spacing`). Ranged non-tanks keep out of the monsters' melee reach (their range + 50) while a tank is near. Other kinds than the farm target: out of their whole reach + 50, not capped at our own range (v1.218.0: the priest stood towards the Fire Spirits, the pulled scorpions came his way and the fight drifted into their reach).

**Too-strong spots:** see [§12](#12-crowded-taken-and-too-strong-spots).

## 15. Cavalry (Tracktrix)

The Tracktrix (`tracker`, kept in every fighter's bag) calls the Cavalry. It is strong while the account's highest level is below 80.

**Emergency** (`cavalry.emergencyHpBelow` 0.35). Below 35 % HP with a level-3+ monster on us, the Cavalry is called at once.

**Reset of a grown spot** (`cavalry.reset`, **off since v1.227.3**, player decision 2026-11-23): grown monsters that pass the spot check are worth more (the monster level multiplies the drop chance, XP and gold grow too), so the Cavalry is no longer spent on them. It is still called in an emergency, for a spot the spot check blocked as too strong (planned reset, below) and for a hunt held back by such spots. With the switch on again:
- **Who:** the spot picker, not during events.
- **What counts:** grown farm monsters, level ≥ 5.
- **How:**
  1. The fighter waits until at least `resetPackMin` (5) grown monsters are in reach (320 px), or all it can see.
  2. It walks to the middle of the densest group (`to the pack (Cavalry)`).
  3. It calls there, or when stuck, or when attacked.
- **Guard:** no call while another player fights a monster in reach. Every other kind in reach must pass the safety check.
- **Afterwards:** a successful reset clears the spot's crowded, strong and death blocks.

**Hunt reset** (v1.208.0). An open hunt held back only by too-strong spots, with the Cavalry ready, works like this:
- The Cavalry resets the spot of that kind that the team could take with **fresh level-1 monsters**: the whole spawn at once where it comes at once, checked by the team model or the solo pack check.
- The team calls from just outside a rage box, never from inside.
- After the reset the spot is free again, and the hunt is done there.
- With nothing of level 3+ at the spot after 20 s, the spot check decides as it is.
- Log: `Cavalry ready: reset at the X spot ... for the hunt`.

**Plans** (`cavalryPlan`). A too-strong or crowded first farm target is reset as soon as the Cavalry is ready. `cavalry.targets` (empty) would name spots to nuke for their loot.

The cooldown is shared by the account (`bot_cavalry_next`, at least 10 min).

## 16. Party play


**Farm radius** (`party.farmRadius` 400, v1.217.4): a member picks free monsters only within 400 px of the leader (same map); monsters already on it are fought wherever they are. Without one in reach it goes back to the leader. Why: in the bat cave the warrior, back from a restart, streamed from clump to clump ~1,000 px away from the priest and never returned (the follow leash on the same map was removed 2026-11-21).
**Leader.**
- Invites missing members every 10 s.
- Broadcasts its position, farm target, target, route end and event every 2 s.

**Members.**
- Accept invites only from the leader and leave any other party.
- **Follow:** with `party.goToDest`, members walk to the leader's route end themselves ("going ahead"). A route end inside the leader's farm spot is not sent (they would stand alone in the spawn) - then they follow the leader. At the last route end they wait while the leader stands for up to 30 s ("waiting … ahead"); since v1.234.1 only while it really stands - they had waited at Daisy while the leader walked on to the CGoos. **Team goal** (v1.236.0, player decision 2026-11-24, replaces the "at the spot" hold and the mage's "going ahead" of v1.235): the leader sends the END goal of the team's route as its own field (`goal`: id, kind, name, map, x, y, reached) - never a door, map edge or waypoint. Kinds: `spot` (a farm spot, set by the leader's walk to it, `fighter.travel`), `boss` (the leader's boss event, where the boss was seen), `daisy` (`hunts.visitDaisy`) and `search` (a boss search: everyone walks its own areas - no goal to go ahead to or port to). A new goal gets a new id, also the same spot again after a boss in between. Every member walks there on its own path - a farm spot to its edge point, never into the spawn (the spot check is the leader's), Daisy to her - and waits there ("at goal, waiting: …"; no free pulls meanwhile, attackers are fought) until the leader is there too (`reached`); then the usual rules go on. There means: a spot - inside its area or within `party.goalEdge` (250) px of its edge point; Daisy or another point - within `goalRadius` (200) px. Bosses: the boss logic walks everyone (events/targeting). It works for any leader and any team - without a Magiport caster everyone just walks.
- **Assist:** they attack the leader's target, or their own easy targets.
- **Detached:** a melee member farms on its own while the leader farms a damage-return monster.

**Team wait** (`party.waitForTeam`). The leader stops while a fighter is more than 500 px away or out of sight, for at most 45 s per separation.
It does not wait:
- while something attacks the team;
- on a boss or a route;
- for the boss runner;
- for dead members;
- for members strong enough to pick their own targets there;
- for members already on the farm spot's map while the leader is not (v1.240.36, player report 2026-11-29: mage and warrior waited at the Spooky Town entrance in front of the Boo Boo rage zone, the priest waited for the mage before every map change).

**Chest opener** (`party.chestOpener`). The chest's gold uses the opener's gold bonus, so the fighter with the highest `goldm` opens. The others open only when it is dead, out of sight, more than 400 px away, or after 10 s.

**Damage meter** (`meter`). The leader (or a solo fighter) logs `[dps]`: the real damage per second per member over the last 5 min (`windowMs`), from the game's hit events, every 5 min (`everyMs`). `/dps` prints it now.

## 17. Events and world bosses

`server.status` tells which events are live; `events.observe` logs every change (`[event] live now: …`). `events.policy` decides per event (`"always"` / `"never"`). A boss on `"never"` is neither searched nor engaged when seen (VizMage's solo run since v1.225.3: both Draculs, Jr., Green Jr., Skeletor; the Phoenix is on again since v1.226.0 - searched by the merchant, not hunted nonstop since v1.226.7). An event counts only when every fighter has reached `events.minLevel` and the boss check (below) says the team can win.

**Event kinds.**
- **Join events** (Goo Brawl, Graveyard): every fighter joins and takes its own nearest wave monster.
- **World bosses with a position** (Snowman): the team travels there and fights.
- **Roaming bosses:**
  - `events.search` (Phoenix): the team searches all spawn areas every `searchEveryMs` (20 min).
  - `events.engage` (Dracul, Ms. Dracul, Jr., Green Jr.): fought whenever met, and searched by a runner. Ms. Dracul (`fvampire`, v1.216.1): 240k HP, 875 magical, one spawn in halloween, drops Dracul's Attire (1 %); alone the runner holds for the team. Skeletor (`skeletor`, v1.218.1, trial): 80k HP, no armor, 1,800 physical at 1.2/s, 120k XP, one spawn in the arena (cgoo area), back after 16 min.

**Boss check** (`events.boss`). From the team's real stats:
- every fighter survives 6 hits (`boss.minHits`); with a tank (warrior/paladin) in the team the others need only 4 (`minHitsNonTank`, v1.216.2 - Ms. Dracul hits the ranger for ~800, 4.4 hits, while the warrior tanks her; kiting in tight spots like Dracul's cave doesn't work); per boss `minHitsNonTankBy` (v1.218.2: `{ skeletor: 2 }` - the ranger survives 2.1 of his hits, the priest 2.8);
- the damage on the tank stays below the priest's healing × 1.5 (solo: 150 HP/s sustain);
- a fighter that can kite the boss counts as taking no damage;
- `maxFightMinutes: null` sets no kill-time limit.

A visible boss is checked with its live stats (bosses grow).

**Search** (Phoenix).
- The leader walks every spawn area and looks around 4 s at each. Any watched boss in sight ends the search.
- After a kill, a slow boss (respawn > 200 s) is searched again at kill + respawn × 0.72. The Phoenix respawns after ~32 s at a random spot.
- A kill is seen through the game's `death` message (own listener `__botBossDeathFn`): the boss fight ends at once. Without it a boss ends 30 s after it was last seen ("gone without a kill seen"). A boss that is done is booked (journal line, next search by its respawn) before another reported boss takes its place (v1.236.1: Ms. Dracul died while the merchant's Skeletor report waited - the Skeletor replaced her at once and her kill was never booked). v1.227.5-v1.232.0 lost that listener to the kill log's of the same name - every boss ended by the 30 s timeout, and the respawn rule above never ran (fixed in v1.232.1).
- **Parallel search** (party, `splitSearch`): the leader splits the areas between the fighters. A finder reports, the team meets at the finder, and the leader waits at most 4 min for the others' areas.

**Runner** (`events.runner`, party only).
- **Who:** the fastest ranged fighter (never the leader or a healer). It searches Dracul (every 20 min), Ms. Dracul (every 25 min), Skeletor (every 20 min), Jr. and Green Jr. (every 60 min) alone while the others farm on.
- **On a find:** the runner reports it and the team comes. Like the Phoenix, the runner opens the fight alone when its solo boss check (kiting included) passes; otherwise it holds outside the boss's spawn box until the team is there (`holdFor` is empty since v1.209.2).
- **Nonstop:** `farmBosses` would make the runner hunt a boss nonstop (off).

**Drop hunts** (`hunts.dropHunts`, v1.223.0, player decision). A Monster Hunt is taken when its monster is among the top `xpTop` XP spots **or** drops something on the merchant's shortage list - a wished item or a craft ingredient (all entries, not only the 8 the drop routes look at), any chance - from the monster's own drop table and, since v1.223.1, the map drops of every map it spawns on (stat rings in winterland/winter_cave, amulets in halloween, belts in spookytown, through the "open" tables). Safety and time checks stay. Log: `hunt bee taken for its drops: beewings (1.0 %, 60 missing) (XP rank #37)`.

**Reindeer Rescue** (`events.policy.rudolph: "always"`, v1.240.40, player decision 2026-11-29; Holiday Season update 2026-11-29). The frozen Reindeer stands at Santa's camp (winterland 1175,-1562, `server.status.rudolph`, never moves, never fights); every attack heals it, and everyone is rewarded by how much they healed (4M XP, Candy Canes, Hot Chocolate, Rudolph's Red Nose, Ice Skates, Sleighbell Charm 3 %). The cold drains it; at full HP it flies off (`live: false`) and comes back frozen about an hour later. The team treats it as a world boss; the boss check counts the HP still to heal (`rescue` in its monster data). Other live events go first (the Snowman next to it takes seconds). Test: `node scripts/test-reindeer.cjs`.

**New Year Tree** (`events.holidayTree`, v1.240.43, player decision 2026-11-29; `events/holiday-tree.js`). During the Holiday Season every character renews Holiday Spirit (+20 % XP, +20 % gold, +20 luck for 24 h) at the tree in town (main 64,-88, `interact("newyear_tree")` within 300 px) once it has run out; a renewal after it expired also gives a Fun Token (with a free bag slot). Fighters go when nothing else runs (no event, no boss fight, not under attack, not under the manual rules); the merchant in its work loop after trade trips. A refused trip waits 10 min. Test: `node scripts/test-holiday-tree.cjs`.

**Boss loot journal** (`events.lootLog`, v1.240.47, player request 2026-11-29; `events/boss-loot.js`). A cooperative boss rewards every contributor with a kill credit and a chest of its own - a global one (the Grinch) where the contributor stands, so its death far away goes unseen. On the server's `kill_credit` for a listed boss (Grinch, Reindeer, Snowman) each fighter writes `[event] kill credit: <boss> died`; the chests that come with it (`drop` within 5 s) are the boss's, and their opening writes `[event] <boss> loot: <our items> + <gold>`. Drop chances scale with our share and luck (`roll_monster_drops`). Test: `node scripts/test-boss-loot.cjs`.

**Quantum Pieces and the Xmas Box** (v1.240.42, player decision 2026-11-29). Nine different Quantum Pieces (`x0`-`x8`) drop from any monster during the Holiday Season (1 in 90,000 each). As soon as all nine are held (bag + bank) the workshop crafts the Xmas Box (`workshop.exchange.craftWhenComplete`, 1,200 gold) and opens it at Xyn (`exchange.items`) - since v1.240.49 it is on `exchange.hold` (player decision 2026-11-29): crafted and banked, opened by hand for now. The box holds one of: an armor box, Harbinger, T2 quiver, Orb of Temporal, Exo Arm, Band of Fury (~2 %), Star Killer's Pants (~3.5 %), North Star. Test: `node scripts/test-xmas-box.cjs`.

**Grinch** (`events.policy.grinch: "always"`, `engage`, `seenOnly`, v1.240.41, player decision 2026-11-29). 24M HP, passive, 9 magical damage, steals gold, portals between players all the time; loot by contribution when it dies (Starlight Scepter 3 %, Ugly Sweater for the Polar Fur Coat). It is fought while it is in our sight or a fighter reports it (`engage`), never travelled to as a live event (`events.seenOnly` skips its `server.status` entry) and never reported by the merchant's scout. Since v1.240.44 (`events.firstWhenSeen`, player decision 2026-11-29) it goes before every live event while one of us sees it - the Grinch came by while the team healed the Reindeer; out of sight the live event is back. Test: `node scripts/test-grinch-first.cjs`. Since v1.240.45 every fighter also switches its target to him: an event boss in sight goes before a current target of another kind that attacks nobody (the Reindeer never dies, so it stayed the target); a current target on one of us (a boss's adds) stays. He stays only 10-20 s per player. Since v1.240.46 (`events.targetFirst`, player decision 2026-11-29) every fighter attacks him whenever he is in sight, before anything else - adds on the team, a current target, another boss (Boo Boos, Dracul or the Phoenix are tanked and healed meanwhile); the pull guards (mobbing, fear) don't apply to him. Not under the manual rules. Test: `node scripts/test-event-switch.cjs`.

**Giga Crab** (`events.policy.crabxx: "always"`, v1.222.0, player decision). Daily, 40 min, on the main beach; `join("crabxx")` puts us at main -1000,1700 (`joinSpot`: counts as joined within 600 px). 960k HP, **16,000 physical every 3.3 s** (one hit kills priest or ranger, ~9,600 on the warrior), speed 80 while it has a target, rage 0 (keeps its target). While Huge Crabs live it takes 1 damage per hit (`"1hp"`). Our rules:
- **Go** only while the boss check passes for its Huge Crabs (`joinNeeds: { crabxx: "crabx" }`; 4,200 HP, 240 physical).
- **Targets** (`joinTypes`): Huge Crabs and the Giga Crab - the Giga Crab only while a **foreign** player holds it and it takes damage (`foreignOnly: { crabxx: "1hp" }`: never free, never on one of us, never while `1hp`). A Giga Crab on one of us is never hit either.
- **Safety** (`foreignRules.crabxx`, v1.230.0, player decision 2026-11-24): the priest never hits it (`neverBy`); the others only while the foreign holder is visible, has at least 40 % HP (`holderMinHp`) and stands within 400 px of it (`holderMaxDist`) - a holder that dies or leaves hands it to the next hit. Public server code (March 2026): with `1hp` every hit is 1 coop point, otherwise the damage is; home-server characters (EU IV) get x5.
- **Flee** (`flee`, `fleeStep` 250): whoever it targets steps 250 px straight away from it every tick (free direction closest to it), the mage by Blink, and does nothing else meanwhile (`fighter.gigaFlee`). It keeps its target and charges at 80, so only the warrior (one hit) has real odds - the rules above are the real protection.
- **Never touched by area skills** (`noArea`): no Taunt on it, no Agitate with it within 320 + 80 px, no Cleave/Stomp with it near, never in the ranger's 3-Shot, no Absorb Sins on an ally it targets (luck catch too).
- Drops (game data): Fun Tokens (weight 1000 + 2x 10), seashells, crab claws, a shell; achievements +1 luck at 100 kills.

**Witch's Cipher farming** (`events.witchCipher`, v1.221.0, player decision). The four ingredients (verdantspore, frostscale, embercoal, gloomfeather) drop only in the event's 20-minute gathering phase, 0.3 % per 1,000 monster HP at luck 1 - so the yield follows our damage, not the spot (~15 per round). From `leadMs` 10 min before a round (read from `server.status.schedule`) until `gather_end` the leader farms the ingredient the merchant reports as scarcest (bank snapshot + its bag, `bot_cipher_stock`; ties at random, fixed per round): the first spot of `spots[ingredient]` the safety checks do not block, above hunts, drop routes and the guide; meanwhile no roaming bosses, boss searches (team, runner, merchant) or Daisy trips. No report: `fallback` (embercoal). No ingredient is sold (embercoal left the sell list in v1.220.5). Brewing at the Witch comes later.

**Cave of Many Dreams, manual mode** (`config.cave`, v1.231.0, player decision 2026-11-24; `cave/cave.js`, slot 41 `bot_cave`; game facts and all 50 encounters in [docs/cave-of-many-dreams.md](docs/cave-of-many-dreams.md)). The player enters at Dorr - the bot never calls `cave_enter()` - and walks the leader outside fights. While `character.cave` is set and `mode` is `"manual"`:
- **Fights** only what the player starts (a target set on the leader by hand: the leader's current target) or what attacks the party; members also take the leader's target. Never a free pull, rare monster or spot walk (`targeting` farm `cave`); the leader stands still outside fights, kiting and covering work as usual in a fight. `neverFight` (Dark Mage) is never attacked.
- **Off in the cave:** events, boss searches, supply calls (the merchant's call too), Daisy, Cavalry, rage-zone walks, magiport; Agitate, Cleave and Stomp (`noArea`: `util.noAreaNear` answers "yes"), the mage's Blaster (staff and book back). Nothing at all while the cave is paused (a vote). No respawn of our own (Nera: free at the doorway, 1 Amber in place - the player decides).
- **Votes:** every member votes what its leader voted - the leader's `cave_request("vote")` (by hand in the UI or by code) is wrapped and sent as a CODE message `cavevote`; a leader vote found in the cave state wins. Members never vote on their own.
- **Chests:** everyone opens cave chests within 400 px (cave gold and Amber go to the shared purse).
- **Recorder** (`record`): cave states (`character.on("cave")`), every cave request and its result, and every `entsEveryMs` the cave's monsters/NPCs with all flat fields - in the storage `bot_cave_rec:<name>` (leader 400 entries, members 150), for the later automation. Since v1.231.5 a state is kept only when more than the clock changed (the first run filled 236 of 300 entries with one-second clock states), without the phrase objects, up to 12,000 chars; every reward goes in once as a `reward` entry; entities keep only game fields; a full storage drops the oldest half.
- **`/manual [on|off]`** (v1.231.1, chat command in the leader's client): the same fight rules outside the cave, so the player can walk the leader (e.g. to Dorr) without stopping its code. The leader keeps broadcasting its position (field `manual`), the members follow it across maps and use the same rules. Kept across code loads (`bot_manual:<name>`) until `/manual` again; no events, supply, Daisy or Cavalry meanwhile, and no Agitate, Cleave or Stomp (v1.231.2, `util.setNoAreaHook`). Switching it off picks a farm target again at once (v1.231.2). Respawn and chests stay normal outside the cave. Healing walks of the priest stay (a hurt member counts as a fight).
- **Stairs** (v1.238.6, second run 2026-11-25): a cave stair is a door the client uses with a `transport` request (right click, within ~40 px) - standing on it does nothing, and the members waited on floor 1 while the leader was on floor 2. With the leader on another floor of the same run, a member walks straight to the open door on its floor that leads there and sends `transport` (`cave/cave-doors.js`, every 2 s at most); never the exit, nothing while the door is sealed (then it waits as before). Members record no cave states since v1.238.6 (`recordStatesMember: false`; the leader's are the same) - their 150 entries were full after ten minutes.
- **No boss search under `/manual`** (v1.239.7, player report 2026-11-27): a boss search of our own ends as soon as the manual rules are on (one `stop()`, log "search for … stopped - manual mode"; not counted, the next may start right after `/manual` off), and the leader starts no team search meanwhile (no search areas for the members either). The priest, leader at login, had started a Phoenix search and walked every spawn area after `/manual`. A runner (the mage's solo Phoenix) still starts and walks only itself. **Every walk stops when the manual rules switch on** (v1.240.65, player report 2026-11-30): the search was only checked between two walks, so the priest walked on to the Phoenix spot first. Now `cave.js` stops the walk under way (and a Town channel) at once - on `/manual` on the leader, on the leader's broadcast for each member, on entering the cave - once per switch, so the player's own walks afterwards are untouched. Test: `node scripts/test-manual-stop.cjs`.
- **Only enemies in the cave, refused targets let go** (v1.239.8, player report 2026-11-27): a cave entity is a target only on side "enemy" and not a citizen (`cave.mayFight`) - the player had clicked a neutral Cave Traveler (`cave_npc`), mage and warrior took it as the leader's target and hit it forever. And everywhere: a monster whose attacks the server refuses 5x in a row (its HP unchanged; cooldown and distance refusals don't count) is left for 5 min (`targeting.noteRefused` from the strike loop; no target, no assist, our target dropped, a journal line with the reason); a hit that lands resets the count.
- **No going ahead in manual mode** (v1.238.7, player decision 2026-11-25): with the leader in `/manual` (field `manual` in its report) or in the cave, members ignore the end of the leader's route (`dest`) and follow the leader itself - the cave's Directions "Go" button path-walks the leader to a room, and the warrior, faster than the priest, ran ahead alone. Outside manual mode members still go ahead to the route end (player decision 2026-11-21).
- Entering: Dorr's "Enter together" takes the whole party (it must stand close) - one client with warrior and mage on their bots works (second run).

**Merchant search** (`events.scout`, v1.220.0, player decision; `roles/merchant/scout.js`, slot 40 `bot_scout`).
- **Lists:** the merchant searches the bosses on `scout.bosses` (Phoenix, Dracul, Ms. Dracul, Skeletor, Green Jr.); the runner keeps `runner.bosses` and searches Jr. (Spooky Town: rage zones, Vampire Rats on the way). The three fighters stay at the farm spot and only leave when the merchant reports a find.
- **How:** the leader keeps the search timers, pauses and boss checks and writes the due bosses into the shared storage (`bot_scout_plan`). The merchant walks a round over their spawn areas after pickups and deliveries, before its chores (maps in `mapOrder`, nearest area first, areas within 150 px of each other once). A boss in sight stops the walk; it is reported like a member's sighting (the team walks to where the merchant stands). **Report and walk on** (v1.220.2, player decision): the merchant sends the find every second for `reportMs` 3 s (a step to `keepAway` 250 px first when closer) and goes on with its round. The leader holds a merchant's report up to `holdMs` 3 min instead of a member's 10 s (the walk from the farm spot takes 60-90 s; at 06:09 the team turned back after 32 s) - or until one of us stood within `arriveRadius` 300 px of the reported boss for `arriveGraceMs` 10 s without seeing it (gone); our own sightings take over on the way. **Meeting point** (v1.238.2, player report 2026-11-25: the merchant saw Dracul at his second spawn from 670 px, the team walked to where the merchant stood, never saw him and waited out the hold): the report carries a meeting point - `scout.meetDist` (200) px before the boss on the line from the merchant when it can walk there straight, else just outside the boss's spawn box on its side, else where it stands. At the meeting point without the boss in sight the team walks on to where it was reported. Bosses on `scout.watch` (empty) are watched instead: the merchant keeps `keepAway` px and reports until a fighter is within `teamNear` 300 px, it is gone (`lostMs` 8 s out of sight, meanwhile it walks back toward the last spot) or `watchMs` 3 min ran out. After the round it reports each boss (`scoutdone`); not found (or found but not engaged): searched again on its timer. Only a boss whose areas were all walked (or that was found) is reported - a round cut short leaves the rest due (v1.220.4); the leader writes the plan every tick, also during its own searches and fights.
- **Fallback:** the runner / the team Phoenix search step in as before while the merchant is not available (no heartbeat on our server for `freshMs`, Ponty round, trade trip, paused for `pauseAfterDeathMs` after dying on a round) or a boss is overdue by `fallbackMs` 10 min (a boss on the merchant's running round counts as its job for `lapMaxMs` 15 min).
- **Safe walking** (`scout.safeWalk`): every path walk of the merchant (also pickups, bank, Ponty) plans around aggressive monsters in sight without a target (`pad` 100 px: aggro picks players within the neighbouring 32-px cells only), rage zones and the `travel.wallMonsters` spawns (`ragePad` 100). Since v1.220.3 (player decision) only monsters that kill the merchant in `hits` 2 hits count (their hit on it with its armor/resistance, x1.1, times 2 reaches its max HP): with 1,400 HP Skeletor and Ms. Dracul, not bats, CGoos, Fire Spirits, Dracul or the Phoenix - every aggressive kind had walled the cave and arena paths. Rage zones always stay walls. No path with the walls: walls off for `offMs` 60 s and the walk is planned again. Log tag `[scout]`.

**Pause after a death.** A fighter dying within 600 px of a boss pauses that boss for 3 h (`pauseAfterDeathMs`). A death elsewhere does not. `/phoenix` (etc.) lifts the pause.

During a boss fight Daisy trips are aborted, and the fighter fights the event's boss without a leash.

## 18. Monster Hunts

`hunts.enabled` (off in solo). A hunt is taken only when every fighter has reached level 20 (`minLevel`) and all of these hold:
- it is on this server with kills left and more than 2 min left;
- it is safe for the team (the same check as farm spots; `allow` / `deny` override);
- the monster is among the team's **top `xpTop` XP spots** (0 = every safe hunt; 5 again since v1.217.6 after a short test with 0);
- the remaining kills fit in the time left (team speed from the guide).

The hunt expiring first wins. A hunt whose kind is blocked - too strong at its spot and waiting for the Cavalry, or crowded - waits meanwhile and the team farms its normal target (v1.235.3: the stoneworm hunt was picked again every 3 s, the spot check blocked it again, and the team stood idle there).

**Daisy trips:**
- A finished hunt is turned in at once (Monster Token).
- New hunts are fetched at most every 10 min, when someone has none and nothing is huntable.
- The leader waits up to 45 s at Daisy for the members.

## 19. Drop farming

Items that can't be bought come before XP when they are worth more (`drops`).

1. **What is missing.** The merchant reports, every 5 min, the wished items it lacks copies for, plus `drops.want` (50 Armor Boxes).
2. **Routes.** The leader asks its guide and the game's drop tables where each item drops. Only team-safe routes that take at most `maxHoursPerCopy` (100 h since v1.232.0, player decision 2026-11-24 - a sanity cap; was 4 h) per copy are kept. Bosses are excluded. **Luck** (v1.227.0): every route's chance counts `luckm` × the encouragement luck bonus (`character.encouragement.totals.luck`: Welcome Back, Lone Wolf). Server: each roll is chance × luckm × monster level; the bonus is one extra roll per contributor with share × (bonus − 1) and his full luckm - solo exactly luckm × bonus. In the party (v1.227.5) the sum is counted exactly: the normal roll with the luck of each kill's target at death (kill log, last 10 min - the luck catcher's share), plus (bonus − 1) × each member's damage share (meter, last 5 min) × its own luckm; members report their luckm with the goldm message. Heal points, which the server counts as contribution too, are not in the meter, so the estimate errs slightly low. The guide's rates are the plain table values, so the factor applies to its routes too (before only our own table routes, and only solo).
3. **By value** (`byValue`). The leader compares the XP spot with each drop spot: XP value plus gear value (the wish's gain per hour). A drop spot must be worth `valueSwitch` (1.2 ×) the current choice to switch. Between two drop spots the current one stays unless another is worth `dropSwitch` (1.1 ×) as much (v1.240.59, player decision 2026-11-30: the team walked between the Hawks and the Pom Poms every few seconds at nearly equal values). Test: `node scripts/test-drop-switch.cjs <G.js>`.
   - Log: `[drops] value: XP spot X%/h vs <monster> Y%/h -> …`.
   - **Loot on its way counts** (v1.240.87, player report 2026-12-02: all 20 Magical Feathers for the Fiery Gloves were there - bank 12, merchant 5, one in each fighter's bag - and the team farmed the Hawks on). Each fighter reports the stackable loot it would hand over (`supply.js` "held": on a change at most every 30 s, every 4 min anyway, right after a handover); the merchant counts reports of the last 10 min as held when it reports what is still to farm (`crafting.js farmCount`; crafting still needs them in its own bag or the bank), and a changed report brings its value and drop reports within a minute. The drop target's reason reads "3 missing; value M v%/h vs XP spot x%/h (stays while above x1, a switch needs x1.2)" - before, "(needs x1)" read like a count. Test: `node scripts/test-held-loot.cjs <G.js>`.
4. **Spot gold** (`spotGold`). Every fighter measures its loot gold per farm target over 3 h, but only while the whole team farms together. The merchant prices buy orders from these numbers ([§32](#32-money-pots-budgets-and-prices)).

## 20. Fighter gear: wishes and equipping

**Wishes.** Every 5 min, and at once after a gear change, each fighter sends the merchant:
- **its wish list:**
  - the progression guide's requests (up to 12) - not for ladder slots;
  - its carried pieces from its swap sets (`gearPlan.swapSets`: AoE weapons, luck sets; v1.240.75);
- what it wears (with `p`), its stats (gear plan v3: the evaluation; not while the luck gear or a mode's weapons are on), its class, its XP value, and whether it carries a Tracktrix.

**Gear plan v3** (v1.239, `gearPlan.ladders`, [docs/architecture/gear-plan-v3.md](docs/architecture/gear-plan-v3.md), the per-class overview is `docs/gear-guide/gear-plan.pdf`): armor, cape, offhand quiver, orb and jewelry come from **ladders** - per slot and class the items worst → best, each `[item, max level, stop]`; `{stat}` = the class's main stat.
- **The evaluation** (`gear/gear-evaluation.js`) values a set of worn pieces with the game's own formulas (server `calculate_player_stats` + damage multiplier): damage per second, the priest healing per second; burn of fire weapons counted (4.12 × the hit per proc, measured 2026-11-26); no target, no zone bonus; ties: armor, resistance, HP. Checked live on the mage: attack, frequency, armor, resistance exact.
- **The merchant's round** (`roles/workshop/ladders.js`): per fighter and slot, from the back of the ladder, the first rung that beats what the fighter wears now, at the lowest such level, that our copies (or a shop / craft / box base) can reach - one wish `{ name, level, ladder, gain }`; delivered at once. A stop rung worn keeps the earlier rungs away. Rings and earrings: the weaker slot first. Better rungs it can't build are **hunts** (Ponty, players' stands, buy orders, the farm list - in parallel; one copy per item and visit, never more bases than the ladder keeps).
- **The fighter** (`gear/ladder-equip.js`) puts on the bag piece the same evaluation rates best; never behind a stop rung; carried pieces stay off unless they are a rung of its own ladder (the priest's Wanderer's pieces).
- **For one character** (v1.240.75): a ladder entry's `for` may name a character (`for: "VizWar"`); it must come before its class's entry - the first entry that matches the character is its ladder.
- **Kept / sold:** copies on a team fighter's ladder are kept as bases (upgrade items: one per fighter slot + 1; above the max: delivered as they are); armor on a ladder nobody needs any more is sold (`isLadderSpare`).
- **Read-out:** `BOT_DEBUG_CTX.workshop.ladderState()` (merchant), `BOT_DEBUG_CTX.gear.ladderState()` (fighter).

**Weapon ladders** (v1.240.77, player decision 2026-12-01: "the same system as the armor"; switch `gearPlan.ladders.weapons`, also on the web app's Control page): the main hand has a ladder per class like the armor, and a dual wielder (warrior, rogue) a weapon ladder in the offhand - taken over from the old `gearPlan.weapons` lists, their caps as max levels (fire weapons +8, the rest +7, shop weapons +8 like the gear goals' `upTo`). The merchant's ladder round values weapons with the gear evaluation (burn counted) and makes one weapon wish per fighter at a time (the hand that gains most). Weapons made from a material (fire: essence of fire; of the Dead: bones) are skipped there - the **material goals** build them from the same ladders (this hand's rungs made from the material that beat the worn weapon, up to the rung's level; delivery step by step as before). For a fighter with a running weapon ladder the old planners stay out: the weapon lists (`betterWeapons`), the gear goals' weapon slots and the shop weapon goal, Ponty's list wants (the ladder hunts instead). The fighter puts weapons on through the ladder equip (a weapon only into a hand of its class, no two-hander next to a worn offhand); the old "stronger weapon" / weapon pair rules only without a weapon ladder. Weapon copies keep their old sell rules (never ladder spares: fire copies are parked for a Primling); carried swap-set weapons and the Swords of the Dead swap are unchanged. Switched off, everything is as before (test: `node scripts/test-weapon-ladders.cjs <data.js> <old_common_functions.js>` - for today's team the same material goals as the old lists).

**Swap sets** (v1.240.75, `gearPlan.swapSets`, `gear/swap-sets.js`, player decision 2026-12-01): what a character carries for a swap and puts on when its class's **rule** says so - `luck`: the priest's luck catch, the mage's kill swap; `aoe`: the warrior's Agitate splash, the mage's Blaster (a class without the rule only carries its set: the ranger's Poucher + Alloy Quiver). A set is `{ for, rule, slots: { slot: [[item, level, standIn], ...] } }`: per slot the pieces worst → best like a ladder (v1.240.76: the same direction as the ladders) - the best one held goes on; `level` is what the merchant builds it to, `null` = only if found (kept, never wished); `standIn` = only wished for the missing copies of the next better wished piece. Rings and earrings are pairs (each piece twice), a weapon listed for both hands counts twice; the same item twice in one slot is steps (v1.240.85: Shield M +0 before +7 - the +0 is delivered at once, then the +7 is built). Per rule the first set whose `for` matches a character is its set (a character's own set before its class's). They replace `gearPlan.wishes` / `bonus`, `classes.<c>.luckSwap.items`, `classes.mage.blaster.names` and the warrior's "any splash weapon in the bag": the warrior's AoE set is green Lolipop Mace +7 (stand-in) → orange one +7 → Vampiric Hammer (if found) in the main hand, green → orange in the offhand. `gearPlan.chainsFor` turns the sets into the same carried wishes as before (luck sets as bonus). Test: `node scripts/test-gear-edit.cjs <data.js>`.

**Gear page** (web app, v1.240.75): per character its ladders (the worn piece marked, stop rungs, for whom an entry is) and swap sets; logged in, each slot and set can be edited - pieces added from the items that fit the slot, levels, stop / stand-in, order, "every <class>" or "only <name>" (a shared entry is split off, the others keep theirs), a new swap set with its rule, "back to config.js". A save sends the whole slot (or the whole swap set list) as a live setting (`gearPlan.ladders.slots.<slot>`, `gearPlan.swapSets`); the server and the bot check it like `checkLadders` / `checkSwapSets`. Pieces an edit drops off the plan are listed in `bot_live_settings.removed` and the merchant sells none of them for 24 h.

| Slot | Ladder (max level, ! = stop) | For |
|---|---|---|
| helmet | shop +8 → Rugged +8 → Band of Fury +8 | warrior |
| chest | coat +8 → Rugged +7 → Dracul's Attire +8! → Spike's Attire +8! | warrior |
| pants | shop +8 → Rugged +8 → Pants of the Fallen Master +7 | warrior |
| helmet / chest / pants | shop +8 → Rugged +8 (paladin) | paladin |
| gloves | gloves +8 → Rugged +8 → Fiery Gloves +8 → Mittens +8 → Super Mittens +8 | warrior |
| shoes | shoes +8 → Rugged +8 → Winged Boots +7 | tanks |
| helmet / chest / pants | shop +8 → Wanderer's +8! → Rugged +8 (helmet → Cybernetic Implants +8) | priest |
| gloves / shoes | shop +8 → Wanderer's +8! → Fiery Gloves +8 → Super Mittens +8 (no Mittens: piercing doesn't heal) / Winged Boots +7 | priest |
| helmet | shop +8 → Hat of the Hunter Mage +8 | mage |
| chest / pants | shop +8 (pants → Star Killer's Pants +8) | mage |
| gloves | gloves +8 → Fiery Gloves +8 → Mittens +8 → Super Mittens +8 | mage |
| chest | coat +9 | ranger |
| gloves | gloves +8 → Thundergrips +8! → Mittens +8 → Super Mittens +8 (rogue: gloves +8 → Mittens → Super Mittens; paladin: Rugged +8 → Mittens → Super Mittens) | ranger |
| shoes | shoes +8 → Winged Boots +7 | ranger, rogue, mage |
| cape | cape +0 (better found capes by the evaluation) | all |
| offhand | quiver +8 → Agile Quiver +7 | ranger |
| offhand | Book of Knowledge +4 → Scribe Orb +3 → Laughing Grimoire +0! | priest, mage |
| orb | orbg +1 → Orb of {stat} +3 → Loaded Die +3! | damage classes |
| orb | orbg +1 → Orb of {stat} +3 | priest |
| ring | {stat} ring +4 → Ember Seal +2 / Glacier Seal +2 / Sucker Punch +2! | warrior / priest and mage / ranger (others: ring +4) |
| earring | INT earring +4 → Moonshard +2 | priest and mage (v1.240.56; others: {stat} earring +4) |
| amulet | {stat} amulet +4 → T2 {stat} amulet +4 (Amulet of the Eager Warrior / Fierce Mage / Stubborn Ranger, Gem Fragments, selten; v1.240.56) | all |
| belt | DEX belt +4 → Wind Belt +2! / Knife Belt +0! | ranger / rogue (others: {stat} belt +4) |
| carried | 2 orange Lolipop Maces +7 (green ones stand in) | warrior |
| carried | Shield M +7, Rabbit's Foot, 2x Clover Stud, Wanderer's set (luck swap) | priest |
| carried | Wanderer's set +0 (luck swap set, v1.238.8) | mage |
| carried | Poucher +7, Alloy Quiver (held for a later AoE mode) | ranger |

**Tokens** (`workshop.tokenOrder`): Fun Tokens go to the Rabbit's Foot before the Shield M. **Fire weapons** go to +8 (`materialGoals` essence of fire `upTo: 8`, `gearPlan.weaponCaps`) before essence goes to the Fiery Gloves or Ember Seals - since v1.240.39 only the last `holdReserve` (300) essences are held for them; above that, Ember Seals and Fiery Gloves may take essence meanwhile (player decision 2026-11-29). Weapons per class (`gearPlan.weapons`): the ranger's list is Bow → Hunting Bow → Fire Bow → Crossbow.

**Luck swap** (priest, `classes.priest.luckSwap`, v1.219.0): the priest wears its INT gear; right before Absorb Sins (luck catch) it puts on Shield M, Rabbit's Foot, the five Wanderer's pieces (+16 luck) and two Clover Studs (one per earring slot, v1.223.2) with one `equip_batch` call, and changes back 3 s after the last catch. Meanwhile the equip pass and the wish report pause; the best copies of each luck piece (as many as listed) and the swapped-out gear stay in the bag. **Since v1.238.8** (player decision 2026-11-26) `luckOn(ms, ids)` takes the monsters the luck is for: the gear comes back as soon as all of them are dead or out of sight (not before `minMs` 500), `backMs` 3 s at the latest - the drops are rolled at the death; the priest passes the dying ones of each catch. **Mage** (`classes.mage.luckSwap`, v1.238.8): a +0 Wanderer's set (the +16 luck is the five-piece set bonus, the level adds none; gear plan: five carried wishes `to: 0`) goes on when its target dies with the next hit - a boss (`bosses`), any target while it fights alone (`solo`), every kill only with `everyKill` - not below `minHp` 0.6, back once the target is dead. With Welcome Back the bonus roll is scaled by contribution and luck, and the mage does the most damage. **"1hp" monsters** (v1.240.52): "dies with the next hit" (`diesSoon`) counts 1 damage per hit for them, as `doomed` already did - at the Snowman (1,200 HP, 1 damage per hit) the mage swapped its luck gear on and off every 3 s and fought in the Wanderer's set. Test: `node scripts/test-one-hp.cjs`. **Holiday pieces** (v1.240.58, player decision 2026-11-30): the priest's swap also puts on 2 Mistletoe Earrings (before the Clover Studs), 2 Rings of Holidays, the Ornament Staff, Santa's Belt and the Sleighbell Charm, all +0 and carried, all of them (no cap; the server gives the Holiday set's luck +6 only at exactly 4 pieces - the player's choice, the rings and earrings carry luck 8 each). A luck swap piece counts as usable whatever its stat (Santa's Belt is DEX). The Holiday exchangeables (Candy Cane at Santa, Mistletoe at Faith, Xmas Ornament at Jayson) are in `workshop.exchange.items`, all on `hold` - collected first.

**Limits** (`gear.minLevel`, `gear.maxWorn`): Dracul's Attire and Heavy Underarmor are never put on below +7; at most one Zapper is worn.

**Equipping** (one action per pass, at most every 3 s):
1. the ladder equip for ladder slots (the evaluation's best bag piece);
2. the guide's "equip" advice (other slots);
3. a better copy of a worn piece (higher level, or the right stat);
4. two one-handers over a two-hander;
5. a stronger weapon (`util.weaponPower` + 3 %);
6. any usable piece for an empty slot;
7. take off off-stat jewelry and `gear.noEquip` items (Hand of Midas).

**Weapon power** (`util.weaponPower`) = attack × class weapon bonus × frequency × **burn factor**. Fire weapons proc burn: about 4.8 × the hit over 5 s, counted at 80 % → `BURN_VALUE` 3.8 × proc chance. The priest is exempt (a heal never burns).

**Handing back.** Everything not reserved goes to the merchant on the next pickup, including the old piece after an equip. Reserved means one of:
- wished;
- a better copy;
- a carry item;
- a sword-swap sword;
- for an empty slot;
- new in the bag (< 20 s).

## 21. Supply: loot, gold and potions

**Pickup request.** A fighter asks the merchant to come (CODE message `pickup` with its position and potion needs) when:
- its potions are below 100 (`potions.requestBelow`);
- fewer than 6 bag slots are free;
- 20 min have passed since the last visit (`supply.pickupEveryMs`, 15 min until v1.219.4);
- or `/pickup` is typed.

While the merchant walks over, the fighter keeps farming and sends its position every 5 s.

**Handover.** When the merchant is within 250 px, the fighter stops and sends:
- gold above `supply.goldKeep` (10k), if at least 5k;
- every item stack except `supply.keep` (Tracktrix), class items (priest: Essence of Life, ranger: Poison Sack), reserved gear and current potions.

**Self-buying.** Below 20 potions with no merchant answer for 3 min, the fighter walks to town and buys up to 300.

**Elixirs** (v1.229.0, `config.elixirs`, player decision 2026-11-23):
- **One elixir per class** (`byClass`):
  - priest: Liquid Luck (+16 luck, 12 h);
  - mage: INT, warrior: STR, ranger/rogue: DEX, each at tier 0 (+6, 12 h).
  - Tiers 1/2 and VIT stay in the bank.
- **Fighter:**
  - carries `carry` (4, two days) of its own elixir, asked for with every pickup and never handed over; fewer than 2 in the bag call the merchant (v1.229.3, at most 5 min after its last visit, `callEveryMs`);
  - drinks one when none works or its own runs out within 10 min. The same elixir again extends the running one (server: + duration, the rest kept at 97.5 %).
  - Another elixir that works, such as a tier 1 drunk by hand, is left to run out.
- **Merchant:**
  - keeps the team's elixirs in its bag (never banked; banked ones come out on the next bank trip) and hands them out with the potions.
  - **Liquid Luck** (`buy.elixirluck`): below 10 in bag + bank, it walks to Warin (Wanderers' Inn; since v1.229.1 to the map's spawn point nearest to the seller - Warin stands behind his bar) and buys up to 30 at 240k each, with gold above `merchantRole.goldReserve` only.
  - **Stat elixirs** (`exchange`): once one of the team's stat elixirs is below 6, Seashells are exchanged until every one is at 20 (~2,100 Seashells on average, 2,900 in 99 % of the cases).
  - 40 Seashells always stay for Loaded Dice.
- **Seashells:**
  - a standing buy order at the stand: 900 each, up to 3,000 held (`market.buy`);
  - buying from players and Ponty (both up to 960) is a later step. Ponty sells whole stacks only.

## 22. Death handling

On death the fighter logs the last 10 s of hits (`[death] last 10 s: …`).
- **Blame:** the monster kind that dealt the most damage is blocked as a farm target for 1 h, stored across restarts (`bot_farm_experience`). A member reports it to the leader.
- **Respawn:** tried every 5 s. A priest about to revive us holds the respawn for 30 s.
- **Bosses:** see [§17](#17-events-and-world-bosses) (pause after a death).
- **Warrior Agitate:** see [§23](#warrior-classeswarrior) (Safety).

## 23. Classes and skills

Every skill checks its level, weapon type, MP and cooldown. Most keep an MP reserve (`mpReserveRatio`).

### Warrior (`classes.warrior`)

| Skill | When |
|---|---|
| **Hard Shell** | The predicted next physical hits × 3 reach our HP. |
| **Charge** | Whenever we walk (cooldown). |
| **Dash** | **Off.** Combat only, ≤ 49 px towards the target. |
| **Taunt** | A monster on an ally below 80 % HP, or hitting for ≥ 5 % of its HP, a boss, or anything on the priest. The warrior walks up first unless the ally is below 50 %. |
| **Agitate** (lvl 68) | 3+ monsters on allies, with no bystanders and no other kind than the farm target in reach. After the priest's luck catch one is enough (v1.240.98, player decision 2026-12-03, `agitate.pullBack`): once the dying monster is dead, what Absorb Sins took along comes back with Agitate, where Agitate is allowed on the farm target. One free farm monster on the spot is enough too (v1.240.99, `agitate.spotFree`): with one on an ally, or a step first when they stand beyond the 320 px reach. |
| **Cleave / Stomp** | 3+ / 2+ monsters around, never near damage-return monsters. |
| **War Cry** | Party: targets needing 4+ hits. Solo: before a pull-point Agitate. |

**Agitate pack mode** (solo, `classes.warrior.agitate`):
- **Automatic** (`monsters: "auto"`): the warrior decides per farm target. It is allowed only on monsters that pass a pack safety check (a pull may cost at most 35 % of max HP), are slower than us, have no damage return and no abilities. A running mode goes off on a live "no" (pack check or level cap for what is in reach) only after it held for `offAfterMs` (60 s, v1.215.0) - at the CGoos it flipped swords <-> off every 15 s as grown and fresh ones walked in and out of reach; every single Agitate checks what is in reach anyway. Fixed reasons (a death, damage return, abilities, speed, a new farm target) switch at once. In a party the healers' healing counts in the pack check (v1.240.96, player decision 2026-12-03: `healShare` 1 = all of it, 0 = potions only), while the healer lives, stands within its range of the warrior and has 25 % of its MP (`healMinMp`); without it the old limits apply at once. Other kinds come along only when their spawn touches or overlaps the farm target's (v1.240.97: the snakes among the O-Snakes, not the scorpions beside the Hawks); he steps clear of the rest first.
- **Splash or swords:** after 40 hits it learns the splash neighbours per hit. From 1.0 it uses the splash weapons (Lolipop Maces); before that it guesses from spawn density.
- **Splash without Agitate** (`splashOnlyFrom` 3): with 3+ on him the Lolipops go on even where Agitate is off - since v1.213.0 only when he survives what the splash would pull: those on him plus every free monster chained within the splash radius + `splashPullSlack` (40 px), three rounds deep. Party: the team model (healing counts); solo: the pack check's safe count. Log: `no splash: it would pull N (...)`.
- **Not on the way** (v1.213.1): while a path walk runs (an event call, a spot change, following the leader) the splash weapons come off at once and don't go on again - they slow us down, and leaving the Giant Scorpions for the Phoenix with the scorpions behind him, the warrior defended himself with the Lolipops past the Fire Spirits. Log: `splash weapons off: on the way`.
- **Stream mode:** Agitate on cooldown, with at most 5 monsters on us (fewer at low HP), walking to clumps.
- **Safety:** after three low-HP moments in 10 min it pulls fewer. A death within 90 s of an Agitate denies Agitate on the **killer's** kind for 2 h (`deathDenyMs`) - the kind that did the most damage in the last seconds, the same one the spot block uses (since v1.219.6; before, the farm kind was blocked: two Fire Spirits killed the warrior and the Giant Scorpions got the block). Killer unknown: no block.
- **Escape triggers since v1.216.0** (solo and party), besides low HP and the mob check: **real HP loss** - the HP actually lost over the last `escapeLossSec` (3 s; every hit, burn, heal and potion included) would kill him within 8 s; or a **monster rejected even alone** - one on him that the team model (party) or the pack check (solo) rejects as a single monster, e.g. a Fire Spirit ("abilities: burn"). Bosses never count as rejected. Why: a Fire Spirit pulled into the Giant Scorpions by another player killed him with "1 on me" - 17,262 damage in 10 s from stacking burn, which the hit formula doesn't know. The usual speed rule stays: he only runs from monsters slower than him.
- **Party escape** (`agitate.partyEscape`, v1.207.0): in a party the warrior runs too, but only when the live check says he dies within 8 s. The check includes the healing of every healer in reach (heal/s × `mobbing.healShare` 0.8). It applies with a mob (more than 3 on him, below 70 % HP) or below 30 % HP; low HP the priest covers doesn't count. All monsters follow him, the mobbing combo runs out after 5 s without a hit, and the priest heals meanwhile. Escape steps stay within the healer's reach where they can. The escape ends when he is back at 60 % HP and the combo has run out.
- **Taunt first** (`taunt.first`, off): Taunt one by one before Agitate (Agitate only from `agitateOver` 6). Tested 2026-11-22 at the bats: the priest's share of kills 82 -> 91 %, but ~10 % fewer kills - so off.
- **Luck catch** (v1.217.0): while a luck catcher (priest with `luckCatch`) is near, a monster on an ally that is about to die (2 hits) is spared: no Taunt, and no Agitate while one is in reach. The longer-living ones the priest absorbed are taunted back one by one, or with Agitate when none in reach is about to die and the team model allows it.
- **Protective Agitate** (party, v1.207.0): with 3+ monsters on allies, Agitate only when the team model (mobbing, fear, healing) says the warrior can hold **everything** Agitate would take (all within 320 px plus those already on him). Otherwise Taunt takes them one by one. Log: `no protective Agitate: N would be on us (...)`. Since v1.218.0 everything in reach that is not on the warrior yet must be of the farm kind (event types count): one Fire Spirit on an ally let Agitate pull three. Since v1.219.3 a foreign kind that targets an ally blocks it at any distance, not only within 320 px.
- **Clear of other kinds** (v1.219.6, `agitate.clearMargin` 80, `clearSearch` 240): before every Agitate (stream, pull point, protective) no live monster of another kind may be within 320 + 80 px, whatever its target (only ones already on the warrior don't count). Spawn boxes don't help: Fire Spirits roam into the Giant Scorpion area by themselves. With one in reach the warrior first walks to the point within 240 px that is clear of all of them and keeps the most of ours in reach (those on allies first, then the free ones), on the leash and outside failing rage zones; no such point: no Agitate (Taunt and normal combat go on). "Ours": the farm kind, in the stream also the kinds that pass the auto safety check; the protective Agitate uses the farm kind only. Log: `agitate: 1x fireroamer in reach - stepping N px clear first (...)`. Why: server rule - a monster without `rage` hits a passer-by in front of it but never chases; only Agitate, Taunt or our own hit makes it follow. The warrior deaths to Fire Spirits on 2026-11-22/23 (five, once two at a time) most likely came from Agitate.
- **Toward the spot middle** (v1.219.7, player decision, part 1; `agitate.home`, `homeSlack` 100, `homeStep` 160, `homeMinGain` 40, `homeNear` 600, `homePxPerMonster` 40): we come to most spots from one side, the priest stands there and his Absorb Sins pulls the pack outward; Agitate cast where the warrior stood pulled it further out each time (at the Giant Scorpions south into the Fire Spirits). Now the warrior standing more than 100 px from the middle of the farm kind's spawn box first walks up to 160 px to a point at least 40 px nearer the middle - the monsters on allies in reach stay in reach, clear of other kinds, on the leash - and Agitates there, so the monsters come back toward the middle. No better point: Agitate where he stands. The same point choice serves the step clear of other kinds (there the middle counts after the monsters on allies). Log: `agitate: N px from the spot middle - stepping M px toward it first (...)`. Part 2 (small steps toward the middle during the fight) is not built yet.
- **Team stats:** every fighter sends its stats to every other one each minute, not only to the leader (v1.207.0). The warrior's live check needs the priest's healing.
- **Gap step** (`agitate.gapStep`, solo and party, v1.205.0): the splash hits what stands around the *target* (explosion ÷ 3.6 px, hitbox to hitbox), there is no facing. When the splash weapons are on, 3+ monsters are on the warrior and the best target's splash misses one in range (e.g. one behind him), he steps 50 px into the **largest angle gap** between them. They all follow from one side and bunch up. At most every 4 s, from 2.5 s on when all are in range again. Never into free monsters, a failing rage zone, or (member) off the leash. Every 10 min the log shows the steps and the splash per hit.
- **Escape** (solo, v1.201.0): below 30 % HP (`escapeHp`) it runs from slower monsters, with no swings. It runs as long as something on it can still reach it: that monster's range + 100 px (`escapeMargin`), at least 250 px (`escapeClear`). Once out of reach it stands still and lets the potions work, until it is back at 60 % HP (`escapeUntilHp`). The escape also ends when nothing targets it any more, or after 45 s (`escapeMaxMs`). Each step tries 16 directions at 200, 120 and 70 px and takes the one with the most room to the nearest attacker. Cornered (no step leads away): it fights on and tries again after 5 s.
  - **Not into other dangers** (v1.213.0): a step whose point (or the middle of the way) comes within a free dangerous monster's range + `escapeKeepOff` (80 px, at least 150 px) or into another aggressive spawn's box (+ 80 px) is taken only if nothing else is left. Twice the warrior fled into the Fire Spirits ~300 px south of the Giant Scorpions and died.
- **Override:** `/agitate` switches the mode by hand (off, swords, splash, chain, splashstream).

**Sword swap** (`swordSwap`). Active only while Fiery Blades are worn:
- quick targets (≤ 5 hits) get the two best Swords of the Dead, because burn needs ~5 s and never procs on the killing hit;
- longer fights, bosses and events bring the blades back;
- the swords stay reserved in the bag.

Weapon swaps (maces, swords, and the usual weapons back when the hold ends) change both hands with one `equip_batch` call (v1.223.6).

### Priest (`classes.priest`)

| Skill | When |
|---|---|
| **Heal** | Most hurt member below 75 % (shares the attack cooldown). Self below 60 %. |
| **Party Heal** | 2+ members below 65 %, one below 35 %, or any other member below 50 % (also out of sight, from its heartbeat). |
| **Absorb Sins** | A non-tank below 35 % with monsters on it and no tank in Taunt range, while we are above 60 %. |
| **Absorb Sins: luck catch** (v1.217.0, `luckCatch`) | A monster on an ally dies within 2 hits of our strongest fighter (or the damage on its way kills it): Absorb Sins pulls everything off that ally, so the dying ones die on the priest. Drops roll with the luck of the monster's target at death, and the priest carries the luck gear. At most 5 monsters, priest above 60 %, once per 1.5 s per ally; without a tank (Taunt/Agitate) within 400 px only what his courage holds per damage type. Bosses too. Log every 10 min: `luck catch: N absorbs`. |
| **Revive** | A dead member, with an Essence of Life in the bag. |
| **Curse** | Targets needing 5+ hits. |
| **Dark Blessing** (lvl 70) | Bosses and targets needing 10+ hits. |

### Ranger (`classes.ranger`)

| Skill | When |
|---|---|
| **3-Shot** | 3 valid targets in range: attackers first, then one-shot kills, then free ones of the same kind. |
| **Hunter's Mark, Supershot** | Targets needing 3+ hits. |
| **Poison Arrow** | Same, with a Poison Sack in the bag. |

### Rogue (`classes.rogue`)

| Skill | When |
|---|---|
| **Swiftness** | On itself and party members. |
| **Assassin's Smoke** | Below 25 % HP with monsters on it; hides until 60 % HP. |
| **Quick Stab / Punch** | By the mainhand weapon type. |
| **Fan of Knives** | 3+ monsters, needs the Knife Belt. |
| **Mental Burst** | Finisher, once INT reaches 64. |
| **Poisonous Touch** | Targets needing 40+ hits. |

### Paladin and mage

- **Paladin:**
  - Mana Shield below 35 % HP;
  - self-heal below 60 %;
  - Guardian's Oath on allies below 50 %;
  - Cleansing Light;
  - Smash on targets needing 2+ hits.
- **Mage:** **Energize** (v1.225.7; costs no MP itself, hands over the MP passed and gives +80 % attack speed for 0.8 s, cooldown 4 s): MP to a member below 40 % while the mage keeps 60 %; else a 1-MP speed burst on the strongest fighting damage dealer - solo on itself, cast right before its next attack. **Reflective Shield** (level 60, 540 MP, cooldown 30 s): +20 % chance to bounce magical hits for 5 s, on whoever takes the most magical attack (at least 100), while the mage keeps 25 % MP. Mana Burst is off. **Blaster mode** (v1.224.6, `classes.mage.blaster`): the carried Blaster (great staff, blast splash, +160 MP per attack, both hands) goes on with one `equip_batch` while at least 2 other monsters stand within its blast radius (blast / 3.6 px) of the target and MP is above 50 %. Staff and book come back in one batch after 4 s without a pack, below 20 % MP, or on the way. Since v1.224.7 (`singleTarget`) it stays on all the time while it beats the best staff + book on one target (weapon power: attack × class frequency × burn, against the staff × the book's INT share; 3 % margin) - MP is kept up with potions, only below 20 % the staff comes back. The Blaster is a carried wish at +0 (`to: 0`), so the workshop never upgrades it - the player does, with a Primling per step. Weapon list: staff → Staff of the Dead → Fiery Staff (v1.226.4: with burn the Fiery Staff is the better one for the mage). Next to a two-hander the offhand counts as taken (v1.225.4): no book wishes, no book put on, and the merchant gets an "_twohand" marker instead of an empty offhand - it had brought book after book. The best book stays in the mage's bag for staff + book (v1.225.5); spare books go back to the merchant. **Blaster aim** (v1.225.6, `blaster.aim`): with the Blaster in hand it shoots the monster of the target's kind in range that has the most others within the blast radius (not another player's, never the Giga Crab). **Splash safety** (v1.225.8): a Blaster shot whose blast would hit a free boss or a monster the mage can't kite (faster, longer reach, abilities) is never fired - another safe target of the same kind, else staff + book for 6 s (`blockMs`); without a staff in the bag the shot waits. The blast had pulled a roaming Phoenix at the Crocs. **Pull limit** (v1.225.9): the monsters a blast would hit (free ones within its radius) plus those already on the mage must stay within his courage per damage type (`fearMax` 0) and pass the solo pack check - like the warrior's Lolipops. The mage had died terrified at the Squigs with 5-6 on him. **Bosses and the staff line** (v1.226.0): against a boss the mage always fights with staff + book, whatever is stronger. Weapon list: staff → Staff of the Dead → Fiery Staff (v1.226.4: with burn the Fiery Staff is the better one for the mage). While the carried Blaster is in hand the mage reports its single-target loadout (best other one-hander and book in the bag, or an empty hand) and keeps that staff and book, so the merchant still builds and delivers the staff line. No Blaster during a boss event or with a boss within 400 px; putting it on takes the book off first - the game refuses a two-hander next to an offhand (v1.226.1). A mode's weapon (splash or carried) is never remembered as the usual weapon, and a refused restore drops the memory - the gear module had kept putting the Blaster back during a Phoenix fight. **Team Magiport** (v1.236.0, `classes.mage.magiport`, player decision 2026-11-24; replaces the boss magiport of v1.228 and the travel magiport of v1.235): one rule for every team goal, whoever leads. Once the mage is at the goal itself - a farm spot or Daisy as the members' "there" (`party.atGoal`), a boss in its sight within `bossRange` (800) px for `graceMs` (4 s, map changes and new entities settle first) - it pulls every team fighter farther than `minDist` (600) px or on another map: the tank first, then in the team's order, 900 MP each while 30 % of its MP stays; up to 3 tries per member and goal, 8 s apart. A member seen within 600 px at the goal is not pulled again for that goal (e.g. a potion trip later). **At the rage edge** (v1.240.36): a member stopped in front of the goal spot's rage zone to wait for the leader (the team can't take it yet) counts as there for `holdMs` (90 s) while it stands within `holdDist` (150 px) of that stop - the mage pulls the leader to the entrance, the complete team passes the rage check and goes in (log: "... - at its rage edge"). Test: `node scripts/test-rage-edge-port.cjs`. It never fired until v1.240.74: the class modules got no `bus` in their view of ctx (main.js, since 2026-11-24), so the mage never saw its own rage hold (player report 2026-12-01, the Boo Boos again); `node scripts/test-module-views.cjs` checks every ctx field the class modules read. Never in the cave, under `/manual`, for a join event or during a boss search (ours or the team's) - a find becomes the leader's boss goal, and the mage pulls from there. The journal (tag `party`) says why it does not pull someone on another map ("not at … yet", "the Phoenix not in my sight yet", tries, low MP). The members accept (`on_magiport` in main.js → `events.acceptMagiport`) from a team fighter in the party while the team fights a boss, or for a team goal they have not been at yet; declined in the cave, under `/manual`, during a boss search and for a goal they have been at - with a log line. After an accepted port a path walk planned from the old place is dropped (0.4 s and 1.5 s later) - the next tick plans from the landing point (v1.235.9; priest and warrior had walked on to their old point first). A runner that just found its boss treats it as the team's event and waits at it until the leader's event arrives (at most 60 s, `heldFind`, v1.235.9) - the mage had blinked back towards the priest after reporting Dracul. **Blink on routes** (v1.234.0, `classes.mage.blinkTravel`, player decision 2026-11-24): Blink has no range limit on the server (any point of the same map; test: 980 px, landed 35 px off). On a path walk the mage jumps to the farthest step of its plan on the current map - the next door or the goal - when it is at least `minDist` (400) px away, its MP stays above `keepMp` (40 %) after the 1,600-MP cast (Magiport needs 900 per member) and nothing attacks it; never under the manual rules (cave, `/manual`). The steps up to there are dropped from the plan, the landing point stays, so the walk ends exactly there; a refused blink waits 10 s. Once landed (v1.235.13) the walk goes on with the farthest step of this map reachable in a straight line - the server lands us on the nearest safe spot, sometimes behind an edge, and the game replanned ("Lost the path..." in the arena). Blink never jumps into a farm spot (the team goal's spot, else the farm target): the farthest step outside it.

## 24. Merchant: the main loop

The merchant ticks every second.

**Survival.** It drinks an HP potion below 50 % HP and an MP potion below 20 % MP, then casts Merchant's Luck.

**Merchant's Luck** (`merchantRole.mluck`) goes to:
- itself and our fighters, renewed below 30 min;
- other players nearby (2 % chance of a copy of their loot); another merchant's stronger luck is left alone.

**Work order** (the first item that holds the merchant ends the round):

1. A running **Ponty round** ([§27](#27-ponty-rounds-over-all-servers)).
2. A running **trade trip** ([§26](#26-market-stand-and-player-trades)).
3. **Bag nearly full:** go home and sell first.
4. **Pickup requests:**
   - It answers `coming`, follows the fighter to its newest position (re-routing beyond 150 px, giving up after 4 min), and hands over the requested items: potions, class items, a Tracktrix for a fighter without one, and finished gear.
   - **Pickup port** (v1.238.16, player decision 2026-11-26; `roles/merchant/pickup-port.js` + `classes/mage/pickup-port.js`): when the trip to a fighter whose class has Magiport starts, the merchant sends `portme`; the mage pulls it with Magiport (not in a boss fight - after the kill -, keeping `pickupPort.keepMp` 30 % MP, never under the manual rules, once per request, dropped after 60 s). The merchant accepts a magiport only from that fighter while this trip runs (`on_magiport`), drops its old walk and hands over next to it; without a port it walks on as before. A blinking mage (solo Phoenix) was a moving target for the walk.
   - It casts Merchant's Luck on the fighter, then waits 10 s for loot and gold.
5. **Home:** the stand spot on main (`merchantRole.stand.home`). Every NPC within 390 px is used from there without walking.
6. **Chores** (at most every 30 s), in this order:
   1. sell junk;
   2. bank;
   3. one unit of **workshop** work ([§28](#28-workshop-wishes-and-upgrades));
   4. restock potions: 300 per fighter and type, only while gold ≥ 100k, never below the gold reserve (20 %, max 1M).
7. **Fishing** (`merchantRole.gather.fishing`): at the main pier whenever the cooldown allows (Rugged pieces).
8. **Every 10 min:** the workshop report.

## 25. Selling and banking

**Selling to NPCs.** Rules are checked in this order:
- **Never sold:**
  - shiny, locked, wished or earmarked items;
  - a piece that fills a fighter's empty slot - only as many copies as there are empty slots (v1.240.53, 2026-11-30: VizRng's empty cape slot kept all 12 Grinch's Capes from the keep-1 sale; test: `node scripts/test-empty-slot-count.cjs`);
  - level-1+ copies of gear-goal items;
  - Phoenix and event items.
- **Sold:**
  - shop armor in a stat nobody builds any more;
  - outgrown gear-goal copies;
  - spare Rings of Small Joys;
  - finished Rugged copies nobody needs;
  - `merchantRole.sellList` entries up to their `maxLevel`, never below their `keep` copies (bag + bank; v1.240.48). The web app's Control → Lists page changes the list per item (v1.240.90, `merchantRole.sellLive`, [WEBAPP.md](docs/headless/WEBAPP.md)): any item, "never sell" stops every sell rule for it, and a changed entry sells nothing of that item for 10 minutes. Green Lolipop Maces are off the list since then. Test: `node scripts/test-sell-hold-lists.cjs`. The Holiday weapons are on it (Candy Cane Sword, Merry Mace, Bow of the Merry Ranger, Snowflakes; player decision 2026-11-29: weaker than what we wear), and the Ornament Staff with `keep: 1` - one stays as a Holiday set piece for the priest's luck swap. Since v1.240.50 also Ice Skates and Grinch's Capes with `keep: 1` (the bank was full after the first Grinch kill). Since v1.240.89 Angel Wings with `keep: 1` (player decision 2026-12-02: +3 stat and no armor, worse than the Horse Leather Cape; from the Holiday exchange). Since v1.240.54 an entry may list `titles`: a copy with that title is sold too (shiny and other titles never) - the cave weapons Reed Scythe and Locktooth with the "cavefound" title (player decision 2026-11-30). Since v1.240.66 the Holiday exchange rewards (player decision 2026-11-30; the exchange itself stays on `hold`): Warm Scarf and the Xmas Hat, Shoes, Sweater and Pants are sold, Rudolph's Red Nose and Santa's Belt keep 1, Mittens only beyond the gloves ladders' stock; Hot Chocolate and Eggnog are never sold (they stack: keeping all costs one slot each). A stack under a `keep` rule is sold only down to the kept count (it went whole before). Test: `node scripts/test-sell-holiday.cjs`;
  - outgrown potion sizes;
  - with `sellBuyable`, anything an NPC sells, at +0 (except consumables and scrolls).
- **Wanderer's pieces** are sold once the priest's Wanderer goals are done (v1.224.0: only the priest runs the set).

**Banking.**
- **When:** fewer than 6 free bag slots (`bank.whenFreeBelow`), or 30 min since the last visit. Before every pickup too, while fewer than 12 slots are free (`bank.beforePickupFree`, v1.217.8: store only, workshop copies included) - back-to-back pickups (Ponty-round prep) used to fail with `send_no_space`. Below 15 free slots (`bank.stockFreeBelow`, v1.223.3) the workshop's idle stock (copies waiting for a compound or upgrade) is banked too; the workshop takes it out again when it works on it. The workshop takes copies out of the bank only while 2 slots stay free (`workshop.bagReserve`, 8 until v1.223.3 - the bank-before-pickup rule covers pickups); a job stopped by a full bag tries again after 10 min, not an hour.
- **What stays in the bag:** sellable items, finished gear-goal copies, potions, `bank.keep` items (scrolls, stand, rod, Tracktrix …), copies waiting to be dismantled, and reserved items unless the bag is tight.
- **Junk:** after a visit, sellable junk is taken back out of the bank and sold.
- **New bank packs are never bought.**

## 26. Market stand and player trades

**Stand** (`merchantRole.stand`, `config.market`). With a stand in the bag, the merchant keeps it open at home. It keeps the stand open for Merrit's hourly Market Parcels.
- **Buy orders** (`market.buy`) cover what is missing up to `want` (bag + bank counted). Examples: Bee Wings, Crab Claws, Essence of Fire, Lolipop Maces, crossbow.
- **Wish orders** (`market.wishOrders`): one copy of each wished item at 1.2 × our own cost, at most 20 % of the gear pot and 8 orders. A fill is booked only when the item really arrives.
- **Sell orders** (`market.sell`): Leather, Snake Fangs. Monster Tokens are no longer sold (v1.215.1): they are saved for the Monster Hunter armor sets at Daisy (53 per class). Fun Tokens neither (v1.215.2, player decision).

**Trade trips** (`market.sellTo`, every 20 min). The merchant scans every stand on every server:
- **Sell:** into the best buy order at `minPrice` or more for anything above `keep`:
  - Vitality Earrings +0 500k+ / +2 8M+.
  - Players on instance maps (crypt, tomb, dungeons ...: `G.maps[map].instance`) are skipped, buyers and sellers alike (v1.238.18): the buyer Buffett stood in the Crypt behind a key door and the merchant repeated "Lost the path" in front of it on EU PVP. Every merchant walk (`util.walk`) has a watchdog since then: no progress (40 px) in 20 s on the same map stops the walk and rejects with `stuck`; the trip treats it like a trader who was not there. A running path search of `smart_move` is no standstill (v1.240.64): it gets up to 60 s, then the walk stops too (under caracAL the search runs ~6000 steps/s and long routes from the stand took over 20 s).
- **Buy** (`buyFromPlayers`): what Ponty would buy, under the same price rules.
- **Trip:** take the items out of the bank → hop to that server → walk to the stand and trade → hop home.
  - The game limits trades to the buyer's gold; the merchant halves the quantity until it fits.
  - A failed trip blocks that offer for 30 min.
- **Logs:** every trade goes to `bot_trade_log`.

## 27. Ponty rounds over all servers

`merchantRole.pontyRound`: every full hour local time (`everyHours: 1` again since v1.239.4, player decision 2026-11-26: the gear ladders hunt bases, a round takes 2-3 min; from v1.228.4 it was every third hour because hourly rounds mostly bought nothing and every hop ends a Lost and Found access - not used yet; in minutes 0–29), or on `/ponty`.

1. **Prep:** call every fighter for a pickup and serve them; then sell, bank and leave.
2. **Travel:** hop to each server in `servers` (EU, US, ASIA, PvP; the home server is skipped). On each server:
   - bank if the bag is nearly full;
   - visit Ponty and buy what the rules allow ([§28](#28-workshop-wishes-and-upgrades));
   - with a full bag: bank and visit again (up to 2 times).
3. **Home:** log `Ponty round done in N min: …` and append the round to `bot_ponty_round_log`.

**Home server** = the server in the leader's heartbeat. A merchant restarted elsewhere asks to hop home.

**Leader needed** (v1.224.1): the leader's client makes the hops, so a round starts only while the leader's heartbeat is under 2 min old (`leaderFreshMs`). Without it the slot stays due for the first half hour. A leader that goes offline during the prep drops the round. Before that, a merchant running alone hung on its first hop.

Ponty is also checked at home every 20 min (`market.ponty.everyMs`).

## 28. Workshop: wishes and upgrades

The workshop is the merchant's brain for gear. It does **one unit of work per chores round**.

**Order inside one workshop round:**
1. bookkeeping (income, drop reports, value report);
2. earmark ready copies and ping fighters with something waiting;
3. own wishes (stand, rod, pickaxe);
4. dismantling;
5. a Tracktrix for each fighter;
6. a Ponty check;
7. earmarks for empty slots, better weapons and material goals;
8. parallel jobs: material goals, compounding when the bank is nearly full;
9. **no open wishes:** compounding → better weapons → **gear goals** (shop weapons) → exchanges;
10. **open wishes:** the best wish by value. Every 3 min the step-9 list gets a turn anyway, and so does a bonus wish such as a Wanderer's piece.

**Wish order** (`valueReport.orderWishes`):
1. wishes that need no farming, by gain per gold;
2. wishes that need farming, by gain per hour;
3. wishes without gain.

A delivered wish is not fulfilled again for 6 h (rings and earrings excepted).

**Building a copy** (`develop`):
- **Base:** the best lower copy in the bag or bank, else bought from an NPC, crafted, taken from a box, bought with tokens, or reported as a drop shortage.
- **Upgrading:** step by step at the upgrade NPC.
  - **Stat:** a wished stat scroll is applied before the step into the next grade, while it is cheaper.
  - **Upgrade plan by item groups** (v1.240.35, `gearPlan.upgradePlan`, player decision 2026-11-29, [upgrade-plan-groups-draft.md](docs/architecture/upgrade-plan-groups-draft.md)): each group row says, relative to the step's normal scroll (the item grade; compounds from +3 the grade at level − 2), from which level one scroll above (`up1`) and two above (`up2`) are used, and from which level a Primling goes in (`primling`, only when one is held - never waited for, never in an automatic compound). Never below the item's own scroll, never above its rarity tier's highest scroll. Items without a row take their tier's default (`defaults`); items without a tier take the normal scroll. Starting values come from `scripts/sim-tiers-relative.cjs`. Fire weapons take Rare from +5 since v1.240.38 (player decision 2026-11-29, was +4: a Fiery Blade run emptied both pots, ~100M, best copy +6). **Waiting for a Primling** (v1.240.39, row `waitPrimling`, fire weapons): +7 -> +8 never goes without one - the copy is parked at +7, the next copy is built up to +7 meanwhile, at most `parkMax` (2) parked, then the job waits ("waits for a Primling"). Test: `node scripts/test-primling-park.cjs`. The log shows planned picks with "(plan)".
  - **Removed with the plan** (v1.240.35): the per-step scroll choice by copy value, the delay penalty in it, the Primling shadow price with its claims and waits, the waits for missing drop costs, and the savings pot (`savings.js`). Copy values from replacement time (`copyValue`/`copyHours`, v1.240.0) stay for buy orders, Ponty and the farm decisions.
  - **Waiting instead of a worse scroll** (v1.240.2, R4): when the planned scroll cannot be had now (the pot cannot pay it, the trip fails), the step waits - the wish pauses like any budget wait - instead of falling back to the normal scroll.
  - **No risk floors** (`workshop.risk` all 0): every step is tried; a failure only costs the copy.
  - **Mass Production** is cast first.

**Deliveries.**
- Finished items are **earmarked** for their fighter (`workshop_earmarks`, kept 12 h).
- The fighter is pinged once no other open wish can still be finished, or after 10 min.
- Every wish gets the **best fitting copy** (the highest level that meets it).
- The old piece comes back on the next pickup and becomes the next base.

**Ponty and player-stand purchases.** Offers are checked highest level first:
- **Wishes, ladder hunts and gear goals:** a copy above what we hold, or a **base**. For upgradeable items, copies are bought until the reach chances of the copies we hold add up to one finished piece (`baseTargetPieces` 1, at most `maxBaseCopies` 20). A +6 counts its ~25 %, a +0 its ~5 %. Worn copies count as finished, never as bases.
- **Auto compounding first when the bank is tight** (v1.240.84, player report 2026-12-02: the bank full of books, rings and amulets): below `onDemandBankFree` (10) free bank slots it comes before the material goals, and every `compound.everyMs` (5 min) it gets a turn anyway - with the ladder pot full the fire weapons had taken every round. **Rings of Small Joys** (up to +2) are spare once every fighter whose gear is known wears two rings at +2 or better (before: every account character, so VizRng, never played, kept them all); `compound.joyRingReserve` (2) stay for a character that joins or is new; spare ones are taken out of the bank and sold. Test: `node scripts/test-joy-rings.cjs <data.js>`.
- **Ladder items** (gear plan v3, player decision 2026-11-26): one copy per item and visit (players' stands: the best offer per item), and no base below the target while we hold as many as the ladder keeps (fighter slots that need it + 1; compound items keep their rule).
- **Finds:** pieces nobody wished, rated by gain per gold against our best own upgrade. The best one worth it is bought (`buyFinds`), gets the main-stat scroll and is earmarked.
- **Material sources:** Of-the-Dead +0 for Bones, Short Swords as bases ([§30](#30-workshop-weapons-and-material-goals)).
- **Price rules:** at most 1.2 × our own cost (`maxShareOfOwn`) and at most 20 % of the gear pot (`maxShareOfPot`).
- **Log:** every purchase goes to `bot_ponty_bought`.

## 29. Workshop: gear goals and stages

`workshop.gearGoals` pushes the fighters' worn **shop weapons** to `upTo` (+8) when there is time. Armor went to the ladders with gear plan v3 (v1.239.3: the armor slots, `capBy` - the ranger's coat +9 is now its ladder -, off-plan armor and the Wanderer's equivalents are gone; §20).

- **Slots:** mainhand, and the offhand when it holds a weapon.
- **Team-wide stages** (`stages: [7, 8]`): everyone's shop weapons reach +7 before anyone goes to +8.
- **Shop pieces** are re-buyable, so every attempt is made. The old piece comes back as a base.
- **Shop weapon goal:** a fighter wearing a drop weapon gets its class's shop weapon built to +8 if that would beat the drop weapon.
- (removed with gear plan v3) **Off-plan armor** (v1.206.0). An armor slot that is **empty** or holds a piece **outside the class's gear plan** gets the plan's next step. The plan here means: shop piece, Wanderer's equivalents for the priest, wish chains with their alternatives, and found items.
  - A wish chain with `replace` (Rugged for tanks, Wanderer's for the priest) already does this.
  - Otherwise the shop piece is built at the current stage with the main stat. A fighter whose shop armor is done (all at the last stage) uses the team stage, or the last one (v1.210.8; before, the ranger with all pieces at +8 got nothing for his chest). Only if it is at least as good as the worn piece in main stat and in armor + resistance, and better in one.
  - Log: `VizRng chest: tshirt1 +3 is outside the gear plan - building coat +8 dex`.
  - Why: the ranger's lucky T-Shirt +3 (9 DEX, nothing else) kept the gear goals from ever building his Coat +8 (12 DEX, 12 armor, 10 resistance).
- (removed with gear plan v3: the priest's Wanderer's pieces are ladder rungs) **Wanderer's set** (`gearPlan.equivalent`, `gearPlan.parallel: "opener"` = the priest only since v1.224.0):
  - A Wanderer's piece is built at least to the level of the worn shop piece of its slot (or to the stage) and replaces it. Example: the priest's helmet +7 → Wanderer's Cap +7 (INT).
  - From then on it is upgraded instead of the shop piece.
  - Pieces are crafted from stock only when every ingredient is in the bank (`craftFromStock`).
  - The other classes stay on shop armor, the tanks on the Rugged set.
- **Stat scrolls:** a copy whose stat another fighter wishes for is never re-scrolled.
- **Pot empty:** `gear goals wait for income …`, retry in 15 min.
- **Stopped jobs** (no copies, a missing ingredient, too risky) wait an hour (`giveUpForMs`), lacking gold or bag space 10 min. Since v1.224.3 the locks survive a restart (`workshop_blocks:<merchant>`).
- **Rhythm** (v1.224.4, `merchantRole.workshopFastMs`): a round that did something (bag or bank changed) is followed after 3 s; a round that only found locked jobs tries the next one at once (up to 8 in a row); the 30 s chore interval only when there is nothing to do. The merchant still goes back to its stand after every round.
- **Online fighters only** (v1.225.0, `workshop.onlineMs` 10 min): wishes, gear and material goals, weapon plans, Ponty buys and deliveries serve only fighters whose heartbeat is fresh - nothing is built in the background for characters that are not played. What is reserved or never sold still counts every fighter.
- **Main stat on every delivery** (v1.226.2, `workshop.statOnDelivery`): an item with a stat slot goes to a fighter only with that fighter's main stat - none or a wrong one gets the stat scroll first; up to 100k of scrolls need no pot. Until then the item is not handed over.

## 30. Workshop: weapons and material goals

**Weapon lists** (`gearPlan.weapons`, worst → best):

| Class | List |
|---|---|
| warrior | Blade → Sword of the Dead → Fiery Blade |
| priest | Staff → Fiery Staff → Staff of the Dead |
| ranger | Bow → Firebow |
| rogue | Stinger → Dagger of the Dead |
| mage | Staff → Staff of the Dead → Fiery Staff (burn counts for the mage, v1.226.4) |

**Planner.** The planner walks each list **from the back**. It takes the first item it can work on that, at most at its cap (`weaponCaps` 7), beats the fighter's weaker weapon hand by 3 % (`betterWeapons.margin`). Shop weapons are left to the gear goals; fire and Dead weapons to the material goals.

**Shared materials** (v1.219.0): a recipe that is no weapon waits while the material's weapon goals are open (essence of fire: fire weapons before Fiery Gloves and Ember Seals); `workshop.materialOrder` sets who gets a material first (essence of ether: Thundergrips, then Moonshard, then Wind Belt). A missing ingredient at a level (hunter gloves +6, INT ring +2) is built first when we have a lower copy, a shop or a token offer. `workshop.dailyTries` caps upgrade tries per day (Dracul's Attire +8: 3). An armor box is no base for the ladders (what comes out is chance, player decision 2026-11-26): a Rugged piece we hold no copy of is hunted; boxes are opened by the exchange rules (`exchange.hold` keeps them shut).

**Material goals** (`materialGoals`). The weapons made from a dismantled material:

| Material | Items | Pot | Bases |
|---|---|---|---|
| Essence of Fire (`essenceoffire`) | Fiery Blade, Fiery Staff, Firebow … (+ shop weapon + 20k at Leo) | ladder (borrows from the gear pot while gear goals are idle) | essence only |
| Bones (`mbones`) | Of-the-Dead weapons (+ base + fee) | gear pot | Ponty / player copies (`buyCopies`) |

- **Goals:** every material item on a fighter's list that beats the worn weapon at the goal level (`upTo` 7).
- **Priority** = place from the back of the list; the lowest number goes first. The others wait: nothing is crafted for them, and their +0 copies are dismantled.
  - Exception: an item not on `dismantle.names` (the Sword of the Dead) is still upgraded when held.
  - Buying is never held back.
- **Step by step** (`deliver: "better"`):
  - Upgrades aim at the first level at which a copy beats the weaker worn weapon.
  - That copy is delivered, the replaced weapon comes back as the next base, and the next run aims one step higher, up to +7.
  - Example: blade +3 worn → Fiery Blade +3 → … → +7.
- **Delivery:** per fighter, the **strongest held copy over all materials** that beats the weaker hand goes out. A Sword of the Dead +6 wins over a Fiery Blade +3. One weapon at a time, 10 min apart.
- **Buying for Bones:**
  - Mace, Staff, Bow and Dagger of the Dead +0 up to 300k (`sources`) are bought to dismantle into Bones.
  - Short Swords up to 150k (`rareBases`) are bought as Sword of the Dead bases.
  - The Spear and the Hand of the Dead are kept and never bought for Bones.

## 31. Workshop: compounding, exchanges, dismantling

- **Compounding** (`workshop.compound`):
  - Wished rings, earrings, amulets, belts and books are built from three copies per level.
  - Without wishes, spare copies are combined up to +3 (`autoUpTo`), jewelry - earrings, rings, amulets, belts - up to +5 (`autoUpToByType`, v1.238.17: a sink for the Phoenix's earrings, a few k per +0 copy), keeping `keep` copies (2 DEX belts +2) and the copies a fighter wishes at exactly that level. **Titles** (v1.240.37, player decision 2026-11-29): copies with the cave's "Cave" title (`p: "cavefound"`, +5 magic resistance when worn) count as plain copies, in the bag and the bank alike, and go first so the result keeps the title (the server allows the mix); every other title (shiny, glitched, ...) stays out. Before, the bank counted titled copies the bag then refused ("copies went missing"). Test: `node scripts/test-cave-title.cjs`.
  - Tidy-up (v1.224.2): an auto-compound step costing at most `tidyMaxCost` (50k) never waits for a pot (jewellery up to +2 with the 6.4k scroll). The +2 → +3 step (240k scroll) still pays from the gear pot.
  - Vitality Earrings: at most 6 held at +0 while buyers pay 500k+ (`holdMax`, v1.238.17 - 24 had piled up), 3 kept at +2 (the Clover Studs, and still one compound of three); everything above goes on towards +5.
- **Exchanges** (`workshop.exchange`):
  - Leather is exchanged, 10 at a time, while 8+ bag slots are free. Seashells (off in v1.227.4, back in v1.229.0) only while a stat elixir of the team is short - see Elixirs in §21; 40 always stay for Loaded Dice.
  - Gems, Market Parcels and (since v1.224.5) Armor Boxes are held (`hold`; changed live on the web app's Lists page, `holdLive`, v1.240.90): stockpiled for Band of Fury and Heavy armor later. What is held is not crafted with either (v1.240.94, player request 2026-12-03; `heldIngredient` in crafting.js): any item can be held, e.g. Magical Feathers; its recipes count as "can't make it" and nothing is farmed for them. A held result (Xmas Box) is still crafted.
  - Without the hold, Armor Boxes open only when a wished Rugged piece can come out (3 at a time, bank with 10+ free slots).
- **Armor spares** (gear plan v3, replaces `boxArmor`, the orphan-stat and outgrown-goal rules): armor on a team fighter's ladder is kept as a base (one per fighter slot that needs it + 1); a copy no ladder needs any more is sold (`isLadderSpare`).
- **Dismantling** (`dismantle`):
  - +0 copies on `dismantle.names` are dismantled at Leo into their material: Fiery weapons → Essence of Fire; Mace, Bow, Dagger and Staff of the Dead → Bones.
  - Never dismantled: worn, wished, earmarked, locked or protected copies, or copies a material goal needs.
  - The Sword of the Dead is never dismantled: its Short Sword base only comes from weapon boxes.

## 32. Money: pots, budgets and prices

**Income.** The merchant books every gold change in 10-min buckets over 24 h (`workshop_income:<merchant>`): fighter handovers, sales, spending. Consumables (potions, buy-order materials) count against income.

| Pot | Fed by | Pays for |
|---|---|---|
| **Gear pot** (`goals`) | 70 % of the net income of 24 h (`gearGoals.budget.incomeShare`) − gear spending | wishes (ladders too), gear goals, stat scrolls, Ponty and player purchases, wish orders, Bones goals |
| **Ladder pot** | 25 % (`bruteForce.incomeShare`) | essence goals (borrows from the gear pot while gear goals are idle) |

- **Floor:** the workshop never spends below `workshop.keepGold` (20 % of the highest gold of 24 h, at most 5M) or the merchant's gold reserve.
- **Extra gold:** `budget.extra: { amount, until }` adds gold to a pot until a time.
- **Fresh start:** `budget.resetAt` makes every pot ignore everything before that time (fresh start for 24 h).
- **By hand** (v1.240.91, player request 2026-12-03): the web app's Merchant page has −, + and Reset on both pots (`/budget gear|ladder <gold|reset>` on the merchant, `budget.js` `adjustPot`). A change is booked like an income, counts for 24 h and is spent once; an overdrawn pot is lifted to 0 first, − never goes below 0, Reset drops the changes of that pot. It adds no gold: the floor above stays. Test: `node scripts/test-pot-adjust.cjs`.
- **No per-wish cap** since v1.240.5 (upgrade strategy R7, player decision 2026-11-28): a job may start whatever it costs; the pots pace it day by day. (Was `budgetPerWish`: 1M shop, 4M rare, 8M per Wanderer's piece - it stopped a Heavy Underarmor at +6 and blocked the Loaded Die +1. A `budgetPerWish` set in a config still caps.)
- **Fire weapons and Lolipop Maces** were raised to +8 in v1.240.6 and paused at +7 again (fire v1.240.8, Lolipops v1.240.9, player decisions 2026-11-28): without live drop costs the Fiery Staffs were valued at resale and burnt with plain scrolls.
- **Wished items stay with the fighter** until a better copy takes their place - the wish's `count` best copies stay, one per hand (v1.240.10, per hand since v1.240.12, player rule 2026-11-28): with +8, +7, +7 for two hands the +8 and one +7 stay. Carried weapons (v1.240.13) rank across the item and its stand-ins by damage: green +7 and orange +3/+1/+0 for two hands keep the green +7 and the orange +3, the rest goes. The protection also holds right after a start, before the first wish report. Before, only copies at the wished level stayed: raising the warrior's Lolipop wish to +8 made its two +7 copies loot - handed over, and the merchant burnt both on +8 tries with Primlings.
- **Carried weapons step by step** since v1.240.11 (player decision 2026-11-28, like the material goals' "better" delivery): a carried weapon wish (e.g. the orange Lolipop Maces) asks for the first level whose copy beats the weakest copy the fighter keeps for it (its `count` strongest, stand-ins included) by `workshop.betterWeapons.margin` - damage only (main stat, attack, frequency; splash not counted). Delivered there, the next wish aims higher; the replaced copy goes back once better ones are held. Stand-in chains and non-weapons keep the finished-piece wish.
- **Rarity tiers** since v1.240.34 (`gearPlan.rarity`, player decisions 2026-11-29, [rarity-tiers-draft.md](docs/architecture/rarity-tiers-draft.md)): the frame around the upgrade plan (v1.240.35). gewöhnlich: no Primlings, only the normal scroll (High over the plain one); farmbar: Primlings from +6 -> +7 (compound +2 -> +3; stat jewelry only +3 -> +4), up to Rare; selten: from +4 -> +5 (compound +1 -> +2), up to Legendary; einzigartig: no automatic upgrade or compound. Items without a tier get no Primling. **Holiday gloves** (v1.240.55, player decision 2026-11-30): Super Mittens are every class's end goal on the gloves ladder and einzigartig (upgraded by hand only); Mittens +8 the step before for the damage classes, farmbar since v1.240.57 (was selten; plan row like the Fiery Gloves: one scroll higher from +6). Live comparison at +8: warrior +3.5 %, mage +3.8 % dps over the worn gloves (Fiery Gloves +8: +3.0 / +1.6 %). The non-event rungs stay - no build rests on event items. **Ornament Staff** (v1.240.93, player decision 2026-12-03, on the priest's live mainhand ladder at +8): farmbar, plan row like the Mittens (High to +6, Rare from +6, no Primling); about 175 copies and 84M gold of scrolls per +8 without grace.
- **Quiet log** since v1.240.30 (player request 2026-11-28): routine lines (luck gear on, splash weapons on/off, Agitate steps, Dark Blessing, Blaster/staff switches, spot checks, not pulling, message ways, team view, ladder "looking for", waits for drop costs, Ponty too dear) go to the quiet journal `bot_quiet:<name>` (last 300, timestamped) instead of the game log - `lib/status.js` QUIET. Tests: `node scripts/test-quiet-log.cjs`.
- **Exchange chains in drop times** since v1.240.29: the leader follows exchange tables up to 3 steps and multiplies the shares (Raw Emerald -> Armor Box 19.2 % -> Rugged Helmet 22.7 %: ~23 emeralds per helmet; Star Killer's Pants ~100,000). A guide step for another item (farm Raw Emeralds) counts with that chance - before, every emerald counted as the item and the team farmed tortoises for Star Killer's Pants. Ladder hunts our own boxes cover (Armor Boxes, `exchange.onDemand`) carry no farm value.
- **Token-shop compound items** since v1.240.25: a compound item a token shop sells (the Rabbit's Foot, 120 Fun Tokens) is bought with tokens as soon as we hold enough, in `workshop.tokenOrder`; short of tokens it waits (before, only upgradeable items were bought with tokens - the Foot never).
- **Farm list with ladder hunts** since v1.240.21: the missing ingredients of a ladder rung the merchant looks for (Fiery Gloves without their Magical Feathers) go on the farm list like a wish's - before, only wishes counted and the feathers never reached the leader. Since v1.240.24 the value report carries the ladder hunts' gain too, so the leader weighs those drops against XP (they had gain 0). Tests: `node scripts/test-farm-list.cjs <G.js>`.
- **Boss drops in the copy values** since v1.240.20 (player decision 2026-11-28): the leader answers the merchant's time questions with a boss route when it is faster - per boss we fight (policy "always", doable) 3600 / (respawn + kill time, at least `events.bossMinCycleMin` = 5 min) kills an hour times its drop rate, summed, cost 0 (boss kills come on top of farming). Phoenix ~11 kills/h: Fiery Blade ~2.3 h, Fiery Staff ~1.6 h (with both Draculs). A "practically never" answer is asked again. Never a farm target. Bosses without a map spawn use their server event cycle (`events.bossEventEveryMin`, v1.240.22): the Snowman every 20 h, every hour while the server's holiday-season flag is on. Tests: `node scripts/test-boss-routes.cjs <G.js>`.
- **Fire weapons valued by Phoenix hours** since v1.240.19 (fallback since v1.240.20) (`workshop.replaceHours`: Fiery Staff, Fiery Blade, Firebow 8.3 h - Phoenix 4 % at ~3 kills/h while farming normally): the leader's guide counts the Phoenix as a boss and answered "practically never" on the scorpions, which meant the resale value.
- **Waiting for the leader's answer** since v1.240.18: an item whose drop time was never asked (or not answered yet) waits too, and the waiting step asks the leader at once (at most every 2 min per item); an answer without a time (no route) ends the wait and the old fallback applies.
- **Waiting for live drop costs** since v1.240.9: a step on a copy whose value needs the leader's drop costs that are missing (a farmable drop without a cost - the leader measured no normal spot, e.g. while the team farmed an event boss) waits and logs "waits for the leader's drop costs", retried every 10 min; shop items, `replaceHours` items (with a known gold per hour) and items with any known way back go on. Missing costs are asked with the next value report.
- **Waiting for income:** a pot short of gold pauses that job for 10–15 min.

**Own cost** (`ownCost`) = expected gold to build an item ourselves:
- scrolls, failures included;
- base or craft fees and craft ingredients;
- expected drop copies × hours per copy × the team gold per hour we lose on the drop spot.

Drops slower than 1000 h per copy have an unknown cost. Purchases and wish orders are priced against `ownCost`.

**Value report** (every 15 min, `[value]`):
- each fighter's XP per hour;
- **farm gold per hour** (fighter handovers only; trade sales are left out);
- the top wishes by gain per hour.

The leader uses it to weigh drop spots ([§19](#19-drop-farming)).

## 33. Watchdog and server hops

**Heartbeat.** Every bot writes `bot_beat:<name>` (`{at, server, hp, rip}`).

**Watchdog** (`watchdog`). The client that hosts a bot window restarts it when its heartbeat is 2 min old or the window is gone.
- At most one restart per 10 min and 3 per hour; then it gives up with a red log.
- The leader's own window is not covered.
- A member stopped on purpose comes back too.

**Server hops.**
- `change_server` is never used from code: from a bot window it opened a full game.
- Instead the merchant writes a hop request (`bot_hop_request:<merchant>`). The client hosting the merchant's window re-creates it on the other server (hop watcher in `main.js`).
- A merchant silent for 6 min on a round or trip away from home is brought home.

## 34. Rules the bot never breaks

- Never withdraws bank gold, never buys bank packs.
- Never sells Phoenix or event items, shiny or locked items, or anything wished or earmarked.
- Never dismantles the Sword of the Dead.
- Never spends below the gold floors; every purchase stays within its pot and price rules.
- Never uses `change_server` from code, and never runs the archive characters of the main account.
- Never trusts CODE messages from characters outside the team.
- Never pulls a monster the safety checks reject; never fights monsters other players fight (cooperative bosses excepted).

## 35. Inactive or surprising settings

| Setting | State |
|---|---|
| `workshop.bruteForce` | Only its `incomeShare` is left: the ladder pot that pays the material goals. The weapon ladder and the stock upgrades were removed in v1.212.0 (all their items are on `dismantle.names`). |
| `workshop.grace` | Off; all risk floors are 0, so every step is tried. |
| `betterWeapons.names` | Only used for classes without a weapon list (every class in `gearPlan.weapons` has one). |
| `gearGoals.budget.extra`, `bruteForce.extra`, `grace.extra` | None since 2026-11-24 00:00 UTC: every pot started from 0 again without an extra (`budget.resetAt`, v1.229.2, player decision). Before: a reset at 2026-11-23 18:38 UTC with 10M each (v1.226.3). |
| `classes.warrior.dash` | Off. |
| `events.farmBosses` | `["phoenix"]` since v1.239.14 (2026-11-27): the team hunts the Phoenix nonstop again (before: Arctic Bees / Water Spirits as `targeting.farm` in v1.239.10-13). |
| `targeting.farm` | `null` again since v1.239.14 (Arctic Bees and Water Spirits were tested 2026-11-27). |
| `cavalry.targets` | Empty: no nuking for loot. |
| `hunts.enabled` | Off in config.js since v1.239.11 (player decision 2026-11-27: a hunt beats the fixed farm target); the code default (`farming/defaults.js`) is on. |
| `combat.dangerShare` | Not in config; the code default (1) applies. |
| `party.leash` | No follow or kite leash any more. Read only by the warrior's Agitate (gap steps, stream walks, catching up) and by the rage-zone check: a member with the leader within 300 px judges a zone with the team model ([§11](#11-safety-checks)). |
| Fixed thresholds | Priest Curse (5 hits), paladin Smash (2 hits) and Guardian's Oath (own HP > 50 %) are in the code, not the config. |
| Market buy orders | A `market.buy` order needs gold ≥ one unit's price, not the whole quantity. |
| Auto compounding | Any compound item below +3 (jewelry below +5) with 3 spare copies beyond `compound.keep`, the Vitality Earrings held for buyers and the copies wished at exactly that level is combined. |
