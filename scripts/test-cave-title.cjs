// Tests for v1.240.37 (player report 2026-11-29: "auto compound cave_loaded_die +0: copies went missing"): the cave's
// "Cave" title (p "cavefound") counts as a plain copy for compounding, in the bag and in the bank alike; the titled copy
// goes first (the server keeps its title then). Other titles stay untouched.
// Run: node scripts/test-cave-title.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.G = { items: { cave_loaded_die: { compound: {}, grades: [0, 0, 7, 10] } } };
globalThis.item_grade = () => 2;
const config = { workshop: { compound: {}, scrollChoice: { enabled: false } } };

function setup(bag, bank) {
    globalThis.character = { name: "VizMerch", esize: 20, items: bag.slice() };
    const fetched = [];
    const wks = {
        bankSnapshot: { items: bank },
        retrieve: async (entry) => { fetched.push(entry); character.items.push({ name: entry.name, level: entry.level, p: entry.p || undefined }); },
        minChanceFor: () => 0,
        ensureScroll: async () => { throw { reason: "stop here (scroll)" }; },
    };
    require(path.join(root, "bot", "roles", "workshop", "compound.js"))(wks, { config, util: { log: () => {}, errReason: (e) => (e && e.reason) || String(e) } });
    return { wks, fetched };
}
const die = (p) => ({ name: "cave_loaded_die", level: 0, p: p });

{
    const { wks } = setup([die(), die(), die("cavefound")], []);
    const c = wks.bagCopies("cave_loaded_die", 0);
    check(c.length === 3 && character.items[c[0]].p === "cavefound", "bag: two plain + one Cave copy = 3, the Cave copy first");
    check(wks.plainTitle("cavefound") && wks.plainTitle(undefined) && !wks.plainTitle("shiny") && !wks.plainTitle("glitched"), "plain: no title and Cave; not shiny or glitched");
}
{
    const { wks } = setup([die(), die("shiny")], []);
    check(wks.bagCopies("cave_loaded_die", 0).length === 1, "a shiny copy stays untouched");
}
{
    const { wks } = setup([], [{ name: "cave_loaded_die", level: 0, p: "shiny" }, { name: "cave_loaded_die", level: 0, p: null }, { name: "cave_loaded_die", level: 0, p: "cavefound" }]);
    const b = wks.bankCopies("cave_loaded_die", 0);
    check(b.length === 2 && b[0].p === "cavefound", "bank: the shiny copy is not counted, the Cave copy comes first");
}
(async () => {
    // the live case: two plain in the bag, the Cave copy in the bank - fetched and used, no "copies went missing"
    const { wks, fetched } = setup([die(), die()], [{ name: "cave_loaded_die", level: 0, p: "cavefound" }]);
    let why = "ok";
    try { await wks.compoundStep("auto:cave_loaded_die:0", "cave_loaded_die", 0); } catch (e) { why = e.reason || String(e); }
    check(fetched.length === 1 && why === "stop here (scroll)", "two plain in the bag + the Cave copy from the bank: on to the scroll (" + why + ")");
    // a shiny copy in the bank: not fetched, "not enough copies" right away
    const s = setup([die(), die()], [{ name: "cave_loaded_die", level: 0, p: "shiny" }]);
    why = "ok";
    try { await s.wks.compoundStep("auto:cave_loaded_die:0", "cave_loaded_die", 0); } catch (e) { why = e.reason || String(e); }
    check(s.fetched.length === 0 && /not enough copies/.test(why), "a shiny copy in the bank is not fetched (" + why + ")");
    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
