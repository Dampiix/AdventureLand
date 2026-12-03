// Guard for v1.240.103 (repo review 2026-12-03): a skill module's own DEFAULTS (its fallback when built without options,
// e.g. in tests) must not disagree with the class defaults the bot really runs with (classes/<class>/defaults.js, filled
// into config.js) - every key both have must hold the same value.
// Run: node scripts/test-skill-defaults.cjs
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
globalThis.character = { name: "x" }; globalThis.get = () => null; globalThis.set = () => {};
const C = require(path.join(root, "bot", "config.js"));
// module -> the config block it is built from (priest.js, mage.js ... pass these)
const MAP = {
    "mage/blaster": "classes.mage.blaster", "mage/energize": "classes.mage", "mage/pickup-port": "classes.mage.pickupPort",
    "paladin/cleansing": "classes.paladin", "paladin/mana-shield": "classes.paladin.manaShield", "paladin/oath": "classes.paladin",
    "priest/absorb": "classes.priest.absorb", "priest/curse": "classes.priest", "priest/dark-blessing": "classes.priest.darkBlessing",
    "priest/heal": "classes.priest", "priest/luck-catch": "classes.priest.luckCatch", "priest/revive": "classes.priest",
    "ranger/sturdy-shots": "classes.ranger", "ranger/three-shot": "classes.ranger",
    "rogue/fanofknives": "classes.rogue", "rogue/stealth": "classes.rogue", "rogue/strikes": "classes.rogue", "rogue/swiftness": "classes.rogue",
};
const at = (o, p) => p.split(".").reduce((x, k) => x && x[k], o);
Object.keys(MAP).forEach((k) => {
    const src = fs.readFileSync(path.join(root, "bot", "classes", k + ".js"), "utf8");
    const m = src.match(/const DEFAULTS = (\{[\s\S]*?\n\});/);
    if (!m) { check(false, k + ": DEFAULTS not found"); return; }
    const D = (0, eval)("(" + m[1].replace(/\/\/[^\n]*/g, "") + ")");
    const c = at(C, MAP[k]) || {};
    const diff = Object.keys(D).filter((x) => x in c && JSON.stringify(D[x]) !== JSON.stringify(c[x]));
    check(!diff.length, k + ": its DEFAULTS agree with " + MAP[k] + (diff.length ? " - differ: " + diff.map((x) => x + " " + JSON.stringify(D[x]) + " vs " + JSON.stringify(c[x])).join(", ") : ""));
});
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
