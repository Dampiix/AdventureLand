// =====================================================================
// lib/cavalry-state.js - the Cavalry call's account-wide state in the shared storage, with one owner (v1.240.104, repo
// review 2026-12-03: combat/cavalry.js wrote these keys and farming/cavalry-plan.js read them as string literals, with
// its own copy of "ready"). combat/cavalry.js calls; the leader's Cavalry plan and the spot checks read.
//   next()            when the Cavalry may be called again (ms, 0: now)
//   ready()           may it be called now (the account-wide cooldown; the caller's own per-minute try limit is its own)
//   calledAt()        when it was last called (ms, 0: never known)
//   noteCalled(waitMs)   a call answered: next = now + waitMs, calledAt = now
//   noteRefused(ms)      a call refused with a cooldown: next = now + ms
// =====================================================================

const NEXT_KEY = "bot_cavalry_next";
const CALLED_KEY = "bot_cavalry_called";

function read(k) { try { return get(k) || 0; } catch (e) { return 0; } }
function write(k, v) { try { set(k, v); } catch (e) { /* storage unavailable */ } }

module.exports = {
    next: function () { return read(NEXT_KEY); },
    ready: function () { return Date.now() >= read(NEXT_KEY); },
    calledAt: function () { return read(CALLED_KEY); },
    noteCalled: function (waitMs) { write(NEXT_KEY, Date.now() + waitMs); write(CALLED_KEY, Date.now()); },
    noteRefused: function (ms) { write(NEXT_KEY, Date.now() + ms); },
};
