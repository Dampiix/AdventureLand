// =====================================================================
// farming/spots-taken.js - spots other players hold, crowded and too-strong spots, the stand point on a spot.
// Part of bot_targeting (module plan, stage 4b): moved verbatim from the old single-file core/targeting.js. The parts
// share one internal state (tgt: the farm target, caches, spot and gate state) and call each other through tgt; outside
// dependencies come in deps (game, util, config, comms, party, events, hunts, drops, cave, teamStats).
// =====================================================================

module.exports = function install(tgt, deps) {
    const config = deps.config;
    const util = deps.util;
    const cfg = config.targeting;
    const CROWD_KEY = "bot_crowded:" + character.name;
    const STRONG_KEY = "bot_strong_spots:" + character.name;

    const MAX_JUDGE_MS = 50 * 60 * 1000; // the kill log (fighter.js) and the busy log reach back an hour

    function spotKey(s) { return s.map + ":" + s.x + ":" + s.y; }
    function strangersNear(p, r) {
        return Object.values(parent.entities || {}).filter(function (e) {
            return e && e.type === "character" && !e.npc && !e.rip && !config.characters[e.name] &&
                Math.hypot(e.real_x - p.x, e.real_y - p.y) <= r;
        });
    }
    function occupiedSpots() {
        const now = Date.now();
        return Object.keys(tgt.occupiedUntil).filter(function (k) { return tgt.occupiedUntil[k] > now; })
            .concat(Object.keys(tgt.strongSpotUntil).filter(function (k) { return tgt.strongSpotUntil[k] > now; })).map(function (k) {
            const p = k.split(":");
            return { map: p[0], x: Number(p[1]), y: Number(p[2]) };
        });
    }
    // Taken, or so close to a taken spot that its free monsters are left alone as well (inOccupied): spots within
    // occupiedRadius of each other are one place (v1.240.92, player report 2026-12-03: the two Plantoid spots lie 122 px
    // apart - "taken by Templar, a free spot is left" led to the same place, where our own mark then blocked the monsters).
    function samePlace(a, b) { return a.map === b.map && Math.hypot(a.x - b.x, a.y - b.y) <= (cfg.occupiedRadius || 300); }
    function takenNear(spot) {
        const now = Date.now();
        return Object.keys(tgt.occupiedUntil).some(function (k) {
            if (!(tgt.occupiedUntil[k] > now)) return false;
            const p = k.split(":");
            return samePlace(spot, { map: p[0], x: Number(p[1]), y: Number(p[2]) });
        });
    }
    function inOccupied(e) {
        const p = util.xy(e);
        const r = cfg.occupiedRadius || 300;
        return occupiedSpots().some(function (s) { return s.map === character.map && Math.hypot(p.x - s.x, p.y - s.y) <= r; });
    }
    function busyShare(windowMs) {
        const now = Date.now();
        while (tgt.busyLog.length && now - tgt.busyLog[0][0] > windowMs) tgt.busyLog.shift();
        let ms = 0, on = 0;
        for (let i = 1; i < tgt.busyLog.length; i++) {
            const dt = Math.min(5000, tgt.busyLog[i][0] - tgt.busyLog[i - 1][0]);
            ms += dt;
            if (tgt.busyLog[i][1]) on += dt;
        }
        return { ms: ms, share: ms > 0 ? on / ms : 0 };
    }
    // Room for both (v1.240.92, player decision 2026-12-03): on a spot where we fight one monster at a time, another player
    // is no competition while free monsters stay around - the average of the last roomWindowMs. Not where the warrior pulls
    // groups (Agitate takes whatever is free): there only the kills tell. { free, ours, ok }, or null: not known yet.
    function room() {
        const now = Date.now();
        const last = tgt.busyLog.filter(function (b) { return now - b[0] <= (cfg.roomWindowMs || 60 * 1000) && typeof b[2] === "number"; });
        if (!last.length || now - last[0][0] < (cfg.roomMinMs || 30 * 1000)) return null;
        const mean = function (i) { return last.reduce(function (sum, b) { return sum + b[i]; }, 0) / last.length; };
        const free = mean(2), ours = mean(3);
        return { free: free, ours: ours, ok: free >= (cfg.roomFree || 2) && ours <= (cfg.roomOurs || 1.5) };
    }
    // The spot's monsters right now: free ones we may attack, and the ones on us.
    function countHere(s) {
        let free = 0, ours = 0;
        Object.values(parent.entities || {}).forEach(function (e) {
            if (!e || e.type !== "monster" || e.mtype !== s.type || e.dead) return;
            const p = util.xy(e);
            if (Math.hypot(p.x - s.x, p.y - s.y) > 400) return;
            if (!e.target) { if (!tgt.liveSafe || tgt.liveSafe(e)) free++; }
            else if (config.characters[e.target]) ours++;
        });
        return [free, ours];
    }
    // Other players' fighters on a spot (merchants never count).
    function fightersNear(p) {
        return strangersNear(p, cfg.occupiedRadius || 300).filter(function (e) { return e.ctype !== "merchant"; });
    }
    // An occupied spot we stand on with no other fighter on it for occupiedFreeMs is free again
    // (player decision 2026-11-20: the croc spot stayed "taken" long after the player had left,
    // and the detached warrior stood idle among six free crocs until the crowded check fired).
    function releaseFreedSpots() {
        const now = Date.now();
        occupiedSpots().forEach(function (s) {
            const k = spotKey(s);
            if (tgt.strongSpotUntil[k] > now) return; // too strong, not taken: it frees up by time only
            const near = character.map === s.map && Math.hypot(character.real_x - s.x, character.real_y - s.y) <= 400;
            if (!near || fightersNear(s).length) { delete tgt.emptySince[k]; return; }
            if (!tgt.emptySince[k]) tgt.emptySince[k] = now;
            if (now - tgt.emptySince[k] < (cfg.occupiedFreeMs || 30 * 1000)) return;
            delete tgt.occupiedUntil[k];
            delete tgt.emptySince[k];
            util.log("target", "spot " + s.map + " " + s.x + "," + s.y + " is free again", "green");
        });
    }
    // Spots this check never judges (v1.240.79, player report 2026-12-02: the Reindeer event - 8 players on it, "0 % of the
    // 1/h we make alone", marked taken 12 s before it died with our share of the loot): a cooperative monster (everyone who
    // takes part gets credit - others help), an event or boss goal, and a monster whose respawns give less than one kill in
    // the share window (no rate to measure - with or without others).
    function notJudged(s) {
        const m = (typeof G !== "undefined" && G.monsters && G.monsters[s.type]) || {};
        if (m.cooperative) return "cooperative";
        if (tgt.farm && /^event /.test(tgt.farm.source || "")) return "event";
        let ev = null;
        try { ev = deps.events && deps.events.current ? deps.events.current() : null; } catch (e) { ev = null; }
        if (ev) return "event";
        const windowS = (cfg.shareWindowMs || 3 * 60 * 1000) / 1000;
        if (!(m.respawn > 0) || (s.count || 1) * windowS / m.respawn < 1) return "respawn";
        return null;
    }
    function checkOccupied() {
        // Only the leader judges (v1.240.92): a member that follows its farm target uses the leader's marks (followTaken).
        // Three lists of marks drifted apart - with a mark on all three the team had hardly a monster left to attack.
        if (tgt.farm && tgt.farm.source === "leader") return;
        releaseFreedSpots();
        const s = tgt.lastSpot;
        // Only the spot of our current farm target (2026-11-20): a spot remembered from an earlier
        // target was marked taken while we stood next to it with the leader, and blocked it later.
        if (!s || !tgt.farm || tgt.farm.any || s.type !== tgt.farm.monster) return;
        if (notJudged(s)) return;
        if (character.map !== s.map || takenNear(s)) return;
        if (Math.hypot(character.real_x - s.x, character.real_y - s.y) > 400) return; // judged on the spot only
        // Only players who stay: merchants never count, and a fighter must be seen on the spot
        // for occupiedAfterMs (2026-11-18: a merchant walking past blocked the goo spot for 20 min).
        const now = Date.now();
        const here = fightersNear(s);
        Object.keys(tgt.strangerSince).forEach(function (n) { if (!here.some(function (e) { return e.name === n; })) delete tgt.strangerSince[n]; });
        here.forEach(function (e) { if (!tgt.strangerSince[e.name]) tgt.strangerSince[e.name] = now; });
        const others = here.filter(function (e) { return now - tgt.strangerSince[e.name] >= (cfg.occupiedAfterMs || 20000); });
        if (others.length < (cfg.occupiedBy || 1)) return;
        const who = others.map(function (e) { return e.name; }).join(", ");
        const forMin = Math.round((cfg.occupiedForMs || 20 * 60 * 1000) / 60000);
        // A free spot of the same monster left (v1.240.73, player report 2026-12-01: a rogue farmed the 8-bat spot in the
        // cave, we always got a bat or two and stayed - worse for both while four other bat spots were free): go there now,
        // no sharing test.
        const r = room();
        if (!r) return; // not enough seen of the spot yet
        if (r.ok) {
            if (tgt.sharedLogged !== "room|" + who + "|" + spotKey(s)) {
                tgt.sharedLogged = "room|" + who + "|" + spotKey(s);
                util.log("target", "spot " + s.map + " " + s.x + "," + s.y + " shared with " + who + " - staying, room for both: " + r.free.toFixed(1) +
                    " free " + s.type + " on average, " + r.ours.toFixed(1) + " on us", "white");
            }
            return;
        }
        const free = freeSpots(s.type).filter(function (o) { return !samePlace(o, s); });
        if (free.length) {
            tgt.sharedLogged = "";
            tgt.occupiedUntil[spotKey(s)] = now + (cfg.occupiedForMs || 20 * 60 * 1000);
            const next = free.sort(function (a, b) { return (b.map === s.map) - (a.map === s.map) || b.count - a.count; })[0];
            util.log("target", "spot " + s.map + " " + s.x + "," + s.y + " is taken by " + who + " - a free " + s.type + " spot is left (" +
                next.map + " " + next.x + "," + next.y + ", " + next.count + "), going there; this one skipped for " + forMin + " min", "orange");
            return;
        }
        // The last spot of the monster, shared (player decision 2026-11-21: a lone bot farming single giant scorpions left
        // more than enough for us): we stay while our kills reach stayIfKills of what the team kills alone (v1.240.73 - the
        // old test "we had a target 75 % of the time" held us at the bats with a bat or two in reach and few kills).
        // Judged once shareMinMs on the spot is known.
        // ...and judged only after the time the team alone needs for judgeKills kills (v1.240.92): a Plantoid takes ~25 s,
        // so 2 min were 4-5 expected kills - two of them came late and the spot was "taken".
        const alone = cfg.stayIfKills ? killRate(s).expected : 0;
        const needMs = Math.max(cfg.shareMinMs || 2 * 60 * 1000, alone > 0 ? Math.min(MAX_JUDGE_MS, (cfg.judgeKills || 10) * 3600000 / alone) : 0);
        const busy = busyShare(Math.max(cfg.shareWindowMs || 3 * 60 * 1000, needMs + 60 * 1000)); // trims the busy log to the window (killRate's start)
        if (cfg.stayIfKills && busy.ms < needMs) return; // not enough known yet
        const rate = cfg.stayIfKills ? killRate(s) : null; // no stayIfKills: taken at once
        if (rate && rate.expected > 0 && rate.perHour >= cfg.stayIfKills * rate.expected) {
            if (tgt.sharedLogged !== who + "|" + spotKey(s)) {
                tgt.sharedLogged = who + "|" + spotKey(s);
                util.log("target", "spot " + s.map + " " + s.x + "," + s.y + " shared with " + who + " - staying, our kills " + rate.perHour + "/h are " +
                    Math.round(rate.perHour / rate.expected * 100) + "% of the " + rate.expected + "/h we make alone", "white");
            }
            return;
        }
        tgt.sharedLogged = "";
        tgt.occupiedUntil[spotKey(s)] = Date.now() + (cfg.occupiedForMs || 20 * 60 * 1000);
        util.log("target", "spot " + s.map + " " + s.x + "," + s.y + " is taken by " + who +
            (rate ? " (our kills " + rate.perHour + "/h over " + Math.round(rate.ms / 1000) + " s, " + (rate.expected > 0 ? Math.round(rate.perHour / rate.expected * 100) + "% of the " +
                rate.expected + "/h we make alone" : "no expected rate") + ", need " + Math.round(cfg.stayIfKills * 100) + "%)" : "") +
            " - another one for " + forMin + " min", "orange");
        // Every spot of our farm target taken (2026-11-18: squigtoads have a single spot, bots on
        // it, the rogue stood there on "find"): skip the monster like a crowded one, pick again.
        if (tgt.farm && tgt.farm.monster && !tgt.farm.any && allSpotsTaken(tgt.farm.monster)) {
            tgt.crowdedUntil[tgt.farm.monster] = Date.now() + (cfg.occupiedForMs || 20 * 60 * 1000);
            tgt.nextPickAt = 0;
            util.log("target", "every " + tgt.farm.monster + " spot is taken - another farm target", "orange");
        }
    }
    // ignoreStrong: only other players count (the Cavalry plan resets too-strong spots).
    // A spot whose whole spawn (rage zone) the team can't take counts as taken like a too-strong one (v1.238.1): the
    // 9 mummies in Spooky Town were "free" while level3 / level4 were too strong, so the mummies stayed a choice and the
    // team walked to the rage box and stuck there.
    function allSpots(type) {
        const out = [];
        Object.keys(G.maps).forEach(function (m) {
            const map = G.maps[m];
            if (map.ignore || map.instance) return;
            (map.monsters || []).forEach(function (pack) {
                if (pack.type !== type) return;
                const boxes = pack.boundaries ? pack.boundaries : pack.boundary ? [[m].concat(pack.boundary)] : [];
                boxes.forEach(function (b) {
                    out.push({ map: b[0], x: Math.round((b[1] + b[3]) / 2), y: Math.round((b[2] + b[4]) / 2), count: pack.count || 1 });
                });
            });
        });
        return out;
    }
    // Spots of a monster that are not taken, not too strong and whose spawn does not fail (ignoreStrong: other players only).
    function freeSpots(type, ignoreStrong) {
        const now = Date.now();
        return allSpots(type).filter(function (spot) {
            return !takenNear(spot) && (ignoreStrong || (!(tgt.strongSpotUntil[spotKey(spot)] > now) &&
                !(tgt.failingSpawnAt && tgt.failingSpawnAt(type, spot))));
        });
    }
    function allSpotsTaken(type, ignoreStrong) {
        return allSpots(type).length > 0 && freeSpots(type, ignoreStrong).length === 0;
    }
    // Our team's kills per hour on the spot since we stand there (the busy log starts when we arrive), against what the
    // team makes alone: the web app's model (team attack x frequency over the HP, +1.5 s per kill), capped by the spot's
    // respawns (count x 3600 / respawn s). A kill is ours when the monster's last target was one of our characters
    // (fighter.js "death" notes).
    function killRate(s) {
        const now = Date.now();
        const since = tgt.busyLog.length ? tgt.busyLog[0][0] : now;
        const ms = Math.max(1, now - since);
        const kills = ((parent.__botKills || []).filter(function (k) {
            return k.t >= since && k.mtype === s.type && !!config.characters[k.target];
        })).length;
        const def = G.monsters[s.type] || {};
        let team = [];
        try { team = deps.teamStats && deps.teamStats.teamStats ? deps.teamStats.teamStats() || [] : []; } catch (e) { team = []; }
        if (!team.length) team = [{ attack: character.attack, frequency: character.frequency }];
        const dps = team.reduce(function (sum, f) { return sum + (f.attack || 0) * (f.frequency || 1); }, 0);
        let expected = dps > 0 && def.hp ? 3600 / (def.hp / dps + 1.5) : 0;
        if (def.respawn > 0 && s.count) expected = Math.min(expected, s.count * 3600 / def.respawn);
        return { kills: kills, ms: ms, perHour: Math.round(kills * 3600000 / ms), expected: Math.round(expected) };
    }
    // Where to walk for a farm target: the spawn pack on its map (guide routes name one),
    // else the biggest pack of that monster anywhere. smart_move("cgoo") picked the nearest
    // spawn, through the vampire rats at the underground entrance, while 32 CGoos wait in
    // the arena right next to town.
    function spotFor(type, mapName) {
        // The spot a Cavalry reset was planned for (hunt reset, 2026-11-22) - even though it is marked too strong.
        if (tgt.cavPlan && tgt.cavPlan.spot && tgt.cavPlan.monster === type) {
            tgt.lastSpot = { map: tgt.cavPlan.spot.map, x: tgt.cavPlan.spot.x, y: tgt.cavPlan.spot.y, type: type };
            return { map: tgt.cavPlan.spot.map, x: tgt.cavPlan.spot.x, y: tgt.cavPlan.spot.y };
        }
        let best = null, bestSafe = null, bestFree = null;
        const now = Date.now();
        Object.keys(G.maps).forEach(function (m) {
            const map = G.maps[m];
            if (map.ignore || map.instance) return;
            (map.monsters || []).forEach(function (pack) {
                if (pack.type !== type) return;
                const boxes = pack.boundaries ? pack.boundaries : pack.boundary ? [[m].concat(pack.boundary)] : [];
                boxes.forEach(function (b) {
                    const spot = { map: b[0], x: Math.round((b[1] + b[3]) / 2), y: Math.round((b[2] + b[4]) / 2), count: pack.count || 1 };
                    const score = (mapName && spot.map === mapName ? 1000 : 0) + spot.count;
                    spot.score = score;
                    if (!best || score > best.score) best = spot;
                    const failing = !!(tgt.failingSpawnAt && tgt.failingSpawnAt(type, spot));
                    if (!failing && (!bestSafe || score > bestSafe.score)) bestSafe = spot;
                    // Nor one whose whole spawn (rage zone) the team can't take (v1.238.0): the mummies in level3 / level4
                    // instead of the 9 in Spooky Town's rage box.
                    if (!takenNear(spot) && !(tgt.strongSpotUntil[spotKey(spot)] > now) &&
                        !failing && (!bestFree || score > bestFree.score)) bestFree = spot;
                });
            });
        });
        // Every spot taken: the best one whose whole spawn does not fail (its edge check holds us outside), else the best
        // one anyway - only a forced target (config, event) gets that far (v1.238.1: the test with the mummies as the
        // config target walked to the 9-mummy rage box once level3 / level4 were too strong).
        const pickSpot = bestFree || bestSafe || best;
        if (pickSpot) tgt.lastSpot = { map: pickSpot.map, x: pickSpot.x, y: pickSpot.y, type: type, count: pickSpot.count };
        return pickSpot ? { map: pickSpot.map, x: pickSpot.x, y: pickSpot.y } : null;
    }
    // The leader's marks for its members, [["map:x:y", until], ...] in its report (team/party.js), and a member taking them over.
    function takenList() {
        const now = Date.now();
        return Object.keys(tgt.occupiedUntil).filter(function (k) { return tgt.occupiedUntil[k] > now; }).map(function (k) { return [k, tgt.occupiedUntil[k]]; });
    }
    function followTaken(list) {
        if (!Array.isArray(list)) return; // a leader without the list
        tgt.occupiedUntil = {};
        list.forEach(function (x) { if (Array.isArray(x) && typeof x[0] === "string" && x[1] > Date.now()) tgt.occupiedUntil[x[0]] = x[1]; });
    }
    function saveStrong() { try { set(STRONG_KEY, tgt.strongSpots); } catch (e) { /* storage unavailable */ } }
    function tooStrongHere(m) {
        const ns = tgt.noneSeen[m];
        return !!(ns && Date.now() - ns.at < 3 * 60 * 1000 && ns.unsafe > 0 && ns.taken === 0);
    }
    // strong (spot check, 2026-11-22): too strong, judged from the edge - `why` says what we saw.
    function markCrowded(why, strong) {
        const now = Date.now();
        // Without the Cavalry a too-strong spot is skipped like a crowded one (crowdedForMs, doubling on repeats).
        if ((config.cavalry || {}).enabled && (strong || tooStrongHere(tgt.farm.monster))) {
            const until = Math.max(tgt.cavalryNext(), now + 10 * 60 * 1000);
            tgt.crowdedUntil[tgt.farm.monster] = until;
            tgt.strongSpots[tgt.farm.monster] = now;
            saveStrong();
            const what = strong ? "spot check: " + why : tgt.noneSeen[tgt.farm.monster].unsafe + " of " + tgt.noneSeen[tgt.farm.monster].seen + " in sight";
            // The ~10 min were only the fallback block when the Cavalry is ready already (v1.235.4): then the reset comes
            // right away (cavalryPlan) and lifts the block.
            util.log("target", tgt.farm.monster + " too strong here (" + what + ") - " + (tgt.cavalryNext() <= now ? "the Cavalry is ready: reset first" :
                "blocked until the Cavalry is ready (~" + Math.max(1, Math.round((until - now) / 60000)) + " min), then reset"), "orange");
            tgt.idleSince = 0;
            tgt.win = null;
            tgt.nextPickAt = 0;
            return;
        }
        const h = tgt.crowdHistory[tgt.farm.monster];
        // A repeat within a day of the last time counts up; otherwise start over.
        const n = h && now - h.at < 24 * 60 * 60 * 1000 ? h.n + 1 : 1;
        const ms = Math.min(cfg.crowdedMaxMs || cfg.crowdedForMs, cfg.crowdedForMs * Math.pow(2, n - 1));
        tgt.crowdedUntil[tgt.farm.monster] = now + ms;
        tgt.crowdHistory[tgt.farm.monster] = { n: n, at: now, until: now + ms };
        try { set(CROWD_KEY, tgt.crowdHistory); } catch (e) { /* storage unavailable */ }
        util.log("target", tgt.farm.monster + (strong ? " too strong (spot check: " : " spot looks crowded (") + why + ") - trying another target for " + Math.round(ms / 60000) + " min", "orange");
        tgt.idleSince = 0;
        tgt.win = null;
        tgt.nextPickAt = 0; // pick again right away
    }
    // Called by the fighter every combat tick. If we stand on the farm map for
    // a while without any free target (other players clear the spot), mark the
    // spot as crowded and move on to the guide's next choice (or the next drop route).
    // Besides a long gap without any target, a spot where other players leave us only
    // the odd monster is crowded too: we measure the share of time without a target over
    // a sliding window (crowdedWindowMs) and give up above crowdedIdleShare.
    function reportSearch(found) {
        const src = tgt.farm ? String(tgt.farm.source) : "";
        const now = Date.now();
        if (found) tgt.lastFoundAt = now;
        // Only on the spot of our farm target (walking there is no idle time on the spot).
        const sp = tgt.lastSpot;
        if (sp && tgt.farm && sp.type === tgt.farm.monster && character.map === sp.map && Math.hypot(character.real_x - sp.x, character.real_y - sp.y) <= 400) {
            const lastLog = tgt.busyLog[tgt.busyLog.length - 1];
            if (!lastLog || now - lastLog[0] >= 1000) tgt.busyLog.push([now, !!found].concat(countHere(sp))); // [time, had a target, free, on us]
        }
        else tgt.busyLog.length = 0;
        if (tgt.busyLog.length > 4000) tgt.busyLog.splice(0, tgt.busyLog.length - 4000);
        if (!tgt.farm || !(src.startsWith("guide") || src.startsWith("drop") || src === "config list") || character.map !== tgt.farm.map) {
            tgt.idleSince = 0;
            tgt.win = null;
            return;
        }
        // Idle share over the window.
        if (!tgt.win || tgt.win.monster !== tgt.farm.monster) tgt.win = { monster: tgt.farm.monster, start: now, last: now, idle: 0 };
        const dt = Math.min(5000, now - tgt.win.last);
        tgt.win.last = now;
        if (!found) tgt.win.idle += dt;
        if (cfg.crowdedWindowMs && now - tgt.win.start >= cfg.crowdedWindowMs) {
            const share = tgt.win.idle / (now - tgt.win.start);
            if (share >= (cfg.crowdedIdleShare || 0.6)) { markCrowded(Math.round(share * 100) + "% of " + Math.round(cfg.crowdedWindowMs / 60000) + " min without a target"); return; }
            tgt.win = { monster: tgt.farm.monster, start: now, last: now, idle: 0 };
        }
        if (found) { tgt.idleSince = 0; return; }
        if (!tgt.idleSince) tgt.idleSince = now;
        if (now - tgt.idleSince >= cfg.crowdedAfterMs) markCrowded("no free target for " + Math.round(cfg.crowdedAfterMs / 1000) + " s");
    }

    Object.assign(tgt, {
        spotKey: spotKey,
        strangersNear: strangersNear,
        occupiedSpots: occupiedSpots,
        takenNear: takenNear,
        takenList: takenList,
        followTaken: followTaken,
        inOccupied: inOccupied,
        busyShare: busyShare,
        fightersNear: fightersNear,
        releaseFreedSpots: releaseFreedSpots,
        checkOccupied: checkOccupied,
        allSpotsTaken: allSpotsTaken,
        freeSpots: freeSpots,
        killRate: killRate,
        spotFor: spotFor,
        markCrowded: markCrowded,
        reportSearch: reportSearch,
        saveStrong: saveStrong,
        tooStrongHere: tooStrongHere,
    });
};
