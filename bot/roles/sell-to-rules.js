// =====================================================================
// roles/sell-to-rules.js - the rules for selling into players' buy orders (config.market.sellTo.items), looked up in one
// place (v1.240.103, repo review 2026-12-03: the merchant's trips and the workshop's copy values and compound hold-back
// each had their own lookup). Pure; every bundle may carry it.
//   ruleFor(config, item, level)   the rule for this item at this level ({ item, level, minPrice, keep, ... }) or null
//   rulesFor(config, item)         every rule of the item (one per level)
// =====================================================================

function list(config) { return (((config && config.market) || {}).sellTo || {}).items || []; }
function rulesFor(config, item) { return list(config).filter(function (r) { return r && r.item === item; }); }
function ruleFor(config, item, level) {
    return list(config).find(function (r) { return r && r.item === item && (r.level || 0) === (level || 0); }) || null;
}

module.exports = { ruleFor: ruleFor, rulesFor: rulesFor };
