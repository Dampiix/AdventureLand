// Test for v1.240.52 (2026-11-29): diesSoon counts a "1hp" monster's hits as 1 damage each - the mage swapped its luck
// gear on and off every 3 s at the Snowman (1,200 HP, 1 damage per hit) because one mage hit "killed" it.
// Run: node scripts/test-one-hp.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.G = { monsters: { snowman: { hp: 1200, "1hp": true }, bee: { hp: 600 } }, skills: {}, classes: {}, items: {} };
globalThis.character = { name: "VizMage", id: "VizMage" };
globalThis.parent = { entities: {} };
const tgt = {};
const team = [{ name: "VizMage", attack: 1800, damage_type: "magical" }];
require(path.join(root, "bot", "safety", "live-safety.js"))(tgt, {
    config: JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js")))),
    util: { hitMultiplier: () => 1, combatStats: () => team[0], damageMultiplier: () => 1, log: () => {} },
    party: { memberNames: () => [], enabled: true }, teamStats: { teamStats: () => team },
});
const m = (mtype, hp) => ({ id: mtype + "1", mtype, hp, dead: false });
check(!tgt.diesSoon(m("snowman", 536), 1), "Snowman at 536 HP, a 1,800 hit: not dying (1 damage per hit)");
check(tgt.diesSoon(m("snowman", 1), 1) && tgt.diesSoon(m("snowman", 2), 2), "Snowman at 1 HP (or 2 HP, 2 hits): dying");
check(tgt.diesSoon(m("bee", 500), 1) && !tgt.diesSoon(m("bee", 2000), 1), "a normal monster: by our hit as before");
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
