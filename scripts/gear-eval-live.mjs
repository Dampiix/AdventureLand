// Live check of bot/gear/gear-evaluation.js against a running character (gear plan v3, step 1).
// Builds a snippet from the module itself (no copy that can drift), saves it to CODE slot 93; run it in the
// character's client with browser_code_eval: load_code(93). It writes its result to slot 92; read it with --read.
//   node scripts/gear-eval-live.mjs --account viz            # build + save the snippet
//   node scripts/gear-eval-live.mjs --account viz --read     # print the result table
// The snippet compares item pairs for the character's class (CASES below) against the reference target, and reports
// the profile residuals: frequencyAdd ~ 0 and a small attackAdd (monster achievements) mean the formulas match.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const accountAt = argv.indexOf("--account");
const account = accountAt >= 0 ? String(argv[accountAt + 1] || "").toLowerCase() : "";
const token = process.env[account ? "ADVENTURELAND_TOKEN_" + account.toUpperCase() : "ADVENTURELAND_TOKEN"];
if (!token) { console.error("token not set"); process.exit(1); }
const API = "https://adventure.land/mcp_api/";
async function call(method, body) {
    const res = await fetch(API + method, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...body }) });
    return res.json();
}

// [label, slot, A, B, target?] - items as [name, level, stat_type]. "obvious" ones must go to A.
const CASES = {
    mage: [
        ["obvious: INT orb +2 vs +0", "orb", ["orbofint", 2], ["orbofint", 0]],
        ["obvious: helmet +8 vs +6", "helmet", ["helmet", 8, "int"], ["helmet", 6, "int"]],
        ["obvious: INT earring +4 vs +3", "earring1", ["intearring", 4], ["intearring", 3]],
        ["obvious: INT amulet vs STR amulet (+3)", "amulet", ["intamulet", 3], ["stramulet", 3]],
        ["obvious: INT belt +3 vs +2", "belt", ["intbelt", 3], ["intbelt", 2]],
        ["obvious: fire staff +7 vs staff +7", "mainhand", ["firestaff", 7], ["staff", 7]],
        ["unclear: Loaded Die +0 vs INT orb +0", "orb", ["cave_loaded_die", 0], ["orbofint", 0]],
        ["unclear: Loaded Die +0 vs INT orb +3", "orb", ["cave_loaded_die", 0], ["orbofint", 3]],
        ["unclear: Loaded Die +2 vs INT orb +3", "orb", ["cave_loaded_die", 2], ["orbofint", 3]],
        ["unclear: Winged Boots +7 vs shoes +8", "shoes", ["wingedboots", 7, "int"], ["shoes", 8, "int"]],
        ["unclear: Wanderer cap +8 vs helmet +8", "helmet", ["wcap", 8, "int"], ["helmet", 8, "int"]],
        ["unclear: Staff of the Dead +7 vs fire staff +7", "mainhand", ["staffofthedead", 7], ["firestaff", 7]],
        ["unclear: Ring of Small Joys +2 vs INT ring +2", "ring2", ["ringsj", 2], ["intring", 2]],
        ["unclear: fire staff +8 vs fire staff +7 (grade step)", "mainhand", ["firestaff", 8], ["firestaff", 7]],
        ["burn: Staff of the Dead +8 vs fire staff +7", "mainhand", ["staffofthedead", 8], ["firestaff", 7]],
        ["burn: Staff of the Dead +7 vs fire staff +7 at gscorpion (desert x1.6)", "mainhand", ["staffofthedead", 7], ["firestaff", 7], "gscorpion"],
    ],
};

const RUNNER = `
const CASES = __CASES__;
const TARGET = null; // no target: the plan's default (player decision 2026-11-26)
function damageMultiplier(d) {
    const m = 1 - (Math.max(0, Math.min(100, d)) * 0.001 + Math.max(0, Math.min(100, d - 100)) * 0.001 +
        Math.max(0, Math.min(100, d - 200)) * 0.00095 + Math.max(0, Math.min(100, d - 300)) * 0.0009 +
        Math.max(0, Math.min(100, d - 400)) * 0.00082 + Math.max(0, Math.min(100, d - 500)) * 0.0007 +
        Math.max(0, Math.min(100, d - 600)) * 0.0006 + Math.max(0, Math.min(100, d - 700)) * 0.0005 +
        Math.max(0, d - 800) * 0.0004) + Math.max(0, Math.min(50, 0 - d)) * 0.001 +
        Math.max(0, Math.min(50, -50 - d)) * 0.00075 + Math.max(0, Math.min(50, -100 - d)) * 0.0005 + Math.max(0, -150 - d) * 0.00025;
    return Math.min(1.32, Math.max(0.05, m));
}
const out = { t: new Date().toISOString(), name: character.name };
try {
    const ev = createGearEvaluation({ G: G, damageMultiplier: damageMultiplier,
        itemProps: function (it, ctype) { return calculate_item_properties(it, { class: ctype, map: character.map }); } });
    const c = character, slots = {};
    Object.keys(c.slots).forEach(function (s) { const i = c.slots[s]; if (i && s.indexOf("trade") !== 0) slots[s] = { name: i.name, level: i.level || 0, stat_type: i.stat_type, p: i.p }; });
    const live = { ctype: c.ctype, level: c.level, map: c.map, slots: slots, s: c.s, stats: { str: c.str, int: c.int, dex: c.dex, vit: c.vit, for: c["for"],
        attack: c.attack, frequency: c.frequency, crit: c.crit, critdamage: c.critdamage, apiercing: c.apiercing, rpiercing: c.rpiercing,
        armor: c.armor, resistance: c.resistance, max_hp: c.max_hp, max_mp: c.max_mp } };
    const p = ev.profile(live);
    out.ctype = c.ctype; out.level = c.level;
    out.worn = Object.keys(slots).map(function (k) { return k + ":" + slots[k].name + "+" + slots[k].level; });
    out.live = live.stats; out.res = p.res;
    const back = ev.stats(p, p.slots);
    out.check = { attack: [c.attack, Math.round(back.attack)], frequency: [c.frequency, back.frequency], armor: [c.armor, back.armor], resistance: [c.resistance, back.resistance] };
    const I = function (a) { return { name: a[0], level: a[1], stat_type: a[2] }; };
    out.cases = (CASES[c.ctype] || []).map(function (k) {
        const a = I(k[2]), b = I(k[3]);
        const sa = Object.assign({}, p.slots); sa[k[1]] = a; const sb = Object.assign({}, p.slots); sb[k[1]] = b;
        const T = k[4] || TARGET;
        const va = ev.value(p, sa, T), vb = ev.value(p, sb, T), w = ev.compare(p, k[1], a, b, T);
        return { label: k[0], a: a.name + "+" + a.level, b: b.name + "+" + b.level, dpsA: Math.round(va.dps), dpsB: Math.round(vb.dps), burnA: Math.round(va.burnDps), burnB: Math.round(vb.burnDps),
            pct: Math.round((va.dps / vb.dps - 1) * 10000) / 100, armor: [Math.round(va.armor), Math.round(vb.armor)],
            res: [Math.round(va.resistance), Math.round(vb.resistance)], hp: [Math.round(va.max_hp), Math.round(vb.max_hp)],
            winner: w > 0 ? "A" : w < 0 ? "B" : "=" };
    });
} catch (e) { out.err = String((e && e.stack) || e).slice(0, 800); }
parent.api_call("save_code", { slot: 92, name: "scratch3", code: "// " + JSON.stringify(out), log: "0" });
`;

if (argv.includes("--read")) await read(); else await build();
async function read() {
    const r = await call("get_code", { slot: "92" });
    const o = JSON.parse(String(r.code.code).replace(/^\/\/ /, ""));
    if (o.err) { console.log(o.err); process.exitCode = 1; return; }
    console.log(o.t, o.name, o.ctype, o.level);
    console.log("worn:", o.worn.join(", "));
    console.log("residuals:", JSON.stringify(o.res));
    console.log("model vs live:", JSON.stringify(o.check));
    for (const k of o.cases) console.log([k.winner, k.label, k.a + " vs " + k.b, k.dpsA + " / " + k.dpsB, "burn " + k.burnA + "/" + k.burnB, (k.pct > 0 ? "+" : "") + k.pct + "%",
        "armor " + k.armor.join("/"), "res " + k.res.join("/"), "hp " + k.hp.join("/")].join(" | "));
}
async function build() {
const mod = await readFile(path.join(root, "bot", "gear", "gear-evaluation.js"), "utf8");
const snippet = "(function(){\nconst module = { exports: {} };\n" + mod + "\nconst createGearEvaluation = module.exports;\n" +
    RUNNER.replace("__CASES__", JSON.stringify(CASES)) + "\n})();\n";
const r = await call("save_code", { slot: "93", name: "scratchgear", code: snippet });
console.log(r.failed ? "save failed: " + JSON.stringify(r) : "saved slot 93 (" + snippet.length + " bytes) - run load_code(93) in the client");
}
