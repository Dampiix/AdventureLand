// =====================================================================
// The web app's data views (v1.240.105, repo review 2026-12-03: these sat in server.mjs next to the routing): the bots'
// state files, the game data's names and monsters, the team model, the Items page's sources and the Gear page. Pure
// readers of <caracAL>; the Merchant, Lists, Market, History and gold views are in pages.mjs.
//   readLive(dir), gameNames(dir), monsterList(G), gameMonsters(dir), readModel(dir), itemInfo(dir, name),
//   spriteSheet(dir, set), gearChars(dir), gearCtx(dir), gearView(dir)
// =====================================================================

import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readStore } from "../../scripts/caracal-report.mjs";
import * as steer from "./steer.mjs";
import { itemSources } from "./drops.mjs";
// The bots' state files (bot/caracal/live.js, phase B): <caracAL>/live/<name>.json, every 5 s. A file that can't be read
// right now (being replaced) is skipped this round.
export function readLive(dir) {
    const d = path.join(dir, "live");
    if (!existsSync(d)) return [];
    return readdirSync(d).filter((f) => /^\w+\.json$/.test(f)).map((f) => {
        try { return JSON.parse(readFileSync(path.join(d, f), "utf8")); } catch (e) { return null; }
    }).filter(Boolean).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

// Display names from caracAL's copy of the game data (game_files/<newest version>/data.js), read once per version:
// item, monster and map keys -> their names (never invented names: an unknown key stays as it is).
let namesCache = null;
export function gameNames(dir) {
    const gf = path.join(dir, "game_files");
    if (!existsSync(gf)) return { version: null, items: {}, monsters: {}, maps: {} };
    const versions = readdirSync(gf).filter((v) => /^\d+$/.test(v) && existsSync(path.join(gf, v, "data.js"))).sort((a, b) => Number(b) - Number(a));
    if (!versions.length) return { version: null, items: {}, monsters: {}, maps: {} };
    if (namesCache && namesCache.dir === dir && namesCache.version === versions[0]) return namesCache.names;
    const G = new Function(readFileSync(path.join(gf, versions[0], "data.js"), "utf8") + "\n;return G;")();
    const pick = (o) => { const out = {}; Object.keys(o || {}).forEach((k) => { if (o[k] && o[k].name) out[k] = o[k].name; }); return out; };
    // Item icons as the game draws them (html.js item_container): skin -> [sprite sheet, column, row] in G.positions,
    // the sheet in G.imagesets ({ size, columns, rows, file }). Only what items and the empty-slot shades use.
    const skins = {}, positions = {}, kinds = {};
    Object.keys(G.items || {}).forEach((k) => {
        const it = G.items[k];
        const skin = it && (it.skin || k);
        if (!skin || !G.positions || !G.positions[skin]) return;
        skins[k] = skin;
        positions[skin] = G.positions[skin];
        kinds[k] = it.upgrade ? "u" : it.compound ? "c" : "";
    });
    Object.keys(G.positions || {}).forEach((p) => { if (/^shade/.test(p)) positions[p] = G.positions[p]; });
    const sets = {};
    Object.keys(G.imagesets || {}).forEach((s) => {
        const x = G.imagesets[s];
        if (x && x.file && x.size) sets[s] = { size: x.size, columns: x.columns, rows: x.rows, url: "/img/" + s + ".png" };
    });
    const names = { version: versions[0], items: pick(G.items), monsters: pick(G.monsters), maps: pick(G.maps), icons: { skins: skins, kinds: kinds, positions: positions, sets: sets } };
    const files = Object.fromEntries(Object.keys(G.imagesets || {}).filter((s) => G.imagesets[s].file).map((s) => [s, G.imagesets[s].file]));
    // Monster sheets (G.sprites) as "m_<sheet>": a different name space than the item sheets.
    Object.keys(G.sprites || {}).forEach((s) => { if (G.sprites[s] && G.sprites[s].file) files["m_" + s] = G.sprites[s].file; });
    namesCache = { dir: dir, version: versions[0], names: names, files: files, monsters: monsterList(G), G: G };
    return names;
}

// Every monster for the Monsters page (player request 2026-11-30: the full list, the unreachable ones marked):
// name and key (several monsters share a name: Scorpion = scorpion / gscorpion / xscorpion), HP, XP, attack, the maps
// it spawns on, whether we can reach it (a spawn on a map that is neither an instance nor hidden by the game), and its
// picture as the game cuts it (html.js precompute_image_positions: a sheet has columns x rows monsters of 3 x 4 frames;
// the middle frame of the first row faces us).
export function monsterList(G) {
    const spawns = {};
    Object.keys(G.maps || {}).forEach((m) => {
        ((G.maps[m] && G.maps[m].monsters) || []).forEach((x) => { if (x && x.type) (spawns[x.type] = spawns[x.type] || []).push(m); });
    });
    const where = {};
    Object.keys(G.sprites || {}).forEach((s) => {
        const d = G.sprites[s];
        if (!d || !d.matrix || !d.file || d.skip) return;
        const t = d.type;
        if (t && t !== "full" && t !== "animation") return; // characters, armor, cosmetics: not monsters
        const img = (G.images || {})[d.file.split("?")[0]] || {};
        const W = img.width || d.width, H = img.height || d.height;
        if (!W || !H) return;
        const colsPer = 3, rowsPer = t === "animation" ? 1 : 4;
        d.matrix.forEach((row, i) => row.forEach((n, j) => {
            if (!n || where[n]) return;
            const fw = W / (d.columns * colsPer), fh = H / (d.rows * rowsPer);
            // cut to the monster's own size like html.js sprite_image: G.dimensions [w, h, x shift], bottom-aligned, centred
            const dim = (G.dimensions || {})[n] || null;
            const w = dim ? dim[0] : fw, h = dim ? dim[1] : fh, dx = dim ? dim[2] || 0 : 0;
            where[n] = { sheet: "m_" + s, W: W, H: H, x: j * W / d.columns + dx + fw + (fw - w) / 2, y: i * H / d.rows + fh - h, w: w, h: h };
        }));
    });
    const out = {};
    Object.keys(G.monsters || {}).forEach((k) => {
        const m = G.monsters[k] || {};
        const all = Array.from(new Set(spawns[k] || []));
        const maps = all.filter((x) => G.maps[x] && !G.maps[x].instance && !G.maps[x].ignore);
        let reach = "ok";
        if (!maps.length) reach = /^cave_/.test(k) ? "Cave of Many Dreams only" : all.length ? "only in an instance or a hidden map (" + all.join(", ") + ")" : "spawns on no map (event, boss or special)";
        out[k] = { name: m.name || k, hp: m.hp || null, xp: m.xp || null, attack: m.attack || null, maps: maps, reach: reach, sprite: where[m.skin || k] || null };
    });
    return out;
}
export function gameMonsters(dir) { gameNames(dir); return (namesCache && namesCache.monsters) || {}; }

// The leader's team model (bot/caracal/live-model.js, phase E): live/team-model.json, every 60 s.
export function readModel(dir) {
    try { return JSON.parse(readFileSync(path.join(dir, "live", "team-model.json"), "utf8")); } catch (e) { return { at: null, monsters: {} }; }
}
// Where one item drops (drops.mjs, the bot's own drop arithmetic), with the model's kills per hour.
export function itemInfo(dir, name) {
    gameNames(dir);
    const G = namesCache && namesCache.G;
    if (!G || !G.items || !G.items[name]) return null;
    const model = readModel(dir);
    return { item: name, name: G.items[name].name || name, modelAt: model.at, sources: itemSources(G, name, namesCache.monsters, model, steer.repoConfig()) };
}

// A sprite sheet of the game (/img/<set>.png): fetched once from adventure.land into <caracAL>/web-cache, then served
// from there. Only the sheets the game data names (G.imagesets) - no other address can be asked for.
export async function spriteSheet(dir, set) {
    gameNames(dir);
    const file = namesCache && namesCache.files[set];
    if (!file) return null;
    const cacheDir = path.join(dir, "web-cache");
    const local = path.join(cacheDir, namesCache.version + "-" + set + ".png");
    if (existsSync(local)) return readFileSync(local);
    const r = await fetch("https://adventure.land" + file);
    if (!r.ok) throw new Error("adventure.land answered " + r.status + " for " + set);
    const buf = Buffer.from(await r.arrayBuffer());
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(local, buf);
    return buf;
}

// The characters a gear `for` may name, with their classes (state files; the account's others with an unknown class).
export function gearChars(dir) {
    const out = {};
    const acc = steer.repoConfig().account || {};
    (acc.characters || []).concat(acc.merchant ? [acc.merchant] : []).forEach((n) => { out[n] = null; });
    readLive(dir).forEach((c) => { if (c && c.name) out[c.name] = c.ctype || null; });
    return out;
}
export function gearCtx(dir) { gameNames(dir); return { G: namesCache && namesCache.G, chars: gearChars(dir) }; }
// What the Gear page shows (v1.240.75).
export function gearView(dir) {
    const cfg = steer.repoConfig(), gp = cfg.gearPlan || {};
    const ctx = gearCtx(dir), G = ctx.G;
    const store = readStore(dir) || {};
    const ls = store.bot_live_settings || { values: {} };
    const live = {};
    Object.keys(ls.values || {}).forEach((k) => { if (/^gearPlan\./.test(k)) live[k] = ls.values[k]; });
    const slots = {};
    Object.keys((gp.ladders && gp.ladders.slots) || {}).forEach((s) => { const k = "gearPlan.ladders.slots." + s; slots[s] = k in live ? live[k] : gp.ladders.slots[s]; });
    const sets = "gearPlan.swapSets" in live ? live["gearPlan.swapSets"] : (gp.swapSets || []);
    const eff = { groups: gp.groups, ladders: { slots: slots }, swapSets: sets };
    const items = {};
    // Per item: its type, highest level and the ladder slots it fits - by the bot's own rule (gear/ladders.js fitsSlot,
    // v1.240.103: the page and this file had copies of it).
    if (G) Object.keys(G.items).forEach((k) => {
        const d = G.items[k];
        if (!d || d.ignore) return;
        const fits = steer.lad.SLOTS.filter((s) => steer.lad.fitsSlot(d, s));
        if (fits.length) items[k] = [d.type, steer.lad.reachable(d), fits];
    });
    // Which "for" names each class and character matches (classes, groups, its name) - the bot's gear/ladders.js matches,
    // so the page picks the same entries as the bot (v1.240.103: it had its own copy of the group rule).
    const plan = { groups: gp.groups || {} };
    const tokens = (ctype, name) => [ctype, name].filter(Boolean).concat(Object.keys(plan.groups).filter((g) => steer.lad.matches(plan, g, ctype, name)));
    const match = { classes: {}, chars: {} };
    if (G) Object.keys(G.classes || {}).forEach((c) => { match.classes[c] = tokens(c, null); });
    Object.keys(ctx.chars || {}).forEach((n) => { match.chars[n] = tokens(ctx.chars[n], n); });
    const now = Date.now(), removed = {};
    Object.keys(ls.removed || {}).forEach((n) => { if (steer.liveSettings.recentlyRemoved(ls, n, now)) removed[n] = ls.removed[n]; });
    return {
        config: { slots: (gp.ladders && gp.ladders.slots) || {}, swapSets: gp.swapSets || [] },
        live: live, slots: slots, swapSets: sets, groups: gp.groups || {}, order: steer.lad.SLOTS, match: match, removedMs: steer.liveSettings.REMOVED_MS,
        weaponsOn: ("gearPlan.ladders.weapons" in (ls.values || {})) ? ls.values["gearPlan.ladders.weapons"] !== false : !(gp.ladders && gp.ladders.weapons === false),
        rules: steer.swapSets.RULES, hints: steer.swapSets.hints(eff, ctx.chars),
        problems: G ? steer.lad.checkLadders(eff, G, null, { chars: ctx.chars }).concat(steer.swapSets.checkSwapSets(eff, G, null, { chars: ctx.chars })) : ["no game data"],
        mainStats: G ? Object.fromEntries(Object.keys(G.classes).map((c) => [c, G.classes[c].main_stat || ""])) : {},
        characters: readLive(dir).filter((c) => c.ctype && c.ctype !== "merchant").map((c) => ({ name: c.name, ctype: c.ctype, level: c.level, slots: c.slots || {}, items: (c.items || []).filter(Boolean) })),
        chars: ctx.chars, items: items, removed: removed,
    };
}

