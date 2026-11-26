#!/usr/bin/env node
// =====================================================================
// Armor tier list per class (player request 2026-11-26): every helmet, chest, pants, gloves and shoes piece of the
// game, one at a time, against the class's shop piece +8 (the baseline every character starts from) - with the gear
// evaluation of the bot (bot/gear/gear-evaluation.js: damage per second, the priest healing per second, no target).
// Set bonuses are left out (single pieces only, player decision). Monster achievements and buffs too: the characters are
// computed from their gear alone. The rest of each character's gear (weapons, jewelry) is what it wears now (API).
// Item stats: the game's own calculate_item_properties (adventure.land/js/old_common_functions.js) and data.js.
// Output: docs/gear-guide/gear-tierlist.html and .pdf.
//
//   node scripts/gear-tierlist.mjs --account viz            # warrior, priest, mage (the account's characters)
//   node scripts/gear-tierlist.mjs --account viz --no-pdf
// =====================================================================

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "docs", "gear-guide");
const argv = process.argv.slice(2);
const req = createRequire(path.join(root, "bot", "gear", "x.js"));
const createGearEvaluation = req("./gear-evaluation.js");
const { damageMultiplier } = req("../lib/combat-math.js");
const cfgModule = { exports: {} };
new Function("module", "exports", "require", await readFile(path.join(root, "bot", "config.js"), "utf8"))(cfgModule, cfgModule.exports, createRequire(path.join(root, "bot", "config.js")));
const config = cfgModule.exports;

// ---- game data, the game's item math, sprites ---------------------------------------------------
const BASE = "https://adventure.land";
const dataJs = await (await fetch(BASE + "/data.js")).text();
const G = JSON.parse(dataJs.slice(dataJs.indexOf("{"), dataJs.lastIndexOf("}") + 1));
globalThis.G = G;
const cipSrc = await (await fetch(BASE + "/js/old_common_functions.js")).text();
const cip = new Function(cipSrc + "\nreturn calculate_item_properties;")();
const sets = { ...G.imagesets, "": G.imagesets.pack_20 };
const sheetData = {};
async function sheet(set) {
    if (!sheetData[set]) sheetData[set] = "data:image/png;base64," + Buffer.from(await (await fetch(BASE + sets[set].file)).arrayBuffer()).toString("base64");
    return sheetData[set];
}
const usedSets = new Set();
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
function icon(name, size = 22) {
    const d = G.items[name];
    const p = d && G.positions[d.skin || name];
    if (!p) return `<div class="ic miss" style="width:${size}px;height:${size}px">?</div>`;
    const set = p[0] || "";
    usedSets.add(set);
    const st = sets[set];
    return `<div class="ic" style="width:${size}px;height:${size}px;background-image:var(--s-${set || "pack_20"});background-size:${st.columns * size}px ${st.rows * size}px;background-position:-${p[1] * size}px -${p[2] * size}px"></div>`;
}
// Where it comes from: NPC shop, craft, an exchange item with a short table, else a drop.
const npcSold = new Set();
Object.values(G.npcs || {}).forEach((n) => (Array.isArray(n.items) ? n.items : []).forEach((i) => i && npcSold.add(i)));
const boxOf = {};
Object.keys(G.drops || {}).forEach((src) => {
    if (!G.items[src] || !Array.isArray(G.drops[src]) || G.drops[src].length > 60) return;
    G.drops[src].forEach((d) => { if (d && typeof d[1] === "string" && G.items[d[1]] && !boxOf[d[1]]) boxOf[d[1]] = src; });
});
const tokenOf = {};
Object.keys(G.tokens || {}).forEach((tk) => Object.keys(G.tokens[tk] || {}).forEach((it) => { if (!tokenOf[it] && G.items[tk]) tokenOf[it] = G.items[tk].name + " ×" + G.tokens[tk][it]; }));
const source = (n) => npcSold.has(n) ? "shop" : tokenOf[n] ? tokenOf[n] : G.items[n].cash ? "shells (cash shop)" : G.craft && G.craft[n] ? "craft" : boxOf[n] ? G.items[boxOf[n]].name : "drop";
// The item's grade at a level: 0 normal, 1 high, 2 rare, 3 legendary (scroll / risk class).
const GRADE = ["", "high", "rare", "legend"];
function grade(name, level) {
    const g = (G.items[name] && G.items[name].grades) || [];
    let out = 0;
    g.forEach((x, i) => { if (level >= x) out = i + 1; });
    return Math.min(out, 3);
}

// ---- the evaluation: set bonuses off (single pieces) ----------------------------------------------
const Gx = Object.assign({}, G, { sets: {} });
const ev = createGearEvaluation({ G: Gx, damageMultiplier, itemProps: (it, c) => cip(it, { class: c }) });

// ---- the characters ---------------------------------------------------------------------------------
const accountAt = argv.indexOf("--account");
const account = accountAt >= 0 ? String(argv[accountAt + 1] || "").toLowerCase() : "";
const token = account ? process.env["ADVENTURELAND_TOKEN_" + account.toUpperCase()] : null;
if (!token) { console.error("needs --account <name> and its ADVENTURELAND_TOKEN_<NAME> (the characters' gear)"); process.exit(1); }
async function api(method, body) {
    return (await fetch(BASE + "/mcp_api/" + method, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...body }) })).json();
}
const chars = {};
for (const n of ((config.account && config.account.characters) || [])) {
    const p = ((await api("mainframe_get_character", { character: n })) || {}).profile;
    if (p && p.class && !chars[p.class]) chars[p.class] = { name: n, level: p.level, eq: p.equipment || {} };
}
const ONLY = ["warrior", "priest", "mage"]; // the three we play (player request)
const SLOTS = { helmet: "helmet", chest: "coat", pants: "pants", gloves: "gloves", shoes: "shoes" };
const LEVELS = [0, 7, 8, 10];
const LABEL = { helmet: "Helmet", chest: "Chest", pants: "Pants", gloves: "Gloves", shoes: "Shoes" };
// Per class: the slots compared and their baseline - armor: the shop piece +8 with the main stat; main hand: the first
// weapon of the class's list (gearPlan.classes ... single) at +8; offhand: the first offhand of that list (the warrior's
// second blade, the casters' Book of Knowledge) at its listed level. Weapons since 2026-11-27 (single target only).
function specFor(cls) {
    const c = G.classes[cls], main = c.main_stat;
    const single = (((config.gearPlan.classes || {})[cls] || {}).modes || {}).single || {};
    const out = Object.keys(SLOTS).map((s) => ({ slot: s, label: LABEL[s], base: { name: SLOTS[s], level: 8, stat_type: main }, match: (d) => d.type === s }));
    const mh = (single.mainhand || [])[0];
    if (mh) out.push({ slot: "mainhand", label: "Main hand", base: { name: mh[0], level: mh[1] == null ? 8 : mh[1] },
        match: (d) => d.type === "weapon" && !!((c.mainhand || {})[d.wtype] || (c.doublehand || {})[d.wtype]) });
    const oh = (single.offhand || [])[0];
    if (oh) out.push({ slot: "offhand", label: "Offhand", base: { name: oh[0], level: oh[1] == null ? 8 : oh[1] },
        match: (d) => d.type !== "weapon" || !(c.doublehand || {})[d.wtype] ? !!((c.offhand || {})[d.wtype] || (c.offhand || {})[d.type]) : false });
    return out;
}

function profileFor(cls) {
    const c = chars[cls];
    const main = G.classes[cls].main_stat;
    const slots = {};
    Object.keys(c.eq).forEach((s) => { const i = c.eq[s]; if (i && i.name && s.indexOf("trade") !== 0) slots[s] = { name: i.name, level: i.level || 0, stat_type: i.stat_type || undefined }; });
    specFor(cls).forEach((x) => { slots[x.slot] = Object.assign({}, x.base); }); // the baseline: shop +8 armor, the class's base weapons
    const raw = ev.rawStats(cls, c.level, slots), d = ev.derive(cls, c.level, raw);
    const stats = { str: d.str, int: d.int, dex: d.dex, vit: d.vit, for: raw.for, attack: d.attack, frequency: d.frequency, crit: d.crit,
        critdamage: d.critdamage, apiercing: d.apiercing, rpiercing: d.rpiercing, armor: d.armor, resistance: d.resistance, max_hp: d.max_hp, max_mp: d.max_mp };
    return ev.profile({ ctype: cls, level: c.level, slots, stats, s: {} });
}

function tiers(cls) {
    const p = profileFor(cls);
    const main = G.classes[cls].main_stat;
    const base = ev.value(p, p.slots).dps;
    const out = {};
    specFor(cls).forEach((spec) => {
        const slot = spec.slot;
        const rows = [];
        Object.keys(G.items).forEach((name) => {
            const def = G.items[name];
            if (!spec.match(def) || (def.class && !def.class.includes(cls)) || def.ignore) return;
            const maxL = def.upgrade ? 12 : def.compound ? 7 : 0;
            const at = (l) => {
                const it = { name, level: l, stat_type: def.stat ? main : undefined };
                const s = Object.assign({}, p.slots); s[slot] = it;
                const v = ev.value(p, s);
                return { pct: (v.dps / base - 1) * 100, armor: v.armor - ev.value(p, p.slots).armor };
            };
            const lv = {};
            LEVELS.forEach((l) => { if (l <= maxL) lv[l] = at(l); });
            let beats = null;
            for (let l = 0; l <= Math.min(maxL, 10); l++) {
                const it = { name, level: l, stat_type: def.stat ? main : undefined };
                if (ev.compare(p, slot, it, p.slots[slot]) > 0) { beats = l; break; }
            }
            const best = lv[10] || lv[8] || lv[7] || lv[0];
            if (!best) return;
            rows.push({ name, lv, beats, maxL, best: best.pct, worn: (chars[cls].eq[slot] || {}).name === name ? "+" + (chars[cls].eq[slot].level || 0) : null });
        });
        rows.sort((a, b) => b.best - a.best);
        out[slot] = rows;
    });
    return out;
}

// ---- rendering ------------------------------------------------------------------------------------------
const COLOR = { warrior: "#c9a27e", priest: "#e8e8e8", mage: "#5bc0eb" };
const pct = (x) => (x > 0 ? "+" : "") + x.toFixed(2) + " %";
function cell(r, l) {
    const x = r.lv[l];
    if (!x) return `<td class="na">–</td>`;
    const g = grade(r.name, l);
    return `<td class="${x.pct > 0.05 ? "up" : x.pct < -0.05 ? "down" : "eq"}">${pct(x.pct)}${g ? `<span class="gr g${g}">${GRADE[g]}</span>` : ""}</td>`;
}
function page(cls) {
    const t = tiers(cls);
    const blocks = specFor(cls).map((spec) => {
        const slot = spec.slot;
        const rows = t[slot].filter((r) => r.best > -100).map((r) => `<tr${r.name === spec.base.name ? ' class="baserow"' : ""}>
          <td class="it">${icon(r.name)}<div><b>${esc(G.items[r.name].name)}</b>${r.worn ? `<span class="now">worn ${r.worn}</span>` : ""}<span class="orig">${esc(source(r.name))}${r.maxL === 0 ? " · no upgrade" : ""}</span></div></td>
          ${LEVELS.map((l) => cell(r, l)).join("")}<td class="bt">${r.beats != null ? "+" + r.beats : "–"}</td></tr>`).join("");
        return `<h3>${spec.label} <span class="bl">baseline: ${esc(G.items[spec.base.name].name)} +${spec.base.level}${spec.base.stat_type ? " " + spec.base.stat_type.toUpperCase() : ""}</span></h3>
        <table class="tl"><tr><th>Item</th>${LEVELS.map((l) => `<th>+${l}</th>`).join("")}<th>beats the baseline from</th></tr>${rows}</table>`;
    }).join("");
    const c = chars[cls];
    return `<section class="page tlp" style="--acc:${COLOR[cls]}"><div class="ttl"><h2>${cls[0].toUpperCase() + cls.slice(1)}</h2><span class="tag">${G.classes[cls].main_stat.toUpperCase()}</span>
      <span class="ours">${esc(c.name)} · level ${c.level} · ${cls === "priest" ? "healing" : "damage"} per second vs the shop piece +8</span></div>${blocks}</section>`;
}
const CSS_EXTRA = `
.tlp { padding: 5mm 9mm; height: auto; min-height: 210mm; overflow: visible; }
table.tl tr { break-inside: avoid; }
.tlp h3 { margin: 7px 0 2px; font-size: 12px; }
.tlp .bl { font-weight: 400; font-size: 9.5px; color: #9aa3b5; margin-left: 6px; text-transform: none; letter-spacing: 0; }
table.tl { width: 100%; border-collapse: collapse; font-size: 9px; }
table.tl th { text-align: right; font-size: 8.5px; color: #9aa3b5; padding: 1px 5px; font-weight: 600; }
table.tl th:first-child { text-align: left; }
table.tl td { padding: 1px 5px; text-align: right; border-top: 1px solid #22262f; white-space: nowrap; }
table.tl td.it { display: flex; align-items: center; gap: 5px; text-align: left; }
table.tl td.it b { font-size: 9.5px; }
table.tl td.it .orig { display: inline; margin-left: 6px; font-size: 8.5px; color: #8b93a5; font-weight: 400; }
table.tl td.up { color: #7fd38a; } table.tl td.down { color: #e07b7b; } table.tl td.eq { color: #cfd4de; } table.tl td.na { color: #555b68; }
table.tl td.bt { color: #e0b44f; font-weight: 700; }
.baserow td { background: #1d2230; }
.gr { display: inline-block; margin-left: 3px; font-size: 7px; padding: 0 3px; border-radius: 2px; color: #14161c; }
.gr.g1 { background: #7fd3ff; } .gr.g2 { background: #e0b44f; } .gr.g3 { background: #e07b7b; }
.now { display: inline-block; margin-left: 4px; font-size: 7.5px; font-weight: 700; color: #14161c; background: #7fd3ff; border-radius: 3px; padding: 0 3px; }
`;
const cover = `<section class="page cover"><h1>Gear tier list</h1>
<p class="lead">Every helmet, chest, pants, gloves and shoes piece, one at a time, against the class's shop piece +8 with its main stat - the baseline every character starts from. Weapons (single target): every main-hand weapon the class can hold against the first weapon of its list at +8, every offhand against its first offhand (two-handers leave the offhand empty; fire weapons count their burn). Measured with the bot's gear evaluation: damage per second (the priest: healing per second), no target, no zone bonus. Single pieces: set bonuses are left out. The rest of the gear (weapons, jewelry) is what our character wears now; monster achievements and buffs are not counted.</p>
<ul class="pr"><li><b>+0 / +7 / +8 / +10</b>: the piece at that level instead of the shop piece +8 - more (green) or less (red) per second. A tag shows the grade at that level (high / rare / legend: the scroll and risk class).</li>
<li><b>beats +8 shop from</b>: the first level at which the piece is better than the shop piece +8 (ties: armor, resistance, HP).</li>
<li>Not valued: luck, gold, XP, speed, MP and MP reduction, lifesteal, skills.</li></ul>
<p class="src">${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · bot v${esc(config.version)} · characters: ${ONLY.filter((c) => chars[c]).map((c) => chars[c].name + " " + chars[c].level).join(", ")} · Adventure Land game data v${G.version}</p></section>`;

const classes = ONLY.filter((c) => chars[c]);
const body = [cover, ...classes.map(page)].join("\n");
for (const s of usedSets) await sheet(s);
const css = await readFile(path.join(dir, "gear-plan.css"), "utf8");
const vars = `:root{${[...usedSets].map((s) => `--s-${s || "pack_20"}:url(${sheetData[s]})`).join(";")}}`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Gear tier list</title><style>${css}\n${CSS_EXTRA}\n${vars}</style></head><body>${body}</body></html>`;
const htmlPath = path.join(dir, "gear-tierlist.html");
await writeFile(htmlPath, html);
console.log("wrote", htmlPath, html.length);
// a plain summary for the console: per class and slot the pieces that beat the shop +8 at +8 (or as they are)
for (const cls of classes) {
    const t = tiers(cls);
    console.log("== " + cls);
    specFor(cls).forEach((spec) => {
        const slot = spec.slot;
        const good = t[slot].filter((r) => r.name !== spec.base.name && r.beats != null).slice(0, 8)
            .map((r) => G.items[r.name].name + " (from +" + r.beats + (r.lv[8] ? ", +8: " + pct(r.lv[8].pct) : r.lv[0] ? ", " + pct(r.lv[0].pct) : "") + ")");
        console.log("  " + slot.padEnd(7) + good.join("; "));
    });
}
const browsers = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"];
const browser = browsers.find((b) => existsSync(b));
if (browser && !argv.includes("--no-pdf")) {
    const profile = path.join(os.tmpdir(), "gear-plan-pdf-profile");
    await mkdir(profile, { recursive: true });
    const pdfPath = path.join(dir, "gear-tierlist.pdf");
    execFileSync(browser, ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + profile, "--no-pdf-header-footer", "--print-to-pdf=" + pdfPath, pathToFileURL(htmlPath).href], { stdio: "ignore" });
    console.log("wrote", pdfPath);
}
