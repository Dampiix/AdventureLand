// Tests for v1.240.91 (player request 2026-12-03): + / - / Reset on the merchant's gear and ladder pot (web app, Merchant
// page -> "/budget gear|ladder <gold|reset>" -> budget.js adjustPot).
// Run: node scripts/test-pot-adjust.cjs
const path = require("path");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

let NOW = 1e12;
Date.now = () => NOW;
const HOUR = 60 * 60 * 1000, M = 1e6;
const store = {};
globalThis.get = (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null);
globalThis.set = (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); };
globalThis.character = { name: "VizMerch", gold: 1e8 };
const config = { workshop: { gearGoals: { budget: { incomeShare: 0.7 } }, bruteForce: { incomeShare: 0.25 }, grace: {} } };
const make = (income) => {
    const wks = { GOALS: "goals", LADDER: "ladder", DAY: 24 * HOUR, INCOME_KEY: "workshop_income:VizMerch", income: income, lastGold: 1e8, spent: {} };
    require(path.join(__dirname, "..", "bot", "roles", "workshop", "budget.js"))(wks, { config: config, util: { log() {}, errReason: String } });
    return wks;
};
const gear = (w) => Math.round(w.goalBudget().allowed / M * 100) / 100, ladder = (w) => Math.round(w.ladderBudget().allowed / M * 100) / 100;

// 100M earned: gear 70M - 50M spent = 20M, ladder 25M
let w = make({ samples: [], flow: [{ t: NOW - HOUR, in: 100 * M, out: 50 * M }], spends: [{ t: NOW - HOUR, a: 50 * M }], total: 0 });
check(gear(w) === 20 && ladder(w) === 25, "the income rule alone: gear 20M, ladder 25M");
let r = w.adjustPot("gear", "10000000");
check(!r.error && r.before === 20 * M && r.after === 30 * M && gear(w) === 30 && ladder(w) === 25, "gear +10M: 30M, the ladder pot stays");
w.adjustPot("gear", 10 * M);
check(gear(w) === 40, "a second click adds again");
w.adjustPot("ladder", -5 * M);
check(ladder(w) === 20 && gear(w) === 40, "ladder -5M: 20M, the gear pot stays");
check(store["workshop_income:VizMerch"].adjust.length === 3 && store["workshop_income:VizMerch"].pots.goals === 40 * M && store["workshop_income:VizMerch"].pots.ladder === 20 * M, "stored with the pots for the web app");
check(gear(make(get("workshop_income:VizMerch"))) === 40, "a restart keeps it");
w.income.spends.push({ t: NOW, a: 15 * M });
check(gear(w) === 25, "spending pays from it");
w.adjustPot("gear", "reset");
check(gear(w) === 5 && ladder(w) === 20, "reset gear: the income rule again (20M - 15M), the ladder's change stays");

// never below 0, and no hidden debt
w.adjustPot("gear", -100 * M);
check(gear(w) === 0 && w.goalBudget().raw === 0, "-100M from 5M: exactly 0");
w.adjustPot("gear", 3 * M);
check(gear(w) === 3, "then +3M: 3M at once");
w.adjustPot("gear", "reset");

// an overdrawn pot
w.income.spends.push({ t: NOW, a: 45 * M });
check(gear(w) === 0 && w.goalBudget().raw === -40 * M, "overdrawn by 40M: shown as 0");
w.adjustPot("gear", -10 * M);
check(w.goalBudget().raw === -40 * M, "- on an empty pot changes nothing");
w.adjustPot("gear", 10 * M);
check(gear(w) === 10, "+10M on an overdrawn pot: 10M to spend");

// gone after 24 h
NOW += 24 * HOUR + 1;
check(w.ladderBudget().raw === 0 && w.goalBudget().raw === 0, "after 24 h the changes are gone with the rest of the window");
w.adjustPot("ladder", M);
check(w.income.adjust.length === 1 && ladder(w) === 1, "old changes are dropped on the next click");

// nothing booked yet (right after a fresh start)
w = make({ samples: [], flow: [], spends: [], total: 0 });
w.adjustPot("gear", 5 * M);
check(gear(w) === 5, "before the first income: +5M counts");

check(["x", "goals", undefined].every((p) => w.adjustPot(p, M).error) && [0, 1.5, "abc", undefined, 6e8, NaN].every((n) => w.adjustPot("gear", n).error) && gear(w) === 5, "an unknown pot or a bad amount: refused");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
