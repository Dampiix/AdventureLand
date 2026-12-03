// =====================================================================
// roles/merchant/away.js - is the merchant away from home on a Ponty round or a sell trip? One rule (v1.240.104, repo
// review 2026-12-03: main.js's hop watcher, caracal/caracal.js's watchdog and the boss search's scout check each read the
// merchant's storage keys themselves, and the copies had drifted - the caracAL one restarted the merchant on a long sell
// trip on the home server). Reads the shared storage; get/set are the game's (or caracAL's) storage functions, passed in.
//   roundKey(name), tripKey(name)     the merchant's own keys (merchant.js writes them)
//   state(name, home, getFn)          { busy: a round or trip is noted, away: { kind, beat } when abroad, else null }
//                                     (a round outside its prep phase; a trip past fetching and not on the home server)
//   clear(name, setFn)                drop both (the merchant is brought home)
//   requestRound(setFn) / takeRoundRequest(getFn, setFn)   "/ponty" from any of our windows: a Ponty round on the
//                                     merchant's next check (ponty-round.js takes the request; v1.240.104 - main.js wrote the key)
// =====================================================================

function roundKey(name) { return "bot_ponty_round:" + name; }
function tripKey(name) { return "bot_trade_trip:" + name; }
function state(name, home, getFn) {
    const read = function (k) { try { return getFn(k) || null; } catch (e) { return null; } };
    const round = read(roundKey(name)), trip = read(tripKey(name));
    let away = null;
    if (round && round.phase !== "prep" && round.beat) away = { kind: "Ponty round", beat: round.beat };
    // A sell trip on the home server is no away trip (2026-11-20: a long walk there got it restarted and cleared).
    else if (trip && trip.phase !== "fetch" && trip.beat && !(trip.deal && trip.deal.server === home)) away = { kind: "sell trip", beat: trip.beat };
    return { busy: !!(round || trip), away: away };
}
function clear(name, setFn) {
    try { setFn(roundKey(name), null); setFn(tripKey(name), null); } catch (e) { /* storage unavailable */ }
}

const FORCE_KEY = "bot_ponty_force";
function requestRound(setFn) { try { setFn(FORCE_KEY, Date.now()); } catch (e) { /* storage unavailable */ } }
function takeRoundRequest(getFn, setFn) {
    let t = 0;
    try { t = getFn(FORCE_KEY) || 0; } catch (e) { return 0; }
    if (t) { try { setFn(FORCE_KEY, 0); } catch (e) { /* storage unavailable */ } }
    return t;
}

module.exports = { roundKey: roundKey, tripKey: tripKey, state: state, clear: clear, requestRound: requestRound, takeRoundRequest: takeRoundRequest };
