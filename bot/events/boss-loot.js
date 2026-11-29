// =====================================================================
// events/boss-loot.js - the journal of boss kill credits and their chests (v1.240.47, player request 2026-11-29).
// A cooperative boss (the Grinch, the Reindeer, the Snowman) rewards every contributor with a kill credit and a chest of
// its own; a global boss puts it where the contributor stands (server: issue_monster_awards / drop_something). The kill
// may happen far away, so nobody sees it: on the server's "kill_credit" for a listed boss we write a journal line, take
// the chests ("drop") that come with it as the boss's, and log what we got from them ("chest_opened": items with us as
// looter, the gold when we opened it).
// Interface: installBossLoot(deps) -> { onCredit, onDrop, onOpened } (the socket handlers, for tests)
//   deps: game (onSocket), util (log), config (events.lootLog: boss names), now() (optional, tests)
// =====================================================================

const DROP_MS = 5000;           // drops that follow a credit this soon are its chests
const KEEP_MS = 15 * 60 * 1000; // a boss chest unopened this long is forgotten

module.exports = function installBossLoot(deps) {
    const util = deps.util;
    const now = deps.now || function () { return Date.now(); };
    const names = function () { return ((deps.config.events || {}).lootLog) || []; };
    let credit = null;          // { mtype, at }
    const chests = {};          // chest id -> { mtype, at }

    function label(mtype) { return (G.monsters[mtype] && G.monsters[mtype].name) || mtype; }
    function onCredit(d) {
        if (!d || !names().includes(d.mtype)) return;
        credit = { mtype: d.mtype, at: now() };
        util.log("event", "kill credit: " + label(d.mtype) + " died - our share counts", "green");
    }
    function onDrop(d) {
        if (!d || !d.id || !credit || now() - credit.at > DROP_MS) return;
        chests[d.id] = { mtype: credit.mtype, at: now() };
    }
    function onOpened(d) {
        Object.keys(chests).forEach(function (id) { if (now() - chests[id].at > KEEP_MS) delete chests[id]; });
        const c = d && d.id ? chests[d.id] : null;
        if (!c) return;
        delete chests[d.id];
        const mine = (d.items || []).filter(function (i) { return i && i.looter === character.name; });
        const gold = d.opener === character.name && d.gold ? d.gold : 0;
        if (!mine.length && !gold) return; // another one of us got this chest's items (party loot)
        const items = mine.map(function (i) {
            const def = G.items[i.name];
            return (def && def.name || i.name) + (i.level ? " +" + i.level : "") + (i.q > 1 ? " x" + i.q : "");
        });
        util.log("event", label(c.mtype) + " loot: " + (items.length ? items.join(", ") : "no items") + (gold ? " + " + Math.round(gold).toLocaleString("en") + " gold" : ""), "green");
    }

    try {
        deps.game.onSocket("kill_credit", "BossLootCredit", function (d) { try { onCredit(d); } catch (e) { /* journal only */ } });
        deps.game.onSocket("drop", "BossLootDrop", function (d) { try { onDrop(d); } catch (e) { /* journal only */ } });
        deps.game.onSocket("chest_opened", "BossLootOpened", function (d) { try { onOpened(d); } catch (e) { /* journal only */ } });
    } catch (e) { /* no socket (tests, a reloading frame) */ }
    return { onCredit: onCredit, onDrop: onDrop, onOpened: onOpened };
};
