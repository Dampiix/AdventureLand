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
(function () {
    function fetchSlot(name, asModule) {
        var x = new XMLHttpRequest();
        x.open("GET", "/code.js?name=" + encodeURIComponent(name) + (asModule ? "&xrequire=1" : "") + "&timestamp=" + Date.now(), false);
        x.send("");
        if (x.status !== 200 || !x.responseText) throw new Error("caracAL entry: CODE slot " + name + " not loaded (HTTP " + x.status + ")");
        return x.responseText;
    }
    function requireSlot(name) {
        var module = { exports: {} };
        var wrapped = (0, eval)("(function (module, exports, require_code) {\n" + fetchSlot(name, true) + "\n})\n//# sourceURL=" + name + ".js");
        wrapped(module, module.exports, requireSlot);
        return module.exports;
    }
    require_code = requireSlot; // this runner only - the Steam client keeps the game's own require_code
    safe_log("[caracAL entry] loading bot_main for " + character.name);
    (0, eval)(fetchSlot("bot_main", false)); // indirect eval: global scope, so on_cm, on_party_invite ... stay global
})();
