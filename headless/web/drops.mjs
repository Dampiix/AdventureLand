// =====================================================================
// Where an item drops (docs/headless/WEBAPP.md phase E, 2026-11-30) - the same arithmetic as the bot's drop module
// (bot/farming/drops.js tableShare / chainShare / entryShare / dropRates / mapDropRates), so the Items page shows the
// chances the bot itself works with: copies of the item per kill, directly or through tables, chests, boxes and exchange
// chains (40 Leather -> a cape, Raw Emerald -> Armor Box -> Rugged Helmet), from each monster's own table and from the
// map-wide drops of the maps it lives on.
// =====================================================================

export function createDropMath(G) {
    const memo = {};
    function tableShare(table, to, depth) {
        if (!Array.isArray(table) || depth > 3) return 0;
        const total = table.reduce((s, d) => s + (d && d[0] > 0 ? d[0] : 0), 0);
        if (!(total > 0)) return 0;
        let p = 0;
        table.forEach((d) => {
            if (!d || !(d[0] > 0)) return;
            const w = d[0] / total;
            if (d[1] === "open") p += w * tableShare(G.drops[d[2]], to, depth + 1);
            else p += w * (typeof d[2] === "number" ? d[2] : 1) * chainShare(d[1], to, depth + 1);
        });
        return p;
    }
    function chainShare(from, to, depth) {
        if (from === to) return 1;
        depth = depth || 0;
        if (depth > 3) return 0;
        const k = from + ">" + to + ">" + depth;
        if (k in memo) return memo[k];
        const def = G.items[from];
        const v = def && def.e && Array.isArray(G.drops && G.drops[from]) ? tableShare(G.drops[from], to, depth) / def.e : 0;
        memo[k] = v;
        return v;
    }
    function entryShare(d, name) {
        if (!Array.isArray(d) || !(d[0] > 0)) return 0;
        return d[0] * (d[1] === "open" ? tableShare(G.drops[d[2]], name, 1) : (typeof d[2] === "number" ? d[2] : 1) * chainShare(d[1], name));
    }
    // { monster: copies per kill } - its own table plus the map-wide drops of every map it spawns on (the best map)
    function sources(name) {
        const out = {};
        const monsters = (G.drops && G.drops.monsters) || {};
        Object.keys(monsters).forEach((m) => {
            (monsters[m] || []).forEach((d) => { const r = entryShare(d, name); if (r > 0) out[m] = { own: (out[m] ? out[m].own : 0) + r, map: 0, mapName: null }; });
        });
        const maps = (G.drops && G.drops.maps) || {};
        Object.keys(maps).forEach((map) => {
            let r = 0;
            (maps[map] || []).forEach((d) => { r += entryShare(d, name); });
            if (!(r > 0)) return;
            ((G.maps[map] && G.maps[map].monsters) || []).forEach((p) => {
                if (!p || !p.type) return;
                const o = out[p.type] || (out[p.type] = { own: 0, map: 0, mapName: null });
                if (r > o.map) { o.map = r; o.mapName = map; }
            });
        });
        return out;
    }
    return { sources: sources, entryShare: entryShare };
}

// The Items page's answer for one item: every source with its chance per kill, reachable or not, and - from the leader's
// team model - kills per hour and the hours per copy; the best reachable sources first.
// A boss (the bot's drops.js isBoss: events.search, respawn over 200 s, cooperative) is no farm source: the events fight it
// (v1.240.102 - "Farm this item" could set one as the farm target).
function isBoss(G, m, cfg) {
    const d = G.monsters[m];
    return !!d && ((((cfg || {}).events || {}).search || []).includes(m) || d.respawn > 200 || !!d.cooperative);
}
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
