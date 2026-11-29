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

    // ---- v1.240.27: the ladder pot borrows from idle gear goals when it cannot pay this purchase ----
    function pots(ladder, goals, idle) {
        const spends = [];
        const wks = { MG: { enabled: false, materials: {}, borrowFrom: "goals" }, classes: {}, materials: {}, lastBorrowLog: 0, LADDER: "_ladder", GOALS: "_goals",
            ladderBudget: () => ({ allowed: ladder }), goalBudget: () => ({ allowed: goals }), goalsOn: () => !idle, goalNeedsAll: () => [1], goalAssignments: () => [],
            income: { spends: spends, total: 0 }, saveIncome: () => {}, spent: {} };
        globalThis.character = { name: "VizMerch", gold: 118000000, items: [] };
        require(path.join(root, "bot", "roles", "workshop", "material-goals.js"))(wks, { config, util: { log: () => {}, goldAmount: () => 0 }, comms: { send: () => {} } });
        require(path.join(root, "bot", "roles", "workshop", "bank.js"))(wks, { config, util: { log: () => {}, goldAmount: () => 0 }, comms: { send: () => {} } });
        return { wks, spends };
    }
    let p = pots(1300000, 26800000, true);
    check(p.wks.canSpend("_ladder", 1600000), "ladder pot 1.3M, a 1.6M Rare scroll, gear goals idle with 26.8M: the gear pot lends");
    p.wks.pay("_ladder", 1600000);
    check(p.spends.length === 1 && !p.spends[0].k, "and the purchase is booked on the gear pot (" + JSON.stringify(p.spends) + ")");
    p = pots(2000000, 26800000, true);
    p.wks.pay("_ladder", 1600000);
    check(p.wks.canSpend("_ladder", 1600000) && p.spends[0].k === "_ladder", "the ladder pot can pay: it pays itself");
    p = pots(1300000, 26800000, false);
    check(!p.wks.canSpend("_ladder", 1600000), "gear goals busy: no borrowing, the step waits");

    // ---- v1.240.28: a tidy-up auto compound (normal scroll <= compound.tidyMaxCost) never waits for drop costs ----
    globalThis.item_grade = (it) => { const d = G.items[it.name]; const g = d.grades || [9, 10, 11, 12], l = it.level || 0; return l >= g[3] ? 4 : l >= g[2] ? 3 : l >= g[1] ? 2 : l >= g[0] ? 1 : 0; };
    async function step(k, name, level) {
        const wks = { bankSnapshot: { items: [] }, needValues: () => { throw { reason: "waits for drop costs (" + name + ")" }; } };
        globalThis.character = { name: "VizMerch", items: [], esize: 30 };
        require(path.join(root, "bot", "roles", "workshop", "compound.js"))(wks, { config, util: { log: () => {}, errReason: (e) => (e && e.reason) || String(e) } });
        try { await wks.compoundStep(k, name, level); return "ok"; } catch (e) { return e.reason; }
    }
    let why = await step("auto:stramulet:0", "stramulet", 0);
    check(!/drop costs/.test(why), "auto compound Strength Amulet +0 -> +1 (normal scroll " + G.items.cscroll0.g + "): no wait for drop costs (" + why + ")");
    why = await step("VizWar:stramulet:2", "stramulet", 0);
    check(/drop costs/.test(why), "the same step for a wish still waits (" + why + ")");
    why = await step("auto:stramulet:3", "stramulet", 3);
    check(/drop costs/.test(why), "an auto compound with a dear scroll (+3 -> +4, " + G.items["cscroll" + item_grade({ name: "stramulet", level: 3 })].g + ") still waits (" + why + ")");

    // ---- v1.240.33: an automatic compound never takes a Primling ----
    {
        const wks = { DAY: 86400000, bankSnapshot: { items: [{ name: "offeringp", q: 6, level: 0 }] } };
        globalThis.character = { name: "VizMerch", items: [] };
        require(path.join(root, "bot", "roles", "workshop", "primlings.js"))(wks, { config, util: { log: () => {}, findItemIndex: () => -1 }, comms: {} });
        const cur = { scroll: "cscroll0", chance: 0.83 };
        const res = await wks.primlingForStep("auto:intamulet:1", { name: "intamulet", level: 2 }, 1, true, cur, async () => 1);
        check(res === cur, "auto compound INT amulet +1 -> +2: keeps cscroll0 at 83 %, no Primling");
    }
    console.log(failed ? failed + " FAILED" : "all passed");
})();

