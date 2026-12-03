// =====================================================================
// Where an item drops (docs/headless/WEBAPP.md phase E, 2026-11-30) - the bot's own drop arithmetic
// (bot/farming/drop-math.js, used here since v1.240.103), so the Items page shows the
// chances the bot itself works with: copies of the item per kill, directly or through tables, chests, boxes and exchange
// chains (40 Leather -> a cape, Raw Emerald -> Armor Box -> Rugged Helmet), from each monster's own table and from the
// map-wide drops of the maps it lives on.
// =====================================================================

import { createRequire } from "module";

// The bot's own drop arithmetic (bot/farming/drop-math.js, v1.240.103 - this file had a copy of it).
export const createDropMath = createRequire(import.meta.url)("../../bot/farming/drop-math.js");

// The Items page's answer for one item: every source with its chance per kill, reachable or not, and - from the leader's
// team model - kills per hour and the hours per copy; the best reachable sources first.
// A boss or a rare spawn is no farm source: the events fight it (v1.240.102 - "Farm this item" could set one as the farm
// target). The bot's own rule (bot/monsters/monsters.js isRareSpawn, v1.240.103).
const MONSTERS = createRequire(import.meta.url)("../../bot/monsters/monsters.js");
function isBoss(G, m, cfg) { return MONSTERS.isRareSpawn(m, cfg, G); }
export function itemSources(G, name, monsters, model, cfg) {
    const raw = createDropMath(G).sources(name);
    const list = Object.keys(raw).map((m) => {
        const r = raw[m], mon = monsters[m] || {}, md = model && model.monsters ? model.monsters[m] : null;
        const rate = r.own + r.map;
        const kills = md && md.killsPerHour ? md.killsPerHour : null;
        return {
            monster: m, name: mon.name || m, perKill: rate, own: r.own, mapWide: r.map, mapName: r.mapName,
            reach: isBoss(G, m, cfg) ? "a boss - the events fight it" : mon.reach || "unknown", safe: md ? md.ok : null, why: md ? md.why : null,
            killsPerHour: kills, hoursPerCopy: kills && rate > 0 ? 1 / (rate * kills) : null,
        };
    });
    const ok = (x) => x.reach === "ok";
    list.sort((a, b) => (ok(b) - ok(a)) || ((a.hoursPerCopy == null) - (b.hoursPerCopy == null)) || ((a.hoursPerCopy || 0) - (b.hoursPerCopy || 0)) || (b.perKill - a.perKill));
    return list;
}
