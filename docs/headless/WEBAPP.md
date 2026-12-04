# Headless package and web app – plan

Status: **built and running** (phases A-E done 2026-11-30, pages added since; the plan below is kept as written, the
later sections record what was built). It extends the caracAL path in
[PLAN.md](PLAN.md) (phases 4–5): the headless team runs, now it gets one portable package, autostart on the box and a web
app to watch and steer it.

## 1. What the player asked for (2026-11-30)

- **One package.** caracAL, the bot and the web app work as one unit and run the same on the player's PC (Windows 11) and
  later on the Beelink. Nothing may depend on this PC: no fixed paths like `D:\…`, no PowerShell-only parts.
- **Autostart on the box.** When the box powers on (also after a power cut), the bot and the web app start by themselves.
- **Home network only.** The web app is reachable from the PC, phone or laptop in the home network – never from the internet.
- **See at a glance what the account does:** live stats per character (level, XP, time to level-up, gold, gear, what it
  does now), a log of the latest drops, overviews.
- **Steer without a restart:** everything we steer through `config.js` today, in a graphical interface – pick the farm
  target from a list or from a page with all monsters, set an item as the farm goal, switches for bosses, events and
  Daisy's hunts.
- Bigger rebuilds with many restarts are still done in the Steam client; the package is for the long runs in between.

## 2. The package

```
repo (D:\AdventureLand or ~/AdventureLand)        caracAL folder (next to it, its own git clone)
├── headless/                                      ├── config.js          session key + characters (player's, never in git)
│   ├── run.mjs        the launcher                ├── headless.json      our settings (see below; never in git)
│   ├── caracal/bot.js the caracAL entry           ├── CODE/viz/bot.js    copied from the repo by run.mjs
│   └── web/           server + pages              ├── live/              the bots' state files (written by the bots)
├── headless-start.bat / headless-stop.bat         ├── commands/          command files (written by the web app / scripts)
└── scripts/caracal.mjs (CLI, uses run.mjs)        └── localStorage/, logs/   caracAL's storage and log
```

**The launcher `node headless/run.mjs`** replaces today's PowerShell parts of `scripts/caracal.mjs`:

- reads `headless.json` in the caracAL folder (path from `CARACAL_DIR`, else next to the repo): web port, the web app's
  password, which interface to listen on;
- copies the entry, starts caracAL (`pnpm start` in its folder) and the web server as **its own child processes**, writes
  their process ids to `run.pid`, restarts the web server if it dies;
- **stop** ends exactly that process tree – `taskkill /T` on Windows, the process group on Linux – no search by name, so
  it works the same everywhere;
- `run.mjs start | stop | status | foreground` – `foreground` is what a service runs (the service manager restarts it).

`scripts/caracal.mjs` keeps its commands (`report`, `team`, `cmd`, `release`, `take`) and calls the launcher for
start / stop / status. The `.bat` files become one-liners around it.

**Moving to the box** (either system): install Node 24 and pnpm, clone the repo and caracAL, `pnpm install` in caracAL,
the player enters the session key in caracAL's `config.js`, copy `headless.json`, set up the autostart (§6). The bot code
itself needs nothing: it still loads from the CODE slots (`deploy-bot.mjs` stays the way to ship code).

## 3. Data from the bots to the web app

Under caracAL only (the Steam client can't write files), a small module `caracal/live.js` in each bot writes
`live/<name>.json` every ~5 s (written to a temp file and renamed, so the server never reads half a file):

| Field | Content |
|---|---|
| basics | name, class, level, xp, max_xp, gold, hp/mp, map/x/y, server, rip, speed |
| doing | the bot's status line, farm target and goal, event, manual mode, party, the merchant's current job |
| gear | worn slots (name, level, stat type), inventory (name, level, q), bag free slots |
| drops | the last ~50 loot entries: time, item, level, from which monster / chest, who looted |
| gold/kills | gold and kills per hour from the chests (the counters the bot already keeps; no `tracker` emit – it opens the monster log) |
| journal | the last ~30 decision lines (`bot_journal`) |
| version | bot version, started at |

The web server also reads what exists already: caracAL's storage (heartbeats, team stats, XP/h, the workshop's income,
the Ponty round log) and its log (restarts by cause, deaths, errors, warnings – the code of `scripts/caracal-report.mjs`).

Time to level-up = (max_xp − xp) / XP per hour, from the server's own XP samples of the last hour.

## 4. Steering: live settings

Today a farm target is `targeting.farm` in `config.js` – a change needs a deploy and a restart, and an in-game change of
the running config was lost on the next restart. New: a **live settings layer**.

- The web app sends a command (the existing `commands/` channel, `caracal/caracal.js`): `set <key> <value>` or `clear <key>`.
- Only keys on a **whitelist** are accepted (§4.1). The bot checks the value (e.g. the monster exists in `G.monsters`),
  applies it **at once** and stores it under `bot_live_settings` in the shared storage.
- At every start, `config.js` lays the stored live settings over its own values (after its defaults) – so a change from
  the web app survives restarts and deploys, until it is cleared in the web app. The web app shows which settings are
  live and what `config.js` would say without them.
- Under caracAL the storage is caracAL's own, so live settings apply to the headless team only; the Steam client keeps
  using `config.js` (and the chat commands).

### 4.1 First whitelist (from README §3 "Config switches you will use")

| Setting | In the web app |
|---|---|
| `targeting.farm` | farm target for the team: a monster, a list, or "bot decides" |
| `team.farm.<name>` | farm target for one character |
| `events.policy.<boss>` | per boss / event: always / never / default |
| `events.search`, `events.splitSearch`, `events.runner.enabled`, `events.farmBosses` | boss search switches |
| `hunts.enabled` | Daisy's Monster Hunts on/off |
| `drops.wish` (new) | an item as farm goal: the drop module picks the spot for it (§5, items page) |
| `merchantRole.pontyRound.enabled` | Ponty round on/off, plus "round now" (`/ponty`) |
| `classes.warrior.agitate` mode | the `/agitate` modes |
| `/manual`, `release` / `take` | buttons (commands, not settings) |

More keys are added one by one when we need them (each needs a check that the module reads it live).

## 5. The web app

Plain HTML + JavaScript, no framework and no build step (like the rest of the project); the server uses only Node's own
modules (`node:http`; the page asks for fresh data every 5 s - server-sent events were planned, polling was built), so
`pnpm install` in caracAL is the only install.

| Page | Content |
|---|---|
| **Overview** | one card per character: level, XP bar with time to level-up, gold, HP/MP, where, what it does, heartbeat age; team gold/h, kills/h; restarts, deaths and errors since the start (the report) |
| **Character** | worn gear with levels, inventory, elixirs, the last journal lines |
| **Drops** | the latest drops of the whole team, filterable by character / item / monster |
| **Monsters** | every monster from the game data with our model values (gold/h, XP/h, safety verdict, abilities, where it lives); "set as farm target" for the team or one character |
| **Items** | pick an item → where it drops, our current wish list → "farm this" (`drops.wish`) |
| **Control** | the whitelisted switches (§4.1), live settings with "back to config", buttons for `/manual`, Ponty now, release / take |
| **Gear** (v1.240.75) | per character its ladders and swap sets; edit a slot or a set for the class or only this character, add a swap set with its rule (luck, aoe) |

The game data for the pages comes from caracAL's copy of the game files (`game_files/<version>/data.js`).

## 6. Autostart on the box

Both ways run `node headless/run.mjs foreground`; the launcher itself is the same.

- **Linux (recommended for a 24/7 box):** a systemd service (`Restart=always`, starts at boot without anyone logging in,
  restarted after a crash). Updates when we choose; ~0.3–0.5 GB RAM for the system instead of ~3–4 GB; a bit less power.
  Set up once by SSH from the PC (with help).
- **Windows 11 (as shipped):** a Task Scheduler task "at system startup", run whether a user is logged on or not,
  restart on failure; Windows Update with active hours / a fixed restart window so it doesn't restart the box mid-run.

The player decides when the box is there; until then everything is built and tested on the PC (Windows) and kept
platform-independent.

## 7. Network and safety

- The web server listens on the home network (`headless.json`: `listen` address, default all interfaces, port 925) and
  answers **only private addresses** (192.168.x, 10.x, 172.16–31.x, localhost) – nothing is opened on the router.
- Watching needs no login; **steering needs the password** from `headless.json` (a cookie after the first login), so
  nobody else in the WLAN sets farm targets by accident.
- The session key never leaves caracAL's `config.js`: the server doesn't read that file, the pages never show it, log
  lines are masked (as in the report).
- On the PC Windows asks once for the firewall rule (private networks only).

## 8. Phases

| Phase | Content | Done when |
|---|---|---|
| **A Package** ✅ 2026-11-30 | `headless/run.mjs` (start/stop/status/foreground, `headless.json`, process tree), `caracal.mjs` and the `.bat` files on top of it, plus a first web page (the report, live) so both start as one from the start; PowerShell only where Windows needs it (leftover clean-up, memory) | start/stop/status work on the PC; the same files run under Linux (tested on the box) |
| **B Live data** ✅ 2026-11-30 | `caracal/live.js` in the bots (under caracAL), drop log | `live/*.json` correct for all four |
| **C Web app: watching** ✅ 2026-11-30 | server + Overview, Character, Drops pages, report data | the player watches the team from the phone in the WLAN |
| **D Live settings** ✅ 2026-11-30 | `bot_live_settings`, the overlay in `config.js`, `set`/`clear` commands, the whitelist; Control page | a farm target set in the web app applies at once and survives a restart |
| **E Monsters and items** ✅ 2026-11-30 | the model values per monster, the Monsters and Items pages, `drops.wish` | farm target from the monster page; an item as farm goal |
| **F Box** | autostart (systemd or Task Scheduler), move from the PC | the box runs a week by itself |

## 9. Open questions

1. Which switches does the player use most besides the farm target? (shapes §4.1)
2. Port and password – defaults 925 and one set by the player in `headless.json`.
3. The box's system – decided when it arrives (§6).

## 10. Progress

**Phase A, 2026-11-30 (built and tested on the PC):** `headless/run.mjs` (supervisor with caracAL and the web server as its
own processes, `run.pid`, restart of either, stop by process tree, status with memory and addresses), `headless.json`
with defaults, `headless/web/server.mjs` (Node's own modules only, private addresses only, read only) with the first page
`headless/web/index.html` (the report live every 10 s, cards per character, run facts, warnings; light/dark, phone width).
`scripts/caracal-report.mjs` gives the run as data (`collect`) besides the text. Tested live: stop of the older run,
start, page over localhost and the home network address, the player's phone in the WLAN (works), stop through the launcher (nothing left), start
again. Measured: 18 processes, ~1.7 GB private memory with supervisor and web server. Not tested yet: the Linux path
(process groups, `ps`) - on the box. Tests: `node scripts/test-headless-run.mjs`.

**Phase B, 2026-11-30 (v1.240.67):** `bot/caracal/live.js` (started by main.js under caracAL only) writes `live/<name>.json`
every 5 s; the web server serves the files as `/api/live`. Drops get their monster from the fighter's target notes
(`__botLastTarget`, the death event comes after the client removed the monster) and the chest that drops within 1.5 s.
Tests: `node scripts/test-live.cjs`, `/api/live` in `scripts/test-headless-run.mjs`.

**Phase C, 2026-11-30:** `headless/web/app.js` + `style.css` (index.html is only the frame): Overview, character page
(`#/c/<name>`), Drops (filter by character and item / monster), Run (the report). The server serves its files from a
fixed list and the display names from caracAL's newest game data (`/api/names`, read once per version). v1.240.67's
`live.js` got a cap: no level-up time over 30 days. Checked in the browser at desktop and phone width (no horizontal
scroll). Tests: `scripts/test-headless-run.mjs` (files, names).
v1.240.68: the server sends a chest before or after its monster's death - both orders are matched now (before: 4 of 5
gscorpion chests had no monster; after: 8 of 8).
Character page in the game's look (player request 2026-11-30): gear as the game's 4 x 4 character sheet (html.js
render order, empty-slot shades), the bag as its 7-column inventory, the game's icons (G.positions / G.imagesets, the
sheets fetched once from adventure.land into `<caracAL>/web-cache`), level / stack size in the corners, a tap shows the
name. The supervisor's web restart was tested on the way (web server killed, back after 3 s).

**Phase D, 2026-11-30 (v1.240.69):** `bot/caracal/live-settings.js` (whitelist: `targeting.farm`, `events.enabled`,
`events.policy.<boss of config.js>`, `hunts.enabled`, `merchantRole.pontyRound.enabled` - each checked to be read live;
the leader re-picks at once via `targeting.repick()`), `set` / `clear` in `caracal/caracal.js`, the overlay applied by every
character every 2 s from `bot_live_settings` (no change in config.js needed: the storage survives restarts). Server:
`headless/web/steer.mjs` (password from headless.json, HMAC cookie, `X-Viz` header, the same whitelist, command files);
Control page. Tested live with a no-op setting (Franky "never"): taken by one bot, applied by all four within 3 s,
cleared the same way; the logged-in page checked on a second server instance with a test folder and test password (its
command file stayed there). Per-character farm targets left out: in the party the members follow the leader.
v1.240.70 (player request 2026-11-30): Control split into Switches and Monsters. `/api/monsters` lists every monster (154)
with name and key, HP / XP, spawn maps, reachable or why not (88 reachable: a spawn on a map that is neither `instance`
nor `ignore`), and its picture cut like html.js (sheet from `G.sprites` as `/img/m_<sheet>.png`, frame from
`G.images` sizes, crop by `G.dimensions`). The farm target may be an ordered list (1-10), bot and server check it.

**Phase E, 2026-11-30 (v1.240.71):** `bot/caracal/live-model.js` on the leader writes `live/team-model.json` every 60 s
(teamVerdict + whyUnsafe, abilities, kills/h from team damage per second over HP plus 1.5 s, XP/h, gold/h with the
checked formula and the server's `G.base_gold`, farmed time, walking-limited flag); the Monsters tiles show it, sorted
by gold/h or XP/h, filter safe only. `headless/web/drops.mjs` copies the drop module's arithmetic; the Items page lists
an item's sources with chance per kill, kills/h and time per copy; "Farm this item" sets the up to 3 fastest safe
sources within 30 days per copy as the farm list (Super Mittens: none - the only safe source needs ~400,000 days).
Instead of the planned `drops.wish` setting: the farm list, so the player sees which monsters get set.
Live: 88 monsters modelled, 60 safe; the model's 405 kills/h at gscorpion against 612 measured (splash not modelled).

**Gear page, 2026-12-01 (v1.240.75, player request):** `/api/gear` (config.js's and the live ladders and swap sets,
the characters' classes and worn gear from their state files, the items per slot with their highest level, problems,
the sell protection list); the page `#/gear/<name>`. Live keys `gearPlan.ladders.slots.<slot>` (slots config.js has)
and `gearPlan.swapSets`; the server checks with the bot's `checkLadders` / `checkSwapSets` plus the shadow check (it knows
the classes), the bot without it (the same result on every character). Command bodies up to 64 KB. Pieces dropped by an
edit: `bot_live_settings.removed`, not sold for 24 h. Checked in the browser on a second server instance with a test
folder and test password (both edits came out as the expected command files; one fed to the bot's live settings).
Tests: `scripts/test-gear-edit.cjs`, `/api/gear` and the gear commands in `scripts/test-headless-run.mjs`.

**Weapon ladders, 2026-12-01 (v1.240.77):** the Gear page shows the main hand (and the dual wielders' weapon offhand)
like any ladder; Control → Switches has "Weapon ladders" (live key `gearPlan.ladders.weapons`) to go back to the old
weapon system without a deploy.

**Prettier and more, 2026-12-02 (player request):** the Overview gets a team banner (what the team farms or fights, with
the monster's picture; team XP/h, chest gold/h, kills/h, merchant gold, deaths, errors) and character cards in their
class colour with the weapons in hand. New pages, all from what the bots already store (no bot change,
`headless/web/pages.mjs`): **Merchant** (the budget pots from its last budget line, the 24 h gold flow as bars, what it
works on, the ladder round's jobs and hunts, the fighters' own wishes, what is missing, the workshop's last 3 h, the
bank with a filter), **Market** (Ponty rounds, purchases, rated finds, sales into buy orders) and **History** (XP/h, level
progress, chest gold/h, kills/h, merchant gold over 6 h - 7 days; the web server samples the state files every 5 min into
`<caracAL>/web-history.jsonl`, kept 7 days). Charts are plain inline SVG. Checked at desktop and phone width (no sideways
scroll). Tests: the three endpoints in `scripts/test-headless-run.mjs`.

**Farm reason, 2026-12-02 (player request, v1.240.86):** the Overview banner shows under the farm target why the team farms it - the leader's live `farm.source` and `farm.why` (a drop: the item and its value against the XP spot; the guide: its XP/s; a config list: what it skipped and why), monster keys turned into names.

**Drops per hour, 2026-12-03 (player request, v1.240.107):** the Overview banner has a "Drops/h" tile and, under it, a table of every
item the team looted in the last hour (since the start, after a restart) with its icon, copies and copies per hour, the most
first - per hour only after 5 min of measuring. Each bot's live file counts the items it looted
(`chests.items`, the same hour window as the chest gold); each item has one looter, so the team's rate is the sum over
all characters. Test: `node scripts/test-live.cjs`.

**Drops since the Reset, 2026-12-04 (player request, v1.240.112):** the drop counts started over with every restart (they
were kept in memory, the last hour only). Each bot now keeps what it looted since the last Reset in caracAL's storage
(`bot_loot:<name>` `{ since, items }`, the snapshot's `loot`), so they add up across restarts and deploys; the Overview's
"Drops" grid shows each item's total and its average per hour since then (from 5 min on), the Drops/h tile the average of
all. The Reset starts them over; without stored loot a bot counts from its start. XP, chest gold and kills stay the last
hour. Test: `scripts/test-live.cjs`.

**Reset of the per-hour numbers, 2026-12-03 (player request, v1.240.108):** the Overview banner's "Per hour since" tile
has a Reset button (logged in): the command `ratereset` stores `bot_rates_reset { at }` in caracAL's storage, and every
character's live file empties its hour windows (XP, chests, chest gold, looted items) and measures from then on
(`ratesSince`), so a new farm target's numbers don't mix with the old one's. XP/h shows again after 5 min, drops per
hour likewise. The latest drops list stays. Tests: `scripts/test-live.cjs`, `test-caracal.cjs`, `test-headless-run.mjs`.

**Start order, 2026-12-03 (v1.240.100, player report):** the live settings are laid over config.js before the bot's
modules start - a restart no longer runs a few ticks on config.js's values (the leader went to Daisy with the hunts off in
the web app). Switching the hunts off stops a Daisy trip on its way and drops the team goal "Daisy".

**Lists, 2026-12-03 (player request, v1.240.90):** Control -> Lists edits what the merchant sells to the NPC and what is
exchanged or held. One live key per item (`merchantRole.sellLive.<item>` = `{ keep, maxLevel }`, `false` = never sold, or `"off"` = config.js's entry removed,
the merchant's other sell rules still count (v1.240.95);
`workshop.exchange.holdLive.<item>` = true / false), so only the differences to config.js are stored and later changes
there still arrive. Any item can be entered, on the hold list too (v1.240.94: what is held is not used for crafting; the
page names the recipes). A changed, removed or cleared sell entry waits 10 minutes
(`bot_live_settings.sellWait`): until then no copy of that item is sold. The page shows how many copies can go at most
(`/api/lists`: bank as last seen + the merchant's bag); locked, shiny, wished and ladder copies stay. Like every live
setting it counts under caracAL only - a merchant run from Steam follows config.js.

**Pots, 2026-12-03 (player request, v1.240.91):** the Merchant page's Gear pot and Ladder pot have −, + and Reset (logged in);
the step (1M - 100M) is picked under the tiles. POST /api/command `{ cmd: "budget", pot: "gear" | "ladder", amount: <gold> |
"reset" }` becomes `/budget` for the merchant, who books it (`workshop_income:<merchant>.adjust`, 24 h) - a command, not a
live setting, so quick clicks add up. "by hand ±x" under a pot is the sum of the last 24 h; `.pots` gives the new values before
the merchant's next report line.

**Exchanges, 2026-12-02 (player request):** the Merchant page shows what the exchanges brought in the last 24 h - per source the exchanges and rounds, every reward counted with its picture (most first), the rare Holiday rewards (Super Mittens, Angel Wings, Shield M, The North Star, Mistletoe Earring, Orb of Temporal Forces) marked in gold. caracAL's log only covers its current run, so the web server keeps the merchant's `exchanged Nx <item>: ...` lines in `<caracAL>/web-exchanges.jsonl` (7 days; recorded on every 5-min history sample and whenever /api/merchant is read). A reward the game's answer did not name counts as "?" and is only shown as a number.
