// Tests for the team view (docs/architecture/team-view.md): the registry (step 0) and the leader's live report read by
// a member (step 1). The leader's and the member's party modules run side by side with one fake team registry.
// Run: node scripts/test-team-view.cjs
const path = require("path");
const root = path.resolve(__dirname, "..");
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok    " : "FAIL  ") + what); if (!ok) failed++; };

globalThis.top = {};
globalThis.setInterval = () => 0;
let NOW = 1e12;
Date.now = () => NOW;
globalThis.character = { name: "VizPri" };
const CONFIG = require(path.join(root, "bot", "config.js"));

function fresh(rel) {
    Object.keys(require.cache).filter(k => /[\\/]bot[\\/](team|lib|safety)[\\/]/.test(k)).forEach(k => delete require.cache[k]);
    return require(path.join(root, "bot", rel));
}
function setGlobals(me) {
    globalThis.character = me;
    globalThis.smart = me.__smart || { moving: false };
    globalThis.get_party = () => ({ VizPri: {}, VizWar: {}, VizMage: {} });
    globalThis.G = { maps: { desertland: { monsters: [] } }, monsters: {} };
    globalThis.get = () => null; globalThis.set = () => {};
    globalThis.game_log = () => {}; globalThis.set_message = () => {};
    globalThis.parent = { entities: {} };
}
const config = JSON.parse(JSON.stringify(CONFIG));
config.leader = "VizPri"; config.phase = "party";
config.phases = Object.assign({}, config.phases, { party: Object.assign({}, (CONFIG.phases || {}).party, { party: ["VizPri", "VizWar", "VizMage"] }) });
config.characters = { VizPri: {}, VizWar: {}, VizMage: {} };
const sent = [], logs = [];
const comms = () => ({ on: () => {}, send: (to, type, data) => sent.push([to, type, data]) });
const util = Object.assign({}, fresh("lib/util.js"), { log: (tag, t) => logs.push(t), status: () => {} });
const bus = () => { const p = {}; return { provide: (n, f) => { p[n] = f; }, get: n => (p[n] ? p[n]() : null) }; };

// the leader
const pri = { name: "VizPri", map: "desertland", x: 400, y: -1400, real_x: 400, real_y: -1400, __smart: { moving: true, map: "desertland", x: 600, y: -1300 } };
setGlobals(pri);
const leaderParty = fresh("team/party.js")({ config, util, comms: comms(), bus: bus() });
const tvLeader = fresh("team/team-view.js")();
tvLeader.publish({ name: "VizPri", role: "leader", game: () => pri, bot: { lead: () => leaderParty.leadData() } });
leaderParty.setGoal("spot", "gscorpion", { map: "desertland", x: 391, y: -1422 });
leaderParty.broadcast({ monster: "gscorpion" }, { id: "m1" }, null);
const msg = sent.find(s => s[1] === "lead");
check(!!msg, "the leader still sends the lead message (fallback)");

// a member in the same client
const war = { name: "VizWar", map: "desertland", x: 64, y: 30, real_x: 380, real_y: -1380 };
setGlobals(war);
const memberParty = fresh("team/party.js")({ config, util, comms: comms(), bus: bus() });
setGlobals(pri); // the leader's report is computed in the leader's realm (its character and smart)
const live = memberParty.leaderInfo();
setGlobals(war);
const strip = o => { const c = Object.assign({}, o); delete c.at; return JSON.stringify(c); };
check(live && strip(live) === JSON.stringify(msg[2]), "a member reads the same report live from the team view");
check(memberParty.leadVia() === "view", "the member's source is the team view");
// the leader moves on: the member sees it at once, without a new message
pri.x = 700; pri.real_x = 700;
setGlobals(pri);
const moved = memberParty.leaderInfo();
check(moved && moved.x === 700, "the leader's new position is seen at once (no message in between)");
// the leader's frame stops beating: the member falls back to the (empty) message state
NOW += 11000;
check(memberParty.leaderInfo() === null && memberParty.leadVia() === null, "a stale leader entry falls back to messages (none here)");
check(logs.some(t => /live from the team view/.test(t)), "the journal notes the source");

// ---- step 2: direct delivery in comms ----
(async function () {
    NOW = 1e12 + 100000;
    globalThis.top = {};
    const cm = [];
    globalThis.send_cm = (to, msg) => { cm.push([to, msg.t]); return Promise.resolve(); };
    const mk = (name) => {
        globalThis.character = { name, on: () => 1, remove: () => {} };
        const c = fresh("lib/comms.js")(config, util);
        const tv = fresh("team/team-view.js")();
        tv.publish({ name, role: "x", game: () => ({}), bot: {}, actions: { deliver: (msg, from) => c.receive(msg, from) } });
        return c;
    };
    config.characters.VizMerch = {};
    const pri = mk("VizPri"), war = mk("VizWar");
    const got = [];
    war.on("stats", (d, from) => got.push([from, d.hp]));
    globalThis.character = { name: "VizPri", on: () => 1, remove: () => {} };
    const payload = { hp: 100 };
    pri.send(["VizWar", "VizMerch"], "stats", payload);
    payload.hp = 999; // the receiver gets a copy as sent, like over the network
    check(got.length === 0, "direct delivery runs after the sending code (not inside send)");
    await Promise.resolve(); await Promise.resolve();
    check(got.length === 1 && got[0][0] === "VizPri" && got[0][1] === 100, "a teammate in our client gets the message directly, as a copy");
    check(cm.length === 1 && JSON.stringify(cm[0][0]) === JSON.stringify(["VizMerch"]) && cm[0][1] === "stats", "a teammate not in our client gets it through the server");
    check(pri.counts().direct === 1 && pri.counts().server === 1, "counts: 1 direct, 1 through the server");
    NOW += 11000; // war's entry goes stale
    pri.send("VizWar", "stats", { hp: 1 });
    check(cm.length === 2 && cm[1][0] === "VizWar", "a stale entry: through the server again");
    // the merchant's Ponty round reopens it on another server inside our client: not "with us"
    globalThis.parent = { entities: {}, server_region: "EU", server_identifier: "IV" };
    globalThis.character = { name: "VizMerch", on: () => 1, remove: () => {} };
    const merchGot = [];
    const merch = fresh("lib/comms.js")(config, util);
    merch.on("stats", d => merchGot.push(d));
    fresh("team/team-view.js")().publish({ name: "VizMerch", role: "merchant", server: "US I", game: () => ({}), bot: {},
        actions: { deliver: (msg, from) => merch.receive(msg, from) } });
    globalThis.character = { name: "VizPri", on: () => 1, remove: () => {} };
    const tvHere = fresh("team/team-view.js")();
    check(tvHere.member("VizMerch") === null && tvHere.members().some(e => e.name === "VizMerch"), "a teammate in our client on another server: no member() (members() still lists it)");
    pri.send("VizMerch", "stats", { hp: 2 });
    await Promise.resolve(); await Promise.resolve();
    check(merchGot.length === 0 && cm.length === 3 && cm[2][0] === "VizMerch", "a message to it goes through the server, as before");
    fresh("team/team-view.js")().publish({ name: "VizMerch", role: "merchant", game: () => ({}), bot: {},
        actions: { deliver: (msg, from) => merch.receive(msg, from) } }); // back home: its server is ours
    check(tvHere.member("VizMerch") && tvHere.member("VizMerch").server === "EU IV", "back on our server: a member again (server filled in at publish)");

    // ---- step 2: team stats live from the view ----
    globalThis.top = {};
    globalThis.character = { name: "VizPri", on: () => 1, remove: () => {} };
    const tvWar = fresh("team/team-view.js")();
    let warHp = 5000;
    tvWar.publish({ name: "VizWar", role: "member", game: () => ({}), bot: { stats: () => ({ name: "VizWar", max_hp: warHp }) } });
    const statsUtil = Object.assign({}, util, { combatStats: () => ({ name: "VizPri", max_hp: 3000 }) });
    const cfgStats = Object.assign({}, config, { team: Object.assign({}, config.team, { fighters: ["VizPri", "VizWar", "VizMage"] }) });
    const ts = fresh("team/team-stats.js")({ config: cfgStats, util: statsUtil, comms: { on: () => {}, send: () => {} },
        party: { enabled: true, inParty: () => true } });
    let list = ts.teamStats();
    check(list.length === 2 && list[1].name === "VizWar" && list[1].max_hp === 5000, "team stats: a teammate in our client counts live, without any report");
    warHp = 5200;
    check(ts.teamStats()[1].max_hp === 5200, "team stats: a change is seen at once");
    ts.reports.VizMage = { s: { name: "VizMage", max_hp: 2500 }, at: NOW };
    list = ts.teamStats();
    check(list.length === 3 && list.some(s => s.name === "VizMage"), "team stats: a teammate outside our client counts by its fresh report");
    NOW += 11000;
    list = ts.teamStats();
    check(!list.some(s => s.name === "VizWar") && list.some(s => s.name === "VizMage"), "team stats: a stale entry without a report drops out (as before)");
    // ---- step 3: the merchant follows a fighter's live position on a pickup ----
    {
        const walks = [], mlogs = [];
        let visibleAfter = 3, polls = 0;
        const warGame = { name: "VizWar", map: "desertland", real_x: 900, real_y: -1200, x: 64, y: 30, rip: false };
        globalThis.character = { name: "VizMerch", map: "main", x: 0, y: 0, real_x: 0, real_y: 0 };
        globalThis.stop = () => {};
        globalThis.sleep = () => { NOW += 1000; return Promise.resolve(); };
        globalThis.get_player = () => (++polls > visibleAfter ? { name: "VizWar", map: "desertland", x: 905, y: -1195 } : null);
        const mer = { requests: new Map([["VizWar", { map: "desertland", x: 100, y: -500, want: {} }]]) };
        const mutil = Object.assign({}, util, { status: () => {}, log: (tag, t) => mlogs.push(t),
            walk: (d) => { walks.push(d); character.map = d.map; return Promise.resolve(); }, isNear: () => true });
        const live = { member: n => (n === "VizWar" ? { game: () => warGame } : null) };
        require(path.join(root, "bot", "roles", "merchant", "delivery.js"))(mer, { config: Object.assign({}, config, { merchantRole: { followMs: 60000 } }),
            util: mutil, comms: { send: () => {} }, workshop: {}, teamView: live });
        const found = await mer.catchUp("VizWar");
        check(walks.length >= 1 && walks[0].x === 900 && walks[0].y === -1200 && walks[0].map === "desertland", "pickup: the merchant walks to the live position, not the old pos message");
        check(found && found.name === "VizWar", "pickup: in sight it takes the fighter as before");
        check(mlogs.some(t => /live position \(team view\)/.test(t)), "pickup: the log notes the live position");
        // without a team view entry: the pos message as before
        walks.length = 0; polls = 0; character.map = "main";
        require(path.join(root, "bot", "roles", "merchant", "delivery.js"))(mer, { config: Object.assign({}, config, { merchantRole: { followMs: 60000 } }),
            util: mutil, comms: { send: () => {} }, workshop: {}, teamView: { member: () => null } });
        await mer.catchUp("VizWar");
        check(walks.length >= 1 && walks[0].x === 100 && walks[0].y === -500, "pickup: no entry - the pos message as before");
        warGame.rip = true; walks.length = 0; polls = 0; character.map = "main";
        require(path.join(root, "bot", "roles", "merchant", "delivery.js"))(mer, { config: Object.assign({}, config, { merchantRole: { followMs: 60000 } }),
            util: mutil, comms: { send: () => {} }, workshop: {}, teamView: live });
        await mer.catchUp("VizWar");
        check(walks.length >= 1 && walks[0].x === 100, "pickup: a dead fighter's live spot is not used");
    }
    // ---- step 5: chest opener and gold multipliers live ----
    {
        const clogs = [];
        const cutil = Object.assign({}, util, { log: (tag, t) => clogs.push(t) });
        const ccfg = Object.assign({}, config, { leader: "VizPri", team: Object.assign({}, config.team, { fighters: ["VizPri", "VizWar", "VizMage"] }),
            party: { chestOpener: { enabled: true } } });
        const games = { VizPri: { goldm: 1.1 }, VizWar: { goldm: 1.0 }, VizMage: { goldm: 1.0 } };
        let leaderChoice = "VizPri";
        const entries = { VizPri: { game: () => games.VizPri, bot: { opener: () => leaderChoice } }, VizWar: { game: () => games.VizWar, bot: {} }, VizMage: { game: () => games.VizMage, bot: {} } };
        let viewOn = true;
        const tv = { member: n => (viewOn ? entries[n] || null : null) };
        const mkChests = (me, isLeader) => {
            globalThis.character = Object.assign({ name: me }, games[me]);
            const ftr = { goldOf: {}, leaderOpener: null, lastGoldSend: 0, lastOpenerSend: 0, lastOpenerSent: "", chestSeen: {} };
            // chests.js registers its messages and the members' luck itself since v1.240.105 (comms.on, bus.provide)
            require(path.join(root, "bot", "combat", "chests.js"))(ftr, { config: ccfg, util: cutil, comms: { send: () => {}, on: () => {} }, bus: { provide: () => {} },
                party: { isLeader: isLeader, enabled: true, memberNames: () => ["VizPri", "VizWar", "VizMage"] }, teamView: tv });
            return ftr;
        };
        // leader: the mage's live goldm (no report at all) wins
        const lead = mkChests("VizPri", true);
        games.VizMage.goldm = 1.3;
        check(lead.chooseOpener() === "VizMage", "opener: the leader sees a member's gold bonus live, without any report");
        games.VizMage.goldm = 1.0;
        check(lead.chooseOpener() === "VizPri", "opener: a change counts at once (the mage's swap back)");
        viewOn = false;
        check(lead.chooseOpener() === "VizPri", "opener: no entry and no report - the member does not count (as before)");
        lead.goldOf.VizMage = { g: 1.5, at: NOW };
        check(lead.chooseOpener() === "VizMage", "opener: no entry - its report counts as before");
        viewOn = true;
        // member: the leader's live choice beats its (older) message
        const mem = mkChests("VizWar", false);
        mem.leaderOpener = { name: "VizWar", at: NOW };
        leaderChoice = "VizMage";
        check(mem.chestOpener() === "VizMage", "opener: a member follows the leader's choice live");
        check(clogs.some(t => /live from the leader/.test(t)), "opener: the journal notes the source");
        viewOn = false;
        check(mem.chestOpener() === "VizWar", "opener: no leader entry - its message as before");
        viewOn = true;
        check(mem.liveMult("VizPri", "luckm") === 1 && (games.VizPri.luckm = 1.4, mem.liveMult("VizPri", "luckm") === 1.4), "luck: read live (1 when the game leaves it out)");
    }
    console.log(failed ? failed + " FAILED" : "all passed");
    process.exit(failed ? 1 : 0);
})();
