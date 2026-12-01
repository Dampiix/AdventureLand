#!/usr/bin/env node
// =====================================================================
// Build docs/gear-guide/gear-plan.html (and .pdf via Edge headless) from the gear plan in bot/config.js
// (config.gearPlan: the ladders, the class weapon modes, carried / bonus pieces, decisions) - the same block the bot
// works from - in the layout of the gear plan v2 draft: one page per class, one row per slot, the ladder left to right.
// Item names, icons and where an item comes from (NPC shop, craft, box, drop) come from the live game data; with
// --account <name> (its ADVENTURELAND_TOKEN_<NAME>) what each character wears now is read live (the "worn +X" marks).
//
//   node scripts/gear-plan-guide.mjs --account viz   # HTML + PDF, worn gear read live
//   node scripts/gear-plan-guide.mjs --no-pdf        # HTML only, no worn gear
//   node scripts/gear-plan-guide.mjs --account viz --plan docs/gear-guide/gear-plan-next.json
//       # the planned ladders over the current ones -> docs/gear-guide/gear-plan-v2.html / .pdf (gear plan v2: current +
//       # planned; new rungs "planned", rungs it leaves out "dropped")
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
// bot/config.js is a CODE module (module.exports = {...}) - load it like the game does.
const cfgModule = { exports: {} };
// It requires its defaults files (stage 7b): give it a require relative to bot/.
new Function("module", "exports", "require", await readFile(path.join(root, "bot", "config.js"), "utf8"))(cfgModule, cfgModule.exports, createRequire(path.join(root, "bot", "config.js")));
const config = cfgModule.exports;
const plan = config.gearPlan;
const lad = createRequire(path.join(root, "bot", "gear", "ladders.js"))(path.join(root, "bot", "gear", "ladders.js"));
const swapEntries = createRequire(path.join(root, "bot", "gear", "swap-sets.js"))(path.join(root, "bot", "gear", "swap-sets.js")).allEntries;
const chart = JSON.parse(await readFile(path.join(dir, "gear-guide-data.json"), "utf8")); // matched community chart
// --plan <json>: planned ladders { title, about, notes, ladders: { class: { slot: [[item, max, stop?], ...] } } } over the
// config's; the output is gear-plan-v2 (current + planned).
const planAt = argv.indexOf("--plan");
const next = planAt >= 0 ? JSON.parse(await readFile(path.resolve(root, argv[planAt + 1]), "utf8")) : null;
const OUT = next ? "gear-plan-v2" : "gear-plan";

// ---- game data and item sprites --------------------------------------------
const BASE = "https://adventure.land";
const dataJs = await (await fetch(BASE + "/data.js")).text();
const G = JSON.parse(dataJs.slice(dataJs.indexOf("{"), dataJs.lastIndexOf("}") + 1));
const sets = { ...G.imagesets, "": G.imagesets.pack_20 };
const sheetData = {};
async function sheet(set) {
    if (!sheetData[set]) {
        const buf = Buffer.from(await (await fetch(BASE + sets[set].file)).arrayBuffer());
        sheetData[set] = "data:image/png;base64," + buf.toString("base64");
    }
    return sheetData[set];
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const CLASSES = ["warrior", "priest", "ranger", "mage", "rogue", "paladin"];
const COLOR = { warrior: "#c9a27e", ranger: "#9ccc65", priest: "#e8e8e8", rogue: "#f5d742", mage: "#5bc0eb", paladin: "#f06292" };
const mainStat = (cls) => G.classes[cls].main_stat;
const missing = new Set();
const usedSets = new Set();
if (G.items.ololipop) G.items.ololipop.name = "Lolipop Mace (orange)";
if (G.items.glolipop) G.items.glolipop.name = "Lolipop Mace (green)";
const title = (name) => (G.items[name] ? G.items[name].name : (missing.add(name), name));
function icon(name, size = 24) {
    const d = G.items[name];
    const p = d && G.positions[d.skin || name];
    if (!p) { missing.add(name); return `<div class="ic miss" style="width:${size}px;height:${size}px">?</div>`; }
    const set = p[0] || "";
    usedSets.add(set);
    const st = sets[set];
    return `<div class="ic" style="width:${size}px;height:${size}px;background-image:var(--s-${set || "pack_20"});background-size:${st.columns * size}px ${st.rows * size}px;background-position:-${p[1] * size}px -${p[2] * size}px"></div>`;
}
function forClasses(f) {
    if (!f) return CLASSES;
    return [...new Set((Array.isArray(f) ? f : [f]).flatMap((x) => plan.groups[x] || [x]))];
}

// ---- where an item comes from (game data) -----------------------------------
const npcSold = new Set();
Object.values(G.npcs || {}).forEach((n) => (Array.isArray(n.items) ? n.items : []).forEach((i) => i && npcSold.add(i)));
const boxOf = {}; // item -> the box / exchange item that gives it
Object.keys(G.drops || {}).forEach((src) => {
    // Items that give a short list (boxes, leather -> cape); "A Glitch" gives nearly everything (509 entries).
    if (!G.items[src] || !Array.isArray(G.drops[src]) || G.drops[src].length > 60) return;
    G.drops[src].forEach((d) => { if (d && typeof d[1] === "string" && G.items[d[1]] && !boxOf[d[1]]) boxOf[d[1]] = src; });
});
// Token exchanges (G.tokens: Monster Tokens at Daisy, Fun Tokens ...): item -> "Monster Token ×7".
const tokenOf = {};
Object.keys(G.tokens || {}).forEach((tk) => Object.keys(G.tokens[tk] || {}).forEach((it) => {
    if (!tokenOf[it] && G.items[tk]) tokenOf[it] = G.items[tk].name + " ×" + G.tokens[tk][it];
}));
function source(name) {
    if (npcSold.has(name)) return "NPC shop";
    if (tokenOf[name]) return tokenOf[name];
    if (G.craft && G.craft[name]) return "craft" + ((plan.craftFromStock || []).includes(name) ? " from stock" : "");
    if (boxOf[name]) return "exchange: " + title(boxOf[name]);
    return "drop";
}

// ---- what the characters wear now (optional, live) ---------------------------
const accountAt = argv.indexOf("--account");
const account = accountAt >= 0 ? String(argv[accountAt + 1] || "").toLowerCase() : "";
const token = account ? process.env["ADVENTURELAND_TOKEN_" + account.toUpperCase()] : null;
const wornBy = {}; // class -> { name, slots: { slot: { name, level } } }
async function api(method, body) {
    const r = await fetch(BASE + "/mcp_api/" + method, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...body }) });
    return r.json();
}
if (token) {
    const names = (config.account && config.account.characters) || [];
    for (const n of names) {
        try {
            const r = await api("mainframe_get_character", { character: n });
            const pr = (r && r.profile) || {}; // the account API: profile.class, profile.equipment
            const eq = pr.equipment || null;
            const type = pr.class || null;
            if (eq && type && !wornBy[type]) wornBy[type] = { name: n, slots: eq };
        } catch (e) { /* no worn marks for this one */ }
    }
    console.log("worn gear read for", Object.keys(wornBy).map((k) => k + ":" + wornBy[k].name).join(", ") || "nobody");
}

// ---- one class page ------------------------------------------------------------
const SLOT_LABEL = { mainhand: "Main hand", helmet: "Helmet", chest: "Chest", pants: "Pants", shoes: "Shoes", gloves: "Gloves", cape: "Cape", earring: "Earrings ×2", ring: "Rings ×2", amulet: "Amulet", belt: "Belt", orb: "Orb", offhand: "Offhand" };
const SLOT_ORDER = ["mainhand", "orb", "helmet", "chest", "pants", "gloves", "shoes", "cape", "offhand", "ring", "earring", "amulet", "belt"];
// A box: kind "rung" | "stop" | "weapon" | "carried" | "found"; worn: "+3" or "+3 / +2".
function box(name, level, kind, how, worn) {
    const lv = level != null ? `<span class="lv">+${level}</span>` : "";
    const now = worn ? `<span class="now">worn ${esc(worn)}</span>` : "";
    return `<div class="st2 ${kind}"><div class="iw sm">${icon(name)}${lv}</div><div class="tx"><b>${esc(title(name))}${now}</b>${how ? `<span>${esc(how)}</span>` : ""}</div></div>`;
}
const arrow = `<div class="ar">→</div>`;
// What a character of this class wears in these character slots, by item name: "+8" or "+3 / +2".
function wornMark(cls, charSlots, name) {
    const w = wornBy[cls];
    if (!w) return null;
    const lv = charSlots.map((s) => w.slots[s]).filter((i) => i && i.name === name).map((i) => "+" + (i.level || 0));
    return lv.length ? lv.join(" / ") : null;
}
// Carried pieces of the class (its swap sets, gear/swap-sets.js; v1.240.75) for a ladder slot or a hand.
function carriedFor(cls, slot) {
    return swapEntries(plan).filter((w) => w.carry && forClasses(w.for).includes(cls) && (w.slot === slot ||
        (G.items[w.item] && lad.ladderSlotOf((SLOTS_BY_TYPE[G.items[w.item].type] || [""])[0]) === slot && w.slot !== "mainhand")));
}
const SLOTS_BY_TYPE = { weapon: ["mainhand"], shield: ["offhand"], source: ["offhand"], quiver: ["offhand"], misc_offhand: ["offhand"],
    helmet: ["helmet"], chest: ["chest"], pants: ["pants"], gloves: ["gloves"], shoes: ["shoes"], cape: ["cape"], amulet: ["amulet"],
    belt: ["belt"], orb: ["orb"], ring: ["ring1", "ring2"], earring: ["earring1", "earring2"] };
function carriedBoxes(cls, slot, charSlots) {
    return carriedFor(cls, slot).map((w) => box(String(w.item).replace("{stat}", mainStat(cls)), w.to, "carried",
        (w.count > 1 ? "carried ×" + w.count : "carried") + (w.how ? " · " + w.how : ""), wornMark(cls, charSlots, w.item)));
}
// A worn piece that is on no rung of the row: shown on the right.
function offLadder(cls, charSlots, names) {
    const w = wornBy[cls];
    if (!w) return [];
    return charSlots.map((s) => w.slots[s]).filter((i) => i && !names.includes(i.name))
        .map((i) => box(i.name, null, "found", "worn now, off the ladder", "+" + (i.level || 0)));
}
function classPage(cls) {
    const c = plan.classes[cls] || { modes: {} };
    const ladders = lad.laddersFor(plan, cls, mainStat(cls));
    const rows = [];
    const row = (label, left, right, cls2) => rows.push(`<tr${cls2 ? ` class="${cls2}"` : ""}><td class="sl">${label}</td><td><div class="ladder">${left}</div></td><td><div class="col">${right.join("") || '<span class="dash">–</span>'}</div></td></tr>`);
    // weapons: the class's modes (gearPlan.classes)
    const many = Object.keys(c.modes).length > 1;
    // Weapon ladders (v1.240.77): the main hand (and a dual-wield offhand) are ladder rows below; the first mode's list only
    // without them, the other modes (AoE) stay as a note of the swap sets.
    const weaponLadders = !!ladders.mainhand && !(plan.ladders && plan.ladders.weapons === false);
    for (const [mode, m] of Object.entries(c.modes)) {
        if (weaponLadders && mode === Object.keys(c.modes)[0]) continue;
        const name = mode === "aoe" ? "AoE (packs)" : many ? "Single target" : "Weapons";
        const hand = (list, hs) => (list || []).map((t) => box(t[0], t[1] == null ? null : t[1], t[2] === "found" ? "found" : "weapon",
            t[2] === "found" ? "when found" : t[2] === "craft" ? "craft" : source(t[0]), wornMark(cls, hs, t[0]))).join(arrow);
        const same = JSON.stringify(m.mainhand) === JSON.stringify(m.offhand);
        row(name + (same ? " (both hands)" : ""), hand(m.mainhand, same ? ["mainhand", "offhand"] : ["mainhand"]),
            mode === Object.keys(c.modes)[0] ? carriedBoxes(cls, "mainhand", ["mainhand"]).concat(offLadder(cls, ["mainhand"], [].concat(...Object.values(c.modes).map((x) => (x.mainhand || []).map((t) => t[0]))))) : [],
            mode === "aoe" ? "aoerow" : "");
        // the first mode's offhand is the offhand ladder when the class has one; other modes (AoE) keep their own row
        if (!same && (m.offhand || []).length && !(ladders.offhand && mode === Object.keys(c.modes)[0])) row(name === "Weapons" ? "Offhand" : "· offhand", hand(m.offhand, ["offhand"]),
            mode === Object.keys(c.modes)[0] ? carriedBoxes(cls, "offhand", ["offhand"]) : []);
        if (m.note) rows.push(`<tr class="noterow"><td></td><td colspan="2"><div class="snote">${esc(m.note)}</div></td></tr>`);
    }
    // armor, orb and jewelry: the ladders (with --plan: the planned ladder, new rungs marked, left-out rungs on the right)
    for (const s of SLOT_ORDER) {
        const l = ladders[s];
        if (!l) continue;
        const charSlots = lad.slotsOf(s);
        const planned = next && next.ladders && next.ladders[cls] && next.ladders[cls][s];
        const rungs = planned ? planned.map((r) => ({ name: String(r[0]).replace("{stat}", mainStat(cls)), level: r[1], stop: r[2] === true })) : l.rungs;
        const now = l.rungs.map((r) => r.name);
        const left = rungs.map((r) => {
            const isNew = planned && now.indexOf(r.name) === -1;
            const was = planned && l.rungs.find((x) => x.name === r.name);
            const changed = was && (was.level !== r.level || was.stop !== r.stop) ? " · was +" + was.level + (was.stop ? " stop" : "") : "";
            return box(r.name, r.level, isNew ? "plan" : r.stop ? "stop" : "rung", (isNew ? "planned · " : "") + source(r.name) + (r.stop ? " · stop" : "") + changed, wornMark(cls, charSlots, r.name));
        }).join(arrow);
        const dropped = planned ? l.rungs.filter((r) => !rungs.some((x) => x.name === r.name)).map((r) => box(r.name, r.level, "dropped", "dropped from the ladder", wornMark(cls, charSlots, r.name))) : [];
        row(SLOT_LABEL[s] || s, left, dropped.concat(carriedBoxes(cls, s, charSlots), offLadder(cls, charSlots, rungs.map((r) => r.name).concat(carriedFor(cls, s).map((w) => w.item)))), planned ? "planrow" : "");
    }
    // elixir (config.elixirs)
    const el = ((config.elixirs || {}).byClass || {})[cls];
    if (el) row("Elixir", box(el, null, "rung", "drunk all the time (config.elixirs)", wornMark(cls, ["elixir"], el)), []);
    const rules = (c.rules || []).map((t) => `<li>${esc(t)}</li>`).join("");
    const who = wornBy[cls] ? wornBy[cls].name : "";
    return `<section class="page cls2" style="--acc:${COLOR[cls]}">
    <div class="ttl"><h2>${cls[0].toUpperCase() + cls.slice(1)}</h2><span class="tag">${mainStat(cls).toUpperCase()}</span>${who ? `<span class="ours">${esc(who)}</span>` : ""}</div>
    <table class="rules r2"><tr><th></th><th>Ladder (left to right; the level is the rung's maximum)</th><th>Carried / worn off the ladder</th></tr>${rows.join("")}</table>
    ${rules ? `<ul class="ov sm">${rules}</ul>` : ""}</section>`;
}

// ---- cover and decisions ---------------------------------------------------------
const legend = `<div class="lg">
  <div><span class="sw2 rung"></span><b>Rung</b> on the ladder, up to its level</div>
  <div><span class="sw2 stop"></span><b>Stop</b> once worn, nothing before it comes back</div>
  <div><span class="sw2 weapon"></span><b>Weapon</b> the class's weapon list</div>
  <div><span class="sw2 carried"></span><b>Carried</b> luck swap sets, mode weapons</div>
  <div><span class="sw2 found"></span><b>Found</b> worn when we have it, never chased</div>
  ${next ? '<div><span class="sw2 plan"></span><b>Planned</b> new rung, not in the bot yet</div><div><span class="sw2 dropped"></span><b>Dropped</b> leaves the ladder</div>' : ""}
  <div><span class="now">worn +X</span> what the character wears now${token ? "" : " (not read: no --account)"}</div></div>`;
const dates = Object.keys(plan.decisions || {}).sort();
const latest = dates.slice(-1)[0];
const cover = `<section class="page cover"><h1>Gear Plan <span class="dr">${next ? "v2 · " + esc(next.title) : "v" + esc(plan.version)}</span></h1>
<p class="lead">${next ? esc(next.about) : esc(plan.about) + " Built from bot/config.js (gearPlan) - the bot works from exactly this: the ladders for armor, cape, orb and jewelry, the weapon lists for weapons."}</p>
${legend}
<div class="two"><div><h3>How the bot uses it</h3><ol class="pr sm">${plan.principles.map((p) => `<li>${esc(p)}</li>`).join("")}</ol></div>
<div>${next ? `<h3>Planned</h3><ol class="pr sm">${(next.notes || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ol>` : `<h3>Latest decisions (${esc(latest || "-")})</h3><ol class="pr sm">${((plan.decisions || {})[latest] || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ol>`}
<p class="sm2">All decisions: last page.</p></div></div>
<p class="src">Updated ${esc(plan.updated)} · bot v${esc(config.version)}${token ? " · worn gear read live " + new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC" : ""} · icons and names: Adventure Land game data v${G.version}</p></section>`;
const decisionsPage = dates.length ? `<section class="page cover"><h2>Decisions</h2><ul class="pr dec">${dates.slice().reverse().map((d) => `<li><b>${esc(d)}:</b> ${plan.decisions[d].map(esc).join(" · ")}</li>`).join("")}</ul></section>` : "";

const CSS_EXTRA = `
.st2 { display: flex; align-items: center; gap: 4px; background: #1b1e26; border: 1.5px solid #262a35; border-radius: 5px; padding: 1px 5px 1px 1px; min-height: 27px; max-width: 70mm; }
.iw.sm { width: 24px; height: 24px; }
.st2.rung { border-color: #4f9a5b; }
.st2.stop { border-color: #e0b44f; border-width: 2px; }
.st2.weapon { border-color: #5b8fd6; }
.st2.carried { border-color: #8a6bc9; border-style: dashed; }
.st2.found { border-color: #6b7488; border-style: dashed; }
.st2.plan { border-color: #ff9a3c; border-width: 2px; border-style: dashed; background: #241c12; }
.st2.dropped { border-color: #e05f5f; border-style: dashed; opacity: 0.75; }
.planrow .sl { color: #ff9a3c; }
.sw2.plan { border-color: #ff9a3c; border-style: dashed; } .sw2.dropped { border-color: #e05f5f; border-style: dashed; }
.st2 .tx b { font-size: 9.5px; line-height: 1.15; }
.st2 .tx span { font-size: 8px; line-height: 1.15; }
.now { display: inline-block !important; margin-left: 4px; vertical-align: 1px; font-size: 8px !important; font-weight: 700; color: #14161c !important; background: #7fd3ff; border-radius: 3px; padding: 0 4px; margin-top: 1px; line-height: 12px !important; }
.cls2 .ttl { margin-bottom: 4px; }
table.r2 th:first-child { width: 78px; }
table.r2 th:nth-child(2) { width: 72%; }
table.r2 { border-spacing: 0 2px; }
table.r2 td { padding: 1px 5px; }
.aoerow td { background: #171b24 !important; }
.noterow td { padding-top: 0 !important; }
.cls2 { padding: 5mm 10mm; }
.cls2 .ladder { gap: 3px; flex-wrap: wrap; }
.cls2 .col { display: flex; flex-direction: column; gap: 2px; }
.cls2 .ar { font-size: 12px; }
.r2 .sl { font-size: 10.5px; }
.lg { display: flex; flex-wrap: wrap; gap: 8px 18px; margin: 10px 0 4px; font-size: 11.5px; color: #cfd4de; align-items: center; }
.lg > div { display: flex; align-items: center; gap: 6px; }
.sw2 { display: inline-block; width: 22px; height: 14px; border-radius: 3px; border: 2px solid; background: #1b1e26; }
.sw2.rung { border-color: #4f9a5b; } .sw2.stop { border-color: #e0b44f; } .sw2.weapon { border-color: #5b8fd6; }
.sw2.carried { border-color: #8a6bc9; border-style: dashed; } .sw2.found { border-color: #6b7488; border-style: dashed; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; }
.pr.sm { font-size: 10.5px; line-height: 1.35; }
.pr.sm li { margin-bottom: 2px; }
.sm2 { font-size: 10px; color: #9aa3b5; }
.ov.sm { font-size: 10px; margin-top: 6px; color: #cfd4de; }
.snote { font-size: 8px; color: #9aa3b5; margin-top: 1px; }
`;

const body = [cover, ...CLASSES.map(classPage), decisionsPage].join("\n");
for (const s of usedSets) await sheet(s);
const css = await readFile(path.join(dir, "gear-plan.css"), "utf8");
const vars = `:root{${[...usedSets].map((s) => `--s-${s || "pack_20"}:url(${sheetData[s]})`).join(";")}}`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${next ? "Gear Plan v2" : "Gear Plan"}</title><style>${css}\n${CSS_EXTRA}\n${vars}</style></head><body>${body}</body></html>`;
const htmlPath = path.join(dir, OUT + ".html");
await writeFile(htmlPath, html);
console.log("wrote", htmlPath, html.length);
if (missing.size) console.log("MISSING items:", [...missing].join(", "));
// the community chart's swapouts are no longer shown (the ladders decide); kept as source data
void chart;

const browsers = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"];
const browser = browsers.find((b) => existsSync(b));
if (browser && !argv.includes("--no-pdf")) {
    const profile = path.join(os.tmpdir(), "gear-plan-pdf-profile");
    await mkdir(profile, { recursive: true });
    const pdfPath = path.join(dir, OUT + ".pdf");
    execFileSync(browser, ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + profile, "--no-pdf-header-footer", "--print-to-pdf=" + pdfPath, pathToFileURL(htmlPath).href], { stdio: "ignore" });
    console.log("wrote", pdfPath);
}
