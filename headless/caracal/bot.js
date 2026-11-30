// =====================================================================
// caracAL entry for our bot (docs/headless/PLAN.md, v1.240.60). caracAL runs one local CODE file per character
// (its config.js: script "viz/bot.js"); scripts/caracal.mjs copies this file there. It loads our normal CODE slots from
// the server, like the Steam client does, so deploy-bot.mjs and in-game config edits keep working.
//
// Why a replacement for require_code: the game's require_code runs a slot with eval(code) so the slot sees its local
// `module` / `exports`. caracAL replaces the runner's eval with vm.runInContext (global scope), so every slot failed with
// "module is not defined" (tested 2026-11-30). This one fetches the slot the same way (/code.js?...&xrequire=1, sync,
// with caracAL's session cookie) and wraps it as function (module, exports, require_code) { code } - compiled with the
// runner's own eval, not new Function: the runner is a jsdom window whose Function belongs to Node's realm, so code built
// with it did not see the runner's globals ("character is not defined", tested 2026-11-30).
// bot_main itself is plain top-level CODE: it runs through an indirect eval (global scope, as in the browser).
// =====================================================================
// Prefetch (v1.240.63): jsdom runs every synchronous request through a worker process, ~0.6 s per slot; four characters
// loading ~25 slots at once blocked each one ~15 s, and caracAL restarts a character whose game is not loaded after 14 s
// (tested 2026-11-30). So the slots come first in parallel, asynchronously - bot_main, then every slot named in
// require_code("...") or as a "bot_..." value (the class slots) of what was loaded - and the synchronous fetch is only the
// fallback for a slot the scan missed.
(function () {
    var cache = {};
    function url(name, asModule) {
        return "/code.js?name=" + encodeURIComponent(name) + (asModule ? "&xrequire=1" : "") + "&timestamp=" + Date.now();
    }
    function fetchSlot(name, asModule) {
        var hit = cache[name + "|" + (asModule ? 1 : 0)];
        if (hit) return hit;
        var x = new XMLHttpRequest();
        x.open("GET", url(name, asModule), false);
        x.send("");
        if (x.status !== 200 || !x.responseText) throw new Error("caracAL entry: CODE slot " + name + " not loaded (HTTP " + x.status + ")");
        return x.responseText;
    }
    function fetchAsync(name, asModule) {
        return new Promise(function (resolve) {
            var x = new XMLHttpRequest();
            x.open("GET", url(name, asModule), true);
            x.onload = function () { resolve(x.status === 200 && x.responseText ? x.responseText : null); };
            x.onerror = function () { resolve(null); };
            x.send("");
        });
    }
    function named(text) {
        var out = [], m, re = /require_code\(\s*["']([A-Za-z0-9_]+)["']|:\s*["'](bot_[a-z0-9_]+)["']/g;
        while ((m = re.exec(text))) out.push(m[1] || m[2]);
        return out;
    }
    function prefetch() {
        var seen = {}, count = 0;
        function round(names) {
            var batch = names.filter(function (n) { if (seen[n]) return false; seen[n] = true; return true; });
            if (!batch.length) return Promise.resolve(count);
            return Promise.all(batch.map(function (n) { return fetchAsync(n, true); })).then(function (texts) {
                var next = [];
                texts.forEach(function (t, i) { if (t) { cache[batch[i] + "|1"] = t; count++; next = next.concat(named(t)); } });
                return round(next);
            });
        }
        return fetchAsync("bot_main", false).then(function (main) {
            if (main) cache["bot_main|0"] = main;
            return round(named(main || ""));
        });
    }
    function requireSlot(name) {
        var module = { exports: {} };
        var wrapped = (0, eval)("(function (module, exports, require_code) {\n" + fetchSlot(name, true) + "\n})\n//# sourceURL=" + name + ".js");
        wrapped(module, module.exports, requireSlot);
        return module.exports;
    }
    require_code = requireSlot; // this runner only - the Steam client keeps the game's own require_code
    // Browser parity (v1.240.63): an error nobody catches in a timer only lands in the browser's console, the page keeps
    // running. In caracAL's Node process it ended the whole character (tested 2026-11-30: the game's clone() throws
    // "type not supported" for an object from another context - every few minutes the merchant was restarted). So such
    // errors are logged here and the character keeps running. One handler per process (a code reload keeps it).
    try {
        var proc = require("process");
        if (!proc.__botUncaughtGuard) {
            proc.__botUncaughtGuard = true;
            var seen = {};
            proc.on("uncaughtException", function (e) {
                var text = String((e && (e.stack || e.message)) || e).slice(0, 500);
                if (seen[text] && Date.now() - seen[text] < 60 * 1000) return; // the same error at most once a minute
                seen[text] = Date.now();
                try { safe_log("[caracAL entry] uncaught error, kept running (as in the browser): " + text); } catch (x) { /* logging only */ }
            });
        }
    } catch (e) { /* no Node process (tests) */ }
    // The game's clone() under caracAL (v1.240.63): it tests `obj instanceof Object`, but in caracAL's contexts `Object` is
    // Node's while `{}` gets the context's own - every plain object failed with "type not supported" (tested 2026-11-30:
    // render_server in town threw inside the game's draw loop, so the merchant near the NPCs never moved). Same copy, but
    // decided by type, not by realm; arrays, dates and circular references as the original does.
    function patchClone(scope) {
        if (!scope || typeof scope.clone !== "function" || scope.clone.__botRealmSafe) return;
        var safe = function (obj, args) {
            if (!args) args = { seen: [] };
            if (obj === null || typeof obj !== "object") return obj;
            var tag = Object.prototype.toString.call(obj);
            if (tag === "[object Date]") return new Date(obj.getTime());
            args.seen.push(obj);
            var copy = tag === "[object Array]" ? [] : {};
            for (var k in obj) {
                if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
                if (args.seen.indexOf(obj[k]) !== -1) { copy[k] = "circular_attribute[clone]"; continue; }
                copy[k] = safe(obj[k], args);
            }
            return copy;
        };
        safe.__botRealmSafe = true;
        scope.clone = safe;
    }
    try { patchClone(parent); } catch (e) { /* no game context */ }
    patchClone(globalThis);
    var t0 = Date.now();
    prefetch().catch(function () { return 0; }).then(function (n) {
        safe_log("[caracAL entry] " + n + " slots prefetched in " + ((Date.now() - t0) / 1000).toFixed(1) + " s - loading bot_main for " + character.name);
        (0, eval)(fetchSlot("bot_main", false)); // indirect eval: global scope, so on_cm, on_party_invite ... stay global
    });
})();
