// =====================================================================
// roles/merchant/pickup-port.js - the pickup port, merchant side (v1.238.16, player decision 2026-11-26).
// A mage that blinks from spot to spot (the solo Phoenix hunt) was a moving target: the merchant followed its live
// position and mostly met it by chance in town, the pickups took long and the bank filled with Phoenix jewelry.
// Now, when a pickup trip to a fighter whose class has Magiport starts, we tell it ("portme") and it pulls us to it
// (classes/mage/pickup-port.js). We accept a magiport only from that fighter while this trip runs (on_magiport,
// main.js); without a port within waitMs we simply walk on as before (catchUp).
// Part of bot_merchant: installs into the shared state mer; deps: config, util, comms, workshop.
// =====================================================================

module.exports = function install(mer, deps) {
    const config = deps.config;
    const util = deps.util;
    const comms = deps.comms;
    const pp = (config.merchantRole && config.merchantRole.pickupPort) || {};

    mer.portTrip = null; // { name, until } while a pickup trip waits for that fighter's port

    function portsUs(name) {
        const ctype = deps.workshop && deps.workshop.classOf ? deps.workshop.classOf(name) : null;
        const sk = G.skills.magiport;
        return !!(ctype && sk && (sk.class || []).includes(ctype));
    }
    // A pickup trip to `name` starts (delivery.js): ask a fighter that can magiport to pull us.
    function askPort(name) {
        mer.portTrip = null;
        if (!pp.enabled || !portsUs(name)) return;
        mer.portTrip = { name: name, until: Date.now() + (pp.waitMs || 60 * 1000) };
        comms.send(name, "portme", {});
        util.log("merchant", "pickup for " + name + ": asked for a magiport", "white");
    }
    function portDone() { mer.portTrip = null; }
    // The game asks us (on_magiport): only the fighter of the running trip, within its time.
    function acceptMagiport(name) {
        const t = mer.portTrip;
        const fighters = (config.team && config.team.fighters) || [];
        if (!t || t.name !== name || Date.now() > t.until || !fighters.includes(name) || character.rip) {
            util.log("merchant", "magiport from " + name + " declined: " + (!t ? "no pickup trip" : t.name !== name ? "trip to " + t.name : "not ours / too late"), "orange");
            return;
        }
        try { stop(); } catch (e) { /* not walking */ }
        // The path walk to its old position is dropped after the port; catchUp sees the fighter next to us.
        const dropOldWalk = function () { try { if (typeof smart !== "undefined" && smart.moving) stop("smart"); } catch (e) { /* not walking */ } };
        accept_magiport(name)
            .then(function () {
                util.log("merchant", "magiported to " + name + " for the pickup", "green");
                mer.portTrip = null;
                setTimeout(dropOldWalk, 400);
                setTimeout(dropOldWalk, 1500);
            })
            .catch(function (e) { util.log("merchant", "magiport from " + name + " failed: " + util.errReason(e), "orange"); });
    }

    Object.assign(mer, {
        askPort: askPort,
        portDone: portDone,
        acceptMagiport: acceptMagiport,
    });
};
