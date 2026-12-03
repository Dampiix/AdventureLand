// Tests for v1.240.102 (repo review 2026-12-03, step 1): events off ends a running event, the web app's item sources
// never offer a boss, "/budget" from the chat splits its words. (The sell guard: test-sell-hold-lists.cjs; the caracAL
// watchdog: test-caracal.cjs.)
// Run: node scripts/test-review-fixes.cjs
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };
const g = globalThis;

// ---- A: events switched off while one runs ----
const logs = [];
let stops = 0;
g.stop = () => { stops++; };
g.character = { name: "VizPri", map: "main" };
const cfgE = { events: { enabled: true, runner: {} } };
const evs = { current: { name: "phoenix", monster: "phoenix" }, job: { name: "phoenix", stop: false }, joining: { name: "x" }, heldFind: { name: "phoenix" } };
require(path.join(root, "bot", "encounters", "encounters.js"))(evs, {
    config: cfgE, util: { log: (t, m) => logs.push(m) }, party: { isMember: false }, bus: { get() {} }, comms: { send() {} },
});
const job = evs.job;
cfgE.events.enabled = false;
check(evs.tick() === "ok" && evs.current === null && evs.job === null && job.stop === true && evs.joining === null && evs.heldFind === null && stops === 1,
    "events off: the event, the join and our search job end at once");
check(logs.length === 1 && /events switched off - phoenix left/.test(logs[0]), "one line why (" + logs.join(" | ") + ")");
evs.tick();
check(logs.length === 1, "said once");

// ---- E: the Items page never offers a boss as a farm source ----
(async () => {
    const { itemSources } = await import("file:///" + path.join(root, "headless", "web", "drops.mjs").replace(/\\/g, "/"));
    const G = { items: { x: {} }, monsters: { phoenix: { hp: 30000, respawn: 30 }, goo: { hp: 100, respawn: 1 }, grinch: { hp: 1, respawn: 1, cooperative: true }, dracul: { hp: 1, respawn: 600 } },
        drops: { monsters: { phoenix: [[0.1, "x"]], goo: [[0.01, "x"]], grinch: [[0.1, "x"]], dracul: [[0.1, "x"]] }, maps: {} }, maps: {} };
    const mons = { phoenix: { reach: "ok" }, goo: { reach: "ok" }, grinch: { reach: "ok" }, dracul: { reach: "ok" } };
    const list = itemSources(G, "x", mons, { monsters: {} }, { events: { search: ["phoenix"] } });
    const reach = {}; list.forEach((s) => { reach[s.monster] = s.reach; });
    check(reach.goo === "ok" && ["phoenix", "grinch", "dracul"].every((m) => /a boss/.test(reach[m] || "")), "bosses (searched, cooperative, long respawn) are no farm source: " + JSON.stringify(reach));

    // ---- H: "/budget gear 1000" from the chat ----
    const main = fs.readFileSync(path.join(root, "bot", "main.js"), "utf8");
    check(/String\(args \|\| ""\)\.trim\(\)\.split\(\/\\s\+\/\)/.test(main) && !/split\(\/s\+\/\)/.test(main), "main.js /budget splits on whitespace");

    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
