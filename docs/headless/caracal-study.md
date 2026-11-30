# caracAL study – running the real game client headless

Status: **read-only study, 2026-11-30. Nothing was built.** Nothing in the clone was installed or run. Companion to [PLAN.md](PLAN.md) and [alclient-study.md](alclient-study.md).

## Sources and conventions

| Short name | What | Version read |
|---|---|---|
| caracAL | numbereself/caracAL, shallow clone | `47fedb6`, 2026-11-07, `package.json` 0.3.0 |
| `rf.js` / `fn.js` / `game.js` | `runner_functions.js`, `functions.js`, `game.js` from the `kaansoral/adventureland_mongodb` clone | used only to see what caracAL loads. The live files can differ. |

References are `file:line` into caracAL unless marked otherwise. **(unverified)** means the point was inferred from the code and not seen running.

In one sentence: caracAL downloads the official headless game page's scripts and runs them in Node, in `jsdom` windows turned into `vm` contexts, one child process per character. CODE therefore sees the real `parent`, `G`, `socket` and runner functions.

---

## 1. Architecture

- **Processes.** `main.js` spawns a log fan-out and the coordinator (`main.js:67-87`). The coordinator forks **one `src/CharacterThread.js` process per character** (`standalones/CharacterCoordinator.js:256-258`). Nothing is shared in memory between characters.
- **Per character there are two contexts.** Both are jsdom windows that `vm.createContext` turns into contexts (`CharacterThread.js:69-96`):
  - **game**: `html_vars.js` (the spoofed page variables: `no_graphics="1"`, `no_html="bot"`, `is_bot="1"`, `html_vars.js:36-39`), then the game files, then `html_init.js`. After that `the_game()` runs (`CharacterThread.js:233-249, 370`). It gets a socket.io-client instance (`:246`), the realm address (`:250-253`) and the auth cookie (`:254-259`).
  - **runner**: `old_common_functions`, `common_functions`, `runner_functions`, `runner_compat` (`game_files.js:20-25`), with `parent` set to the game context (`CharacterThread.js:81-84, 140-181`). After `new_game_logic` it loads the CODE file (`:288-310, 227`).
- **No browser and no real renderer.** The page list comes from `https://adventure.land/?is_bot=1&no_graphics=1&no_html=bot`, the official headless page variant (`game_files.js:142-155`). Fallback list for old downloads: a fake PIXI and a fake CodeMirror (`game_files.js:28-49`). Bundled jQuery and socket.io are skipped and Node's own are used (`:13-17`). caracAL also patches one no_graphics crash (skin change) (`CharacterThread.js:105-138`).
- **Webpack** is used only for the optional TypeScript `TYPECODE/` (`main.js:23-65`, `webpack.config.js`). It is not used for the game files.
- **Game updates.**
  - At coordinator start, caracAL parses the version from `game.js?v=` and downloads any missing files into `game_files/<version>/` with a `manifest.json` (`game_files.js:183-230`). `cull_versions` keeps the two newest versions (`:84-102`).
  - The version is read **only at start** (`CharacterCoordinator.js:96`). Restarts and hops reuse it (`:235`), so a new game version needs a caracAL restart **(unverified: what the server does with an old client)**.
  - A config `version` that is not numeric pins edited client files (README.md:338-344).
- **Node and dependencies.**
  - Node **24.22.0** via pnpm's `engines.runtime` (`package.json:38-44`), pnpm 12.14 (`:4`).
  - Main dependencies: `jsdom` 24, `jquery`, `socket.io-client` 4.7/4.8, `node-fetch` 3, `pino`, `bot-web-interface`, `express`, `inquirer`, `pngjs`, `logrotate-stream`, plus typescript/webpack/ts-loader (`package.json:13-34`).
  - Install hardening: `ignoreScripts`, minimum release age 7 days (`pnpm-workspace.yaml:9-16`).
- **ARM.**
  - No required native module. `canvas` is only an optional peer of jsdom (`pnpm-lock.yaml:968-975`), and `fsevents` is macOS-only.
  - The pnpm executable exists for linux-arm64 glibc and musl (`pnpm-lock.yaml:42-50`), so a 64-bit Pi or Oracle ARM should work **(unverified)**. There is no arm32 build of the pnpm executable, so use a 64-bit OS.

## 2. CODE compatibility

| Area | caracAL | Reference |
|---|---|---|
| Runner functions (`use_skill`, `smart_move`, `equip_batch`, `send_cm`...) | the real `runner_functions.js` | `game_files.js:20-25` |
| `parent.*`: `entities`, `socket`, `G`, `S`, `chests`, `next_skill`, `distance`, `calculate_item_properties`, `server_region/identifier`, `add_log` | the real game globals of that character's game context | `CharacterThread.js:233-249` |
| `parent.X.characters` | filled centrally from `servers_and_characters` every 6 s; the per-character call is filtered out | `account_info.js:47-53`, `CharacterThread.js:316-324, 352-357` |
| `parent.$`, `document` | jQuery on an empty jsdom page: calls work but do nothing ("most HTML routines do not throw") | `CharacterThread.js:58-65, 78`; README.md:162-164 |
| `top` | each jsdom window is its own top, so `top` is the character's runner window, not a shared page **(unverified)** | `CharacterThread.js:69-73` |
| `parent.fetch` | `node-fetch`: no relative URLs, no cookie jar, so `fetch("/api/...")` fails **(unverified)** | `CharacterThread.js:7-8, 77` |
| `get`/`set`, `localStorage` | IPC store: each process keeps a full copy and reads it synchronously. A write goes to the coordinator, which appends it to `localStorage/caraGarage.jsonl` and **broadcasts it to all processes** (other characters see it asynchronously). A missing key gives `undefined`, not `null`. | `ipcStorage.js:1-106`, `CharacterCoordinator.js:84-94, 367-408`, `src/FileStoredKeyValues.js:126-134` |
| `send_cm` / `character.on("cm")` | replaced in the runner. The coordinator delivers to characters running in caracAL over IPC (no server call, `m.caracAL=true`), and sends the rest through the game socket. **The replacement returns `undefined`, not a promise.** | `CharacterThread.js:182-188, 358-367`, `CharacterCoordinator.js:342-365` |
| `require_code` / `load_code` | the real functions: a synchronous XHR to `https://adventure.land/code.js?name=…` with the auth cookie (rf.js:2350-2393). But caracAL replaces the runner's `eval` with `vm.runInContext` (`CharacterThread.js:91-93`), so `require_code`'s `eval(code)` is no longer a direct eval and cannot see its local `module`/`exports`. **`require_code` most likely throws (unverified).** caracAL offers `parent.caracAL.load_scripts([...])` instead: it runs files from `./CODE/` at global scope and is not available in TS mode (`:190-201`). | |
| `start_character`, `stop_character`, `change_server` | the client versions build iframes or set `location` (rf.js:116-138, fn.js:2571+); in jsdom nothing loads. Replaced by `parent.caracAL.deploy(name, realm, script)` / `shutdown(name)` / `siblings` | `CharacterThread.js:267-286`; README.md:184-211 |
| `handle_command`, `on_party_invite`, `on_destroy`, `eval` | `get_code_function` returns the runner's globals, so the game's `call_code_function` reaches them (`:325-327`). The socket's `code_eval` (from the hub or an observer) → `code_eval` → runner `eval` (game.js:3278, fn.js:2533) **(unverified)**. `on_destroy` runs on shutdown (`:207`). | |
| `game_log`, `set_message`, `show_json` | `add_log` is wrapped into structured pino lines (`:330-344`), `show_json` becomes a warn log (`:347-350`), and the status text appears in the monitor (`monitoring_util.js:45`) | |

**Cross-character access:** none. Characters are separate processes, so one character cannot read another's live `character` object. The only paths between them are the IPC `cm` and the broadcast storage.

## 3. Login and configuration

- **Credentials.**
  - `config.js` holds `session: "<user_id>-<auth>"` in plain text (`config.EXAMPLE.js:1-7`), or the environment variable `AL_SESSION` (`CharacterCoordinator.js:102`).
  - On the first run caracAL asks for email and password, logs in with `signup_or_login`, and stores **only the auth cookie** (`src/ConfigUtil.js:9-49, 82-199`).
  - There is one account per caracAL instance.
- **Characters.** `characters: { Name: { realm: "EUIV", script: "path/in/CODE.js", enabled, version } }` (`config.EXAMPLE.js:50-69`). There is one CODE file per character. Realm keys come from `servers_and_characters` (`account_info.js:67-69`), and **an unknown realm silently falls back to `servers[0]`** (`CharacterCoordinator.js:213-221`).
- **Start and reconnect.**
  - All enabled characters start at the same time (`:460-467`).
  - When a process exits, the coordinator restarts it after an exponential backoff from 1 s to 60 s, which resets once the character connects (`:19-39, 261-298`).
  - A game `disconnect` restarts the process (`CharacterThread.js:311-315`), and so does a game that has not loaded within 14 s (`:371-380`).
  - There is no heartbeat for CODE that hangs, no limit per hour, and an invalid session is not detected ("TODO", `CharacterCoordinator.js:41`).
- **Server change.** `deploy(null, "EUIII")` kills the process gently (IPC, then SIGKILL after 1 s, `:170-195`) and restarts it on the new realm right away (`:300-326`). An `ingame` refusal probably resolves through the 14 s reload loop **(unverified)**.

## 4. Resource use

- The repo has no RAM or CPU numbers. README says only "serviceable for smaller devices" (README.md:166-169); setup advises turning the minimap off "for max performance" (`ConfigUtil.js:141-142`).
- Cost per character from the code: one Node process, two jsdom windows, its own full G (PLAN measured ~+23 MB heap per copy), the game's update/draw loop under a fake PIXI, and a stat beat over IPC every 500 ms (`src/CONSTANTS.js:9`, `monitoring_util.js:24-52`), plus a 200×150 PNG at that rate if the minimap is on (`:241-358`).
- Fixed processes: launcher, coordinator, log fan-out, two log sinks, and with TYPECODE (on by default in the example) webpack, a watcher and a sink.
- Rough guess **(unverified)**: 100–200 MB per character, so 0.6–1 GB for our four. That is 2–4× PLAN's own-client estimate, but fine on a 4 GB Pi 5.
- Storage: every `set` is an IPC message, an appended file line and N broadcasts. The file is rewritten every 30 s (`FileStoredKeyValues.js:14, 97-117`). Our per-loop heartbeat would cause steady write traffic.
- Logs: pino JSONL with a per-character `cname`, rotated at 4.5 MB × 3 (`main.js:67-79`, README.md:223-320).

## 5. Extras, licence, maintenance

- `CODE/` holds JS scripts (only the `caracAL/` examples are in git); `TYPECODE/` holds TypeScript compiled to `TYPECODE.out/`. `expose_CODE` serves `./CODE` over HTTP so the Steam client can load the same files (`CharacterCoordinator.js:121-131`).
- **Monitoring:** `bot-web-interface` (from ALBot) on port 924: HP/MP/XP, gold, inventory, status, target, gold/h and XP/h over the last ~50 s, minimap (`monitoring_util.js:55-221`). Read-only, no authentication (README.md:348), no control. `presentation/bwi.png` is a screenshot.
- `standalones/`: coordinator, log printer, config-example generator, connectivity/logging tests (`test_connectivity.js` hard-codes `eud1.adventure.land:2053`).
- **Licence:** MIT © 2021 numbereself (`LICENSE`). Game files are downloaded at run time, not redistributed.
- **Maintenance:** pause 2024-07 → 2026-01, then active: MongoDB-server port by a contributor PR (#21) on 2026-10-17, pnpm + Node 24 on 10-18, manifests on 11-05, a Windows compaction fix on 11-07 (CHANGELOG.md:7-43). One maintainer, no automated tests (`package.json:9`).

## 6. Fit for us

### Changes our bot would need under caracAL (as is)

| # | Item | Where in `bot/` | Effort |
|---|---|---|---|
| 1 | **Module loading** (corrected 2026-11-30 by a live test: slots load from the server fine; only `require_code`'s `eval` scope breaks - a 10-line replacement with `new Function` fixes it, no bundle needed): one bundle per character in `CODE/` with a local `require_code(name)` registry (extend `scripts/bundle.mjs`), or check whether `require_code` really fails. `bot_config` edited in the game no longer reaches the bot without a redeploy. | `main.js:14-53`, all slots | S–M |
| 2 | **`send_cm(...).catch` throws**, because caracAL's `send_cm` returns `undefined`. Wrap it in `Promise.resolve`. | `lib/comms.js:54` | S |
| 3 | **Starting teammates:** list all four characters in `config.js` and skip `start_character` when `parent.caracAL` exists | `main.js:83, 320` | S |
| 4 | **Merchant hop, watchdog, leader rescue:** replace iframe reopen, `stop_character_runner` and `api_call("load_code")` with `caracAL.deploy(name, realm)`. Map "EU III" to "EUIII". Without this the watchdog sees "window gone" and "restarts" into jsdom. | `main.js:336-480` | M |
| 5 | **Team view:** `top.__botTeam` only holds yourself, so everything falls back to messages. Local cms are near-instant and free, but the live reads (leader position, `goldm`/`luckm`, opener) go back to message timing. Restoring them needs a snapshot through storage or a caracAL fork with a new IPC type. | `lib/game.js:69-72`, team-view.md | M |
| 6 | `parent.fetch("/api/pull_merchants")`: use an absolute URL plus the auth cookie | `roles/merchant/sell-to.js:23` | S |
| 7 | Shared storage: copy our existing browser keys once, and review the claim and lock keys (eventual consistency between processes) and the heartbeat write rate | `lib/storage.js`, `main.js` | S–M |
| 8 | Chat commands (`/ponty`, `/team`...): there is no chat input. Use `code_eval` from the hub or observer, or our own UI later. | `main.js:527+` | S (M with UI) |
| 9 | Operations: restart on a new game version, `enable_TYPECODE:false`, systemd, a secret through `AL_SESSION` | – | S |

**Blockers:** none hard. The real costs are losing the one-client model (item 5) and the CODE loading question (item 1). Cave of Many Dreams support depends on the official headless page **(unverified)**.

### Three paths

| | (a) caracAL as is | (b) own client, caracAL approach | (c) own protocol client (PLAN) |
|---|---|---|---|
| Game parity (deltas, `map_protocol`, `smart_move`, new events) | full, follows the official client | full | rebuilt by us |
| Team view / synchronous storage | lost (process per character) | **kept**: N jsdom game windows in one process, one registry and one store, like today's single client | kept (our design) |
| RAM (4 characters) | ~0.6–1 GB **(unverified)** | ~0.4–0.8 GB **(unverified)**, one Node | ~150–300 MB (PLAN estimate) |
| Isolation | a crash or hang hits one character | one hang blocks all (as in the Steam window today) | as (b) |
| Bot changes | items 1–9 | 1, 3, 4, 6, 9 (via our runtime) | 1, 3, 4, 6, 9, plus all differences per function |
| Dependency risk | third-party repo, one maintainer, jsdom internals (`_localStorage`) | jsdom only; borrow caracAL ideas (MIT) | socket.io only; we track every protocol change |
| Effort | **M** | **M–L** | **L** |

Note for PLAN: caracAL is not the "hidden browser" PLAN rejected. It is jsdom with a fake renderer, which the game supports officially (`is_bot`/`no_graphics`/`no_html=bot`). PLAN's E1 (b) hybrid would load `runner_functions.js` and write its `parent` side ourselves. caracAL shows that the `parent` side is really the whole `game.js` + `functions.js`, and that loading them as they are works. That makes (b) cheaper than PLAN assumed. (a) suits a quick pilot: one character, preferably the merchant, to measure real RAM/CPU before deciding.
