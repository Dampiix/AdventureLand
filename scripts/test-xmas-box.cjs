// Tests for v1.240.42 (player decision 2026-11-29): the nine Quantum Pieces (x0-x8) become an Xmas Box as soon as all are
// held (exchange.craftWhenComplete), and the box goes to Xyn (exchange.items).
// Run: node scripts/test-xmas-box.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.G = { items: { xbox: { name: "Xmas Box", e: 1 } }, craft: { xbox: { items: [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [1, "x" + i]), cost: 1200 } }, drops: {}, npcs: {}, tokens: {} };
for (let i = 0; i < 9; i++) G.items["x" + i] = { name: "Quantum Piece", s: 9999 };
globalThis.character = { name: "VizMerch", items: [] };
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
config.workshop.giveUpForMs = 3600000;

function setup(held, craftResult) {
    const crafted = [];
    const wks = { blockedUntil: {}, ingredientCount: (n) => held[n] || 0,
        craftItem: async (k, n) => { crafted.push([k, n]); if (craftResult instanceof Error) throw { reason: craftResult.message }; return craftResult; } };
    require(path.join(root, "bot", "roles", "workshop", "exchange.js"))(wks, { config, util: { log: () => {}, errReason: (e) => (e && e.reason) || String(e) } });
    return { wks, crafted };
}
const all = {}; for (let i = 0; i < 9; i++) all["x" + i] = 1;

(async () => {
    check(config.workshop.exchange.craftWhenComplete.includes("xbox") && config.workshop.exchange.items.includes("xbox"), "config: the Xmas Box is crafted when complete and listed for Xyn");
    check(config.workshop.exchange.hold.includes("xbox"), "v1.240.49: the Xmas Box is held (opened by hand for now)");
    // v1.240.58 collected them first (held); since then the player releases or holds them in the web app (holdLive).
    check(["candycane", "mistletoe", "ornament"].every(n => config.workshop.exchange.items.includes(n) && !config.workshop.exchange.hold.includes(n)), "Candy Canes, Mistletoe, Ornaments in the exchange; held or not in the web app (holdLive), not in config.js");
    let s = setup({ x7: 1 }, { ok: true });
    check(await s.wks.collectCrafts() === false && !s.crafted.length, "one piece (x7): nothing crafted");
    const eight = Object.assign({}, all); delete eight.x3;
    s = setup(eight, { ok: true });
    check(await s.wks.collectCrafts() === false && !s.crafted.length, "eight of nine: nothing crafted");
    s = setup(all, { ok: true });
    check(await s.wks.collectCrafts() === true && s.crafted.length === 1 && s.crafted[0][1] === "xbox", "all nine: the Xmas Box is crafted");
    s = setup(all, new Error("budget"));
    check(await s.wks.collectCrafts() === false && s.wks.blockedUntil["collect:xbox"] > Date.now(), "the craft fails (budget): paused, tried again later");
    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
