// Tests for v1.240.74: every ctx field the class modules (bot/classes/**) read is in the view main.js hands them.
// Since the views of 2026-11-24 (stage 7a) a field missing from the list is silently undefined - the mage's ctx.bus was,
// so its rage-edge magiport (v1.240.36) never fired.
// Run: node scripts/test-module-views.cjs
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

const main = fs.readFileSync(path.join(root, "bot", "main.js"), "utf8");
const m = main.match(/require_code\(classSlot\)\(moduleView\(ctx, (\[[^\]]*\])\)\)/);
check(!!m, "main.js builds the class module's view with moduleView(ctx, [...])");
const view = m ? JSON.parse(m[1]) : [];

function files(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []);
}
const used = {};
files(path.join(root, "bot", "classes")).forEach(f => {
    const src = fs.readFileSync(f, "utf8");
    for (const x of src.matchAll(/\bctx\.([A-Za-z_]\w*)/g)) (used[x[1]] = used[x[1]] || new Set()).add(path.relative(root, f).replace(/\\/g, "/"));
});
Object.keys(used).sort().forEach(k => {
    check(view.includes(k), "ctx." + k + " is in the class view (" + [...used[k]].join(", ") + ")");
});
check(view.includes("bus"), "the mage's team port gets the bus (its rage hold)");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
