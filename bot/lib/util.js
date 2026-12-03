// =====================================================================
// bot_util - the shared helpers. Since the module plan's pilot (step 2) they live in their own lib files;
// this facade re-exports exactly the old names, so every module keeps using util.xyz unchanged.
//   geometry, names, storage (heartbeats: beatOf), status, combat-math (hitsToKill, killsPerHour), items, game, walking,
//   monster-rules (isBossKind -> monsters/monsters.js), team, basics; and, under caracAL, the bot's caracAL modules
//   (caracal/: caracal.js, live.js, live-model.js, live-settings.js - moved out of lib/ in v1.240.105) and the merchant's
//   away rule (roles/merchant/away.js). Page and shared state with one owner each: lib/combat-log.js, lib/cavalry-state.js.
// =====================================================================

const combatMath = require("./combat-math.js");
const storage = require("./storage.js");
const monsterRules = require("./monster-rules.js");
const basics = require("./basics.js");
const team = require("./team.js");
const names = require("./names.js");
const walking = require("./walking.js");
const items = require("./items.js");
const game = require("./game.js");
const geometry = require("./geometry.js");
const status = require("./status.js");
const caracal = require("../caracal/caracal.js");
const live = require("../caracal/live.js");
const liveSettings = require("../caracal/live-settings.js");
const liveModel = require("../caracal/live-model.js");

module.exports = {
    hitsToKill: combatMath.hitsToKill, // v1.240.103
    merchantAway: require("../roles/merchant/away.js"), // main.js's hop watcher (v1.240.104)
    killsPerHour: combatMath.killsPerHour,
    teamDpsOf: combatMath.teamDpsOf,
    courageOf: combatMath.courageOf,
    fearRoom: combatMath.fearRoom,
    wouldScare: combatMath.wouldScare,
    incomingDamage: combatMath.incomingDamage,
    damageTypeOf: combatMath.damageTypeOf,
    teamServer: storage.teamServer,
    heartbeat: storage.heartbeat,
    beatOf: storage.beatOf,
    beatKey: storage.beatKey,
    setBeatRole: storage.setBeatRole,
    journal: storage.journal,
    tooSpiky: monsterRules.tooSpiky,
    foreignOnlyBlocks: monsterRules.foreignOnlyBlocks,
    noArea: monsterRules.noArea,
    noAreaNear: monsterRules.noAreaNear,
    setNoAreaHook: monsterRules.setNoAreaHook,
    teamCycle: basics.teamCycle,
    createCaracal: caracal, // v1.240.62: hops, watchdog and commands under caracAL (main.js, only there)
    createLive: live,       // v1.240.67: the web app's state file under caracAL (main.js, only there)
    createLiveSettings: liveSettings, // v1.240.69: settings from the web app without a restart (main.js, under caracAL)
    createLiveModel: liveModel,       // v1.240.71: the leader's team view of every monster for the web app (main.js, under caracAL)
    underCaracal: basics.underCaracal,
    deriveTeam: team.deriveTeam,
    shortName: names.shortName,
    daisyPos: walking.daisyPos,
    isBossKind: monsterRules.isBossKind,
    weaponPower: items.weaponPower,
    viaFirst: walking.viaFirst,
    kiteRisk: combatMath.kiteRisk,
    isDoublehand: items.isDoublehand,
    potionNames: items.potionNames,
    goldAmount: basics.goldAmount,
    hpRatio: game.hpRatio,
    teamLevel: team.teamLevel,
    damageMultiplier: combatMath.damageMultiplier,
    defenseVs: combatMath.defenseVs,
    hitMultiplier: combatMath.hitMultiplier,
    fearMult: combatMath.fearMult,
    quiet: basics.quiet,
    isHealer: combatMath.isHealer,
    spawnBoxes: geometry.spawnBoxes,
    mpLeftAfter: game.mpLeftAfter,
    attackersOnMe: combatMath.attackersOnMe,
    noteHitTaken: combatMath.noteHitTaken,
    mobbing: combatMath.mobbing,
    mobCap: combatMath.mobCap,
    mobNow: combatMath.mobNow,
    predictedHit: combatMath.predictedHit,
    hitFactor: combatMath.hitFactor,
    hitFactors: combatMath.hitFactors,
    combatStats: combatMath.combatStats,
    mpRatio: game.mpRatio,
    canCast: game.canCast,
    mainhandType: game.mainhandType,
    errReason: basics.errReason,
    status: status.status,
    currentStatus: status.currentStatus,
    log: status.log,
    xy: geometry.xy,
    distanceTo: geometry.distanceTo,
    moveToEntity: walking.moveToEntity,
    walk: walking.walk,
    bankLoaded: walking.bankLoaded,
    townChannel: walking.townChannel,
    walkToBank: walking.walkToBank,
    openStand: walking.openStand,
    isNear: geometry.isNear,
    countItem: items.countItem,
    findItemIndex: items.findItemIndex,
};
