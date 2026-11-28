// Tests for the merchant's farm list (roles/workshop/material-goals.js reportDrops): what goes to the leader as drops to
// weigh against XP. v1.240.21 (player report 2026-11-28): the missing ingredients of a ladder rung we look for (the
// Fiery Gloves' 20 Magical Feathers) count like those of a wish - before, only wishes counted, and the feathers were
// noted and dropped again.
// Run: node scripts/test-farm-list.cjs <G.js with "var G = {...}">
const path = require("path");
const fs = require("fs");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

new Function(fs.readFileSync(process.argv[2], "utf8") + "\nglobalThis.G = G;")();
globalThis.character = { name: "VizMerch" };
globalThis.parent = {};
const config = JSON.parse(JSON.stringify(require(path.join(root, "bot", "config.js"))));
config.leader = "VizPri"; config.merchant = "VizMerch";
config.drops = Object.assign({}, config.drops, { enabled: true, reportMs: 60000, want: [] });

function merchant(opt) {
    const sent = [];
    const wks = {
        MG: { enabled: false, materials: {} }, classes: {}, materials: {}, nextDropReportAt: 0,
        bankSnapshot: { at: Date.now(), items: [] },
        wishes: { VizPri: [], VizWar: [], VizMage: [] },
        shortages: { feather0: { level: 0, need: 20, forItem: "fierygloves", at: Date.now() } },
        saveShortages: () => {},
        heldBoxFor: () => null,
        fighters: () => ["VizPri", "VizWar", "VizMage"],
        wishList: (f) => opt.wishes[f] || [],
        ladderHunts: (f) => opt.hunts[f] || [],
        weaponPlans: () => [],
        ingredientCount: (n) => (n === "feather0" ? 10 : 0),
        stackable: () => true,
        unlockedCopies: () => [],
    };
    require(path.join(root, "bot", "roles", "workshop", "material-goals.js"))(wks, {
        config, util: { log: () => {}, status: () => {} }, comms: { send: (to, type, data) => sent.push({ to, type, data }) },
    });
    wks.reportDrops();
    const d = sent.find((s) => s.type === "drops");
    return d ? d.data.list : null;
}

let list = merchant({ wishes: {}, hunts: { VizWar: [{ name: "fierygloves", level: 4 }], VizMage: [{ name: "fierygloves", level: 4 }] } });
check(list && list.some((x) => x.name === "feather0" && x.copies === 10), "Fiery Gloves looked for on the ladders: 10 Magical Feathers missing go on the farm list (" + JSON.stringify(list) + ")");
list = merchant({ wishes: { VizWar: [{ name: "fierygloves", level: 4 }] }, hunts: {} });
check(list && list.some((x) => x.name === "feather0"), "as a wish (the Winged Boots' way): on the list too");
list = merchant({ wishes: {}, hunts: {} });
check(list && !list.some((x) => x.name === "feather0"), "nobody wants the gloves any more: the feathers drop off");

// ---- v1.240.25: a token-shop compound item (Rabbit's Foot, 120 Fun Tokens) is bought with tokens, else it waits ----
(async function () {
    async function foot(tokens) {
        const calls = [];
        const wks = { bankSnapshot: { items: [] }, blockedUntil: {}, key: (f, w) => f + ":" + w.name + ":" + w.level,
            crafterOf: () => null, copiesMissing: () => 1,
            tokenOffer: (n) => (n === "rabbitsfoot" ? { token: "funtoken", price: 120 } : null),
            buyWithTokens: async (n) => { calls.push("buy " + n); return tokens >= 120; },
            noteShortage: (n) => calls.push("shortage " + n) };
        globalThis.character = { name: "VizMerch", items: [], esize: 30 };
        require(path.join(root, "bot", "roles", "workshop", "compound.js"))(wks, { config, util: { log: () => {} } });
        await wks.developCompound("VizPri", { name: "rabbitsfoot", level: 0 });
        return { calls, blocked: Object.keys(wks.blockedUntil) };
    }
    let r = await foot(130);
    check(r.calls.join() === "buy rabbitsfoot", "Rabbit's Foot with 130 Fun Tokens: bought with tokens (" + r.calls.join() + ")");
    r = await foot(61);
    check(r.calls.join() === "buy rabbitsfoot" && r.blocked.length === 1, "with 61: tries, waits for tokens, no farm-list entry (" + r.calls.join() + ")");
    console.log(failed ? failed + " FAILED" : "all passed");
})();

