#!/usr/bin/env node
// =====================================================================
// Gear plan v2 = the current gear plan with the planned changes on top (since 2026-11-27; the hand-written v2 draft of
// 2026-11-22 is in git history). Runs scripts/gear-plan-guide.mjs with --plan docs/gear-guide/gear-plan-next.json:
// the ladders from bot/config.js, the planned ladders over them (new rungs "planned", left-out ones "dropped"), worn gear
// read live. Output: docs/gear-guide/gear-plan-v2.html / .pdf.
//
//   node scripts/gear-plan-v2.mjs --account viz
//   node scripts/gear-plan-v2.mjs --account viz --no-pdf
// =====================================================================

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
execFileSync(process.execPath, [path.join(root, "scripts", "gear-plan-guide.mjs"), "--plan", "docs/gear-guide/gear-plan-next.json"].concat(process.argv.slice(2)),
    { stdio: "inherit", cwd: root });
