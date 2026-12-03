// =====================================================================
// farming/drop-math.js - where an item drops, as copies per kill: the one drop arithmetic (v1.240.103, repo review
// 2026-12-03: the bot's drop routes, its Monster Hunts and the web app's Items page each had their own copy, and the
// hunts' copy knew no exchange chains). Pure: the game data comes in, nothing is stored; every bundle may carry it.
//   createDropMath(G) -> {
//     chainShare(from, to)   chance that ONE unit of `from` ends up as `to`: exchange tables (an item with e: that many
//                            units per exchange) and "open" sub-tables, up to 3 steps, the shares multiplied (a Raw
//                            Emerald is an Armor Box at 19.2 %, an Armor Box a Rugged Helmet at 22.7 %); 1 for `to`
//                            itself, 0 without a way (v1.240.29)
//     entryShare(d, name)    one drop entry ([chance, item, quantity] or [chance, "open", table]) as copies per roll
//     dropRates(name)        { monster: copies per kill } from each monster's own table
//     mapDropRates(name)     { map: copies per kill } from the map-wide drops (G.drops.maps)
//     sources(name)          { monster: { own, map, mapName } } - its own table plus the best map it spawns on
//   }
// =====================================================================

function createDropMath(G) {
    const memo = {};
    function tableShare(table, to, depth) {
        if (!Array.isArray(table) || depth > 3) return 0;
        const total = table.reduce(function (s, d) { return s + (d && d[0] > 0 ? d[0] : 0); }, 0);
        if (!(total > 0)) return 0;
        let p = 0;
        table.forEach(function (d) {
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
    function ratesOf(tables, name) {
        const rates = {};
        Object.keys(tables || {}).forEach(function (k) {
            (tables[k] || []).forEach(function (d) {
                const r = entryShare(d, name);
                if (r > 0) rates[k] = (rates[k] || 0) + r;
            });
        });
        return rates;
    }
    function dropRates(name) { return ratesOf(G.drops && G.drops.monsters, name); }
    function mapDropRates(name) { return ratesOf(G.drops && G.drops.maps, name); }
    function sources(name) {
        const out = {};
        const own = dropRates(name);
        Object.keys(own).forEach(function (m) { out[m] = { own: own[m], map: 0, mapName: null }; });
        const maps = mapDropRates(name);
        Object.keys(maps).forEach(function (map) {
            ((G.maps[map] && G.maps[map].monsters) || []).forEach(function (p) {
                if (!p || !p.type) return;
                const o = out[p.type] || (out[p.type] = { own: 0, map: 0, mapName: null });
                if (maps[map] > o.map) { o.map = maps[map]; o.mapName = map; }
            });
        });
        return out;
    }
    return { chainShare: chainShare, entryShare: entryShare, dropRates: dropRates, mapDropRates: mapDropRates, sources: sources };
}

module.exports = createDropMath;
