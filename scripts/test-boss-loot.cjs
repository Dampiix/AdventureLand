// Test for v1.240.47 (player request 2026-11-29): boss kill credits and their chests in the journal (events/boss-loot.js).
// Run: node scripts/test-boss-loot.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.character = { name: "VizMage" };
globalThis.G = { monsters: { grinch: { name: "Grinch" }, bee: { name: "Bee" } }, items: { starlightmace: { name: "Starlight Scepter" }, sweaterhs: { name: "Super Sweater" }, candycane: { name: "Candy Cane" } } };
const logs = [];
let T = 1000000;
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
const socketOn = [];
const loot = require(path.join(root, "bot", "events", "boss-loot.js"))({
    game: { onSocket: (ev, key) => socketOn.push(ev) }, util: { log: (t, m) => logs.push("[" + t + "] " + m) }, config, now: () => T });

check(socketOn.join() === "kill_credit,drop,chest_opened", "listens to kill_credit, drop, chest_opened");
loot.onCredit({ mtype: "bee" });
check(!logs.length, "a bee's credit: not a listed boss, no line");
loot.onCredit({ mtype: "grinch" });
check(/kill credit: Grinch died/.test(logs[0]), "Grinch credit: journal line (" + logs[0] + ")");
T += 300; loot.onDrop({ id: "c1" });
T += 200; loot.onDrop({ id: "c2" }); // a party member's chest for the same kill
T += 10000; loot.onDrop({ id: "farm1" }); // a farm chest later: not the boss's
loot.onOpened({ id: "farm1", opener: "VizMage", gold: 500, items: [{ name: "candycane", looter: "VizMage" }] });
check(logs.length === 1, "a farm chest: no loot line");
loot.onOpened({ id: "c1", opener: "VizPri", gold: 12000, items: [{ name: "sweaterhs", looter: "VizMage" }, { name: "candycane", q: 3, looter: "VizPri" }] });
check(/\[event\] Grinch loot: Super Sweater$/.test(logs[1] || ""), "opened by the priest: our own item, no gold (" + logs[1] + ")");
loot.onOpened({ id: "c2", opener: "VizPri", gold: 9000, items: [{ name: "candycane", q: 2, looter: "VizPri" }] });
check(logs.length === 2, "a boss chest that gave us nothing: no line");
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
