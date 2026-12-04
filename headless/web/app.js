// The web app's pages (docs/headless/WEBAPP.md phase C, 2026-11-30): Overview, a page per character, Drops, Run;
// Control (phase D/E) and Gear (v1.240.75: ladders and swap sets); Merchant, Market, History (2026-12-02).
// Reads the server's /api/* answers (headless/web/server.mjs lists them) and, logged in, steers through /api/command
// (live settings, lists, pots, manual mode). Every text from the game or the log is escaped before it is shown.
(function () {
  "use strict";
  var names = { items: {}, monsters: {}, maps: {} };
  var live = null, report = null, lastOk = 0;
  var dropFilter = { who: "", text: "" };

  // ---- helpers ----
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]; }); };
  var hhmm = function (t) { return t ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-"; };
  var ago = function (ms) { return ms < 90000 ? Math.round(ms / 1000) + " s" : ms < 5400000 ? Math.round(ms / 60000) + " min" : (ms / 3600000).toFixed(1) + " h"; };
  var dur = function (ms) {
    if (ms == null) return "–";
    var m = Math.round(ms / 60000);
    if (m < 60) return m + " min";
    var h = Math.floor(m / 60);
    return h < 48 ? h + " h " + (m % 60) + " min" : Math.round(h / 24 * 10) / 10 + " days";
  };
  var human = function (n) { return n == null || !isFinite(n) ? "–" : Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(2) + "B" : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + "M" : Math.abs(n) >= 1e3 ? Math.round(n / 1e3) + "k" : String(Math.round(n)); };
  var itemName = function (key) { return names.items[key] || key; };
  var monName = function (key) { return key ? names.monsters[key] || key : "?"; };
  var mapName = function (key) { return names.maps[key] || key; };
  var itemText = function (i) { return itemName(i.name) + (i.level ? " +" + i.level : "") + (i.q > 1 ? " ×" + i.q : ""); };
  // ---- item icons as the game draws them (html.js item_container): a cell with a gray border, the sprite scaled up ----
  var GEAR_ROWS = [["earring1", "helmet", "earring2", "amulet"], ["mainhand", "chest", "offhand", "cape"],
    ["ring1", "pants", "ring2", "orb"], ["belt", "shoes", "gloves", "elixir"]];
  var SHADES = { earring1: "shade_earring", earring2: "shade_earring", helmet: "shade_helmet", amulet: "shade_amulet", mainhand: "shade_mainhand",
    chest: "shade_chest", offhand: "shade_offhand", cape: "shade20_cape", ring1: "shade_ring", ring2: "shade_ring", pants: "shade_pants",
    orb: "shade20_orb", belt: "shade_belt", shoes: "shade_shoes", gloves: "shade_gloves", elixir: "shade20_elixir" };
  function sprite(skin, size, extra) {
    var ic = names.icons;
    var pos = ic && ic.positions[skin];
    var set = pos && ic.sets[pos[0] || "pack_20"];
    if (!set) return "";
    var k = size / set.size;
    return "<div class='sprite" + (extra || "") + "' style='width:" + size + "px;height:" + size + "px;background-image:url(" + set.url + ");" +
      "background-size:" + set.columns * set.size * k + "px " + set.rows * set.size * k + "px;" +
      "background-position:-" + pos[1] * set.size * k + "px -" + pos[2] * set.size * k + "px'></div>";
  }
  function cellLabel(i) { return i ? itemText(i) + (i.stat ? " (" + i.stat + ")" : "") + (i.p ? " [" + i.p + "]" : "") + (i.l ? " - locked" : "") : ""; }
  function cell(i, shade) {
    if (!i) return "<div class='slot empty'>" + (shade ? sprite(shade, 40, " shade") : "") + "</div>";
    var kind = names.icons && names.icons.kinds[i.name];
    var high = (kind === "u" && i.level > 8) || (kind === "c" && i.level > 4);
    var icon = names.icons && names.icons.skins[i.name] ? sprite(names.icons.skins[i.name], 40) : "<div class='noicon'>" + esc(itemName(i.name).slice(0, 6)) + "</div>";
    var lab = i.level;
    if (kind === "u") lab = { 10: "X", 11: "Y", 12: "Z" }[i.level] || i.level;
    if (kind === "c") lab = { 5: "V", 6: "S", 7: "R" }[i.level] || i.level;
    var lcls = kind === "u" && i.level >= 8 ? " u" + Math.min(i.level, 12) : kind === "c" && i.level >= 4 ? " c" + Math.min(i.level, 7) : "";
    return "<div class='slot" + (high ? " high" : "") + "' data-label='" + esc(cellLabel(i)) + "' title='" + esc(cellLabel(i)) + "'>" + icon +
      (i.level ? "<span class='lvl" + lcls + "'>" + lab + "</span>" : "") + (i.q > 1 ? "<span class='qty'>" + human(i.q) + "</span>" : "") +
      (i.l ? "<span class='lock'>🔒</span>" : "") + "</div>";
  }

  var pct = function (a, b) { return b ? Math.max(0, Math.min(100, a / b * 100)) : 0; };
  var bar = function (cls, a, b, label) { return "<div class='bar " + cls + "'><div style='width:" + pct(a, b).toFixed(1) + "%'></div><span>" + esc(label) + "</span></div>"; };
  function byName(list) { var o = {}; (list || []).forEach(function (c) { o[c.name] = c; }); return o; }
  function characters() {
    var l = byName(live && live.characters), r = byName(report && report.characters);
    var all = Object.keys(l).concat(Object.keys(r).filter(function (n) { return !l[n]; }));
    var order = { leader: 0, member: 1, solo: 2, merchant: 3 };
    return all.map(function (n) { return { name: n, live: l[n] || null, run: r[n] || null }; }).sort(function (a, b) {
      var ra = order[(a.live && a.live.role) || (a.run && a.run.role)] ?? 9, rb = order[(b.live && b.live.role) || (b.run && b.run.role)] ?? 9;
      return ra - rb || a.name.localeCompare(b.name);
    });
  }
  function state(c, now) {
    var t = c.live ? c.live.at : c.run && c.run.beatAt;
    var age = t ? now - t : null;
    var dead = (c.live && c.live.rip) || (c.run && c.run.rip);
    return { age: age, cls: dead ? "bad" : age == null || age > 120000 ? "bad" : age > 30000 ? "warn" : "ok", dead: dead };
  }
  function doingText(L) {
    if (!L) return "";
    var parts = [];
    if (L.event && L.event.name) parts.push("event: " + monName(L.event.monster || L.event.name));
    else if (L.farm && L.farm.monster) parts.push("farm: " + monName(L.farm.monster));
    if (L.goal && L.goal.kind) parts.push("team goal: " + L.goal.kind + (L.goal.name ? " " + monName(L.goal.name) : ""));
    return parts.join(" · ");
  }

  // ---- pages ----
  function fact(title, value, cls) { return "<div class='card'><div class='muted small'>" + esc(title) + "</div><div class='" + (cls || "") + "'>" + value + "</div></div>"; }

  function allDrops() {
    var out = [];
    ((live && live.characters) || []).forEach(function (c) { (c.drops || []).forEach(function (d) { out.push({ who: c.name, d: d }); }); });
    return out.sort(function (a, b) { return b.d.t - a.d.t; });
  }
  function dropLine(x, showWho) {
    var d = x.d;
    return "<li><span class='time'>" + hhmm(d.t) + "</span>" + (showWho ? "<b>" + esc(x.who) + "</b> " : "") +
      "<span class='muted'>" + esc(monName(d.from)) + "</span> " +
      (d.items || []).map(function (i) { return "<span class='chip'>" + esc(itemText(i)) + "</span>"; }).join("") +
      (d.gold ? " <span class='gold'>" + human(d.gold) + " gold</span>" : "") + "</li>";
  }
  function latestDrops(n, who) {
    var list = allDrops().filter(function (x) { return !who || x.who === who; }).slice(0, n);
    return "<section><h3>Latest drops" + (n ? "" : "") + " <a class='small' href='#/drops'>all</a></h3><div class='card'><ul class='list'>" +
      (list.length ? list.map(function (x) { return dropLine(x, !who); }).join("") : "<li class='muted'>none yet</li>") + "</ul></div></section>";
  }

  function characterPage(name, now) {
    var c = characters().filter(function (x) { return x.name === name; })[0];
    if (!c || !c.live) return "<p><a href='#/'>← Overview</a></p><div class='card muted'>No state file for " + esc(name) + " yet.</div>";
    var L = c.live, s = state(c, now);
    var head = "<p><a href='#/'>← Overview</a></p><div class='card'><h2><span><span class='dot bg-" + s.cls + "'></span>" + esc(L.name) + "</span><span class='pill'>" + esc(L.role || "?") + "</span></h2>" +
      "<div class='muted small'>" + esc(L.ctype) + " · level " + L.level + " · " + esc(L.server) + " · " + esc(mapName(L.map)) + " " + L.x + "," + L.y + (L.party ? " · party " + esc(L.party) : "") + "</div>" +
      bar("xp", L.xp, L.max_xp, human(L.xp) + " / " + human(L.max_xp) + " XP (" + pct(L.xp, L.max_xp).toFixed(1) + " %)") +
      "<div class='row small'><span class='muted'>XP/h · level-up in</span><span>" + human(L.xpPerHour) + " · " + dur(L.levelUpInMs) + "</span></div>" +
      "<div class='row small'><span class='muted'>gold</span><span class='gold'>" + human(L.gold) + "</span></div>" +
      bar("hp", L.hp, L.max_hp, "HP " + L.hp + " / " + L.max_hp) + bar("mp", L.mp, L.max_mp, "MP " + L.mp + " / " + L.max_mp) +
      "<div class='doing'>" + esc(L.status || "") + (doingText(L) ? "<div class='muted'>" + esc(doingText(L)) + "</div>" : "") + "</div></div>";
    // Gear and bag like the game's character sheet and inventory (4 x 4 slots, 7 columns); a tap shows the item's name.
    var slots = L.slots || {};
    var extra = Object.keys(slots).filter(function (k) { return !GEAR_ROWS.some(function (r) { return r.indexOf(k) >= 0; }); });
    var gear = "<div class='gamebox'><div class='boxtitle'>Gear</div>" + GEAR_ROWS.map(function (r) {
      return "<div class='slotrow'>" + r.map(function (k) { return cell(slots[k] || null, SHADES[k]); }).join("") + "</div>";
    }).join("") + (extra.length ? "<div class='slotrow'>" + extra.map(function (k) { return cell(slots[k]); }).join("") + "</div>" : "") + "</div>";
    var cells = (L.items || []).slice();
    while (cells.length < (L.isize || 42)) cells.push(null);
    var used = cells.filter(Boolean).length;
    var bag = "<div class='gamebox'><div class='boxtitle'>Bag <span class='muted'>" + used + " / " + cells.length + "</span></div><div class='inv'>" +
      cells.map(function (i) { return cell(i); }).join("") + "</div></div>";
    var sheet = "<section><div class='sheet'>" + gear + bag + "</div><div id='picked' class='picked muted small'>Tap an item for its name.</div></section>";
    var journal = "<section><h3>Journal</h3><div class='card'><ul class='list'>" + ((L.journal || []).slice().reverse().map(function (j) {
      return "<li><span class='time'>" + hhmm(j[0]) + "</span>" + esc(j[1]) + "</li>";
    }).join("") || "<li class='muted'>empty</li>") + "</ul></div></section>";
    return head + sheet + latestDrops(20, L.name) + journal;
  }

  function dropsPage() {
    var all = allDrops();
    var who = dropFilter.who, text = dropFilter.text.toLowerCase();
    var list = all.filter(function (x) {
      if (who && x.who !== who) return false;
      if (!text) return true;
      var hay = (monName(x.d.from) + " " + (x.d.items || []).map(function (i) { return itemName(i.name) + " " + i.name; }).join(" ")).toLowerCase();
      return hay.indexOf(text) >= 0;
    });
    var opts = ["<option value=''>everyone</option>"].concat(((live && live.characters) || []).map(function (c) {
      return "<option" + (c.name === who ? " selected" : "") + ">" + esc(c.name) + "</option>";
    }));
    return "<div class='filters'><select id='f-who'>" + opts.join("") + "</select><input id='f-text' placeholder='item or monster' value='" + esc(dropFilter.text) + "'></div>" +
      "<div class='card'><ul class='list'>" + (list.length ? list.slice(0, 300).map(function (x) { return dropLine(x, true); }).join("") : "<li class='muted'>no drops" + (all.length ? " for this filter" : " yet") + "</li>") +
      "</ul></div><p class='muted small'>The last 50 drops per character since its bot started - the items we looted and our own gold from each chest of the party (each fighter's real share).</p>";
  }

  function runPage(now) {
    if (!report || !report.start) return "<div class='card muted'>caracAL has no log yet.</div>";
    var d = report, f = [];
    if (d.merchantGold) f.push(fact("Merchant gold", "<span class='gold'>" + human(d.merchantGold.now) + "</span> <span class='muted small'>(" + (d.merchantGold.change >= 0 ? "+" : "") + human(d.merchantGold.change) + " since " + hhmm(d.merchantGold.since) + ")</span>"));
    if (d.ponty) f.push(fact("Last Ponty round", hhmm(d.ponty.at) + " · " + d.ponty.servers + " servers · bought " + d.ponty.bought));
    f.push(fact("Deaths", d.deaths.count ? "<span class='bad'>" + d.deaths.count + "</span> <span class='muted small'>(last " + hhmm(d.deaths.last.t) + ")</span>" : "<span class='ok'>none</span>"));
    f.push(fact("Errors", d.errors.last ? "<span class='warn'>" + d.errors.caught + " caught" + (d.errors.process ? ", " + d.errors.process + " process" : "") + "</span> <span class='muted small'>(last " + hhmm(d.errors.last.t) + ")</span>" : "<span class='ok'>none</span>"));
    var starts = "<section><h3>Starts</h3><div class='card'><ul class='list'>" + d.characters.map(function (c) {
      var r = c.restarts, p = [];
      if (r.hops) p.push(r.hops + " server hops"); if (r.takes) p.push(r.takes + " take"); if (r.watchdog) p.push(r.watchdog + " watchdog"); if (r.retries) p.push(r.retries + " login retries"); if (r.unplanned) p.push("<span class='bad'>" + r.unplanned + " unplanned</span>");
      return "<li><b>" + esc(c.name) + "</b> " + c.starts + " <span class='muted'>" + (p.length ? "(" + p.join(", ") + ")" : "(the first start only)") + "</span></li>";
    }).join("") + "</ul></div></section>";
    var w = d.warnings.last || [];
    var warn = "<section><h3>Last warnings <span class='muted small'>" + d.warnings.count + " in all</span></h3><div class='card'><ul class='list'>" +
      (w.length ? w.slice().reverse().map(function (x) { return "<li><span class='time'>" + hhmm(x.t) + "</span>" + esc(x.msg) + "</li>"; }).join("") : "<li class='muted'>none</li>") + "</ul></div></section>";
    var last = d.deaths.last ? "<section><h3>Last death</h3><div class='card small'>" + esc(d.deaths.last.msg) + "</div></section>" : "";
    var err = d.errors.last ? "<section><h3>Last error</h3><div class='card small'>" + esc(d.errors.last.msg) + "</div></section>" : "";
    return "<div class='facts'>" + f.join("") + "</div>" + starts + last + err + warn;
  }

  // ---- Control (phase D): live settings and actions, with the password from headless.json ----
  var steer = null, steerMsg = "";
  function post(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Viz": "1" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; }); });
  }
  function sendCmd(body, label) {
    steerMsg = "sending " + label + " …"; render();
    post("/api/command", body).then(function () { steerMsg = label + " - sent, the bots take it within ~2 s"; loadSteer(); setTimeout(loadSteer, 3000); })
      .catch(function (e) { steerMsg = label + " failed: " + e.message; render(); });
  }
  function effective(key) {
    if (!steer) return { value: null, live: false };
    if (Object.prototype.hasOwnProperty.call(steer.live, key)) return { value: steer.live[key], live: true };
    var p = /^events\.policy\.(.+)$/.exec(key);
    return { value: p ? steer.config.policy[p[1]] : steer.config[key], live: false };
  }
  function tag(e) { return e.live ? "<span class='pill live'>live</span>" : "<span class='pill'>config.js</span>"; }
  function onOff(key, title, hint) {
    var e = effective(key);
    return "<div class='ctl'><div><b>" + esc(title) + "</b> " + tag(e) + "<div class='muted small'>" + esc(hint) + "</div></div><div class='btns'>" +
      "<button data-set='" + key + "' data-val='true' class='" + (e.value === true ? "on" : "") + "'>On</button>" +
      "<button data-set='" + key + "' data-val='false' class='" + (e.value === false ? "on" : "") + "'>Off</button>" +
      (e.live ? "<button data-clear='" + key + "'>config.js</button>" : "") + "</div></div>";
  }
  function controlPage() {
    if (!steer) return "<div class='card muted'>loading…</div>";
    var head = steerMsg ? "<div class='card small' style='margin-bottom:12px'>" + esc(steerMsg) + "</div>" : "";
    if (!steer.canSteer) return head + "<div class='card'>Steering is off. Put a password into <b>headless.json</b> in the caracAL folder (<code>\"password\": \"…\"</code>) - the page asks for it then.</div>";
    if (!steer.loggedIn) return head + "<div class='card'><b>Log in to steer</b><div class='filters' style='margin-top:8px'><input id='pw' type='password' placeholder='password from headless.json' autocomplete='current-password'><button id='login'>Log in</button></div></div>";
    var farm = effective("targeting.farm");
    var farmBox = "<section><h3>Farm target (team)</h3><div class='card'><div class='ctl'><div><b>" + esc(farmText(farm.value)) + "</b> " + tag(farm) +
      "<div class='muted small'>Chosen on the <a href='#/control/monsters'>Monsters</a> page.</div></div></div></div></section>";
    var switches = "<section><h3>Switches</h3><div class='card'>" +
      onOff("events.enabled", "Events & bosses", "Every event and boss fight; off: the team only farms.") +
      onOff("hunts.enabled", "Daisy's Monster Hunts", "Hunts come before the farm target.") +
      onOff("merchantRole.pontyRound.enabled", "Ponty round", "The merchant's round over all servers.") +
      onOff("gearPlan.ladders.weapons", "Weapon ladders", "Weapons like the armor (Gear page); off: the old weapon lists and gear goals.") + "</div></section>";
    var bosses = Object.keys(steer.config.policy).sort(function (a, b) { return monName(a).localeCompare(monName(b)); }).map(function (b) {
      var key = "events.policy." + b, e = effective(key);
      return "<div class='ctl'><div><b>" + esc(monName(b)) + "</b> " + tag(e) + "</div><div class='btns'>" +
        "<button data-set='" + key + "' data-val='\"always\"' class='" + (e.value === "always" ? "on" : "") + "'>always</button>" +
        "<button data-set='" + key + "' data-val='\"never\"' class='" + (e.value === "never" ? "on" : "") + "'>never</button>" +
        (e.live ? "<button data-clear='" + key + "'>config.js</button>" : "") + "</div></div>";
    }).join("");
    var actions = "<section><h3>Actions</h3><div class='card'>" +
      "<div class='ctl'><div><b>Manual mode</b><div class='muted small'>You walk the leader (" + esc(steer.leader || "?") + ") yourself; the bot fights only what you start.</div></div><div class='btns'><button data-act='manual-on'>On</button><button data-act='manual-off'>Off</button></div></div>" +
      "<div class='ctl'><div><b>Ponty round now</b><div class='muted small'>The merchant starts one on its next check.</div></div><div class='btns'><button data-act='ponty'>Start</button></div></div>" +
      "<div class='ctl'><div><b>Hand a character to Steam</b><div class='muted small'>Release stops it in caracAL; take starts it again (close it in Steam first).</div></div><div class='btns'><select id='relsel'>" +
      (steer.characters || []).map(function (n) { return "<option>" + esc(n) + "</option>"; }).join("") + "</select><button data-act='release'>Release</button><button data-act='take'>Take</button></div></div>" +
      "</div></section>";
    var foot = "<p class='small muted'>Live settings stay until set back to config.js - also over restarts and deploys." +
      (steer.liveAt ? " Last change " + hhmm(steer.liveAt) + " by " + esc(steer.liveBy || "?") + "." : "") + " <a href='#' id='logout'>Log out</a></p>";
    return subnav("control") + head + farmBox + switches + "<section><h3>Bosses & events</h3><div class='card'>" + bosses + "</div></section>" + actions + foot;
  }
  function wireControl() {
    var pw = document.getElementById("pw"), login = document.getElementById("login");
    if (login) {
      var go = function () {
        post("/api/login", { password: pw.value }).then(function () { pw.blur(); steerMsg = "logged in"; loadSteer(); })
          .catch(function (e) { steerMsg = e.message; render(); });
      };
      login.onclick = go;
      pw.onkeydown = function (e) { if (e.key === "Enter") go(); };
    }
    var out = document.getElementById("logout");
    if (out) out.onclick = function (e) { e.preventDefault(); post("/api/logout").then(function () { steerMsg = "logged out"; loadSteer(); }); };
    document.querySelectorAll("#page [data-set]").forEach(function (b) {
      b.onclick = function () { var k = b.getAttribute("data-set"), v = JSON.parse(b.getAttribute("data-val")); sendCmd({ cmd: "set", key: k, value: v }, k + " = " + v); };
    });
    document.querySelectorAll("#page [data-clear]").forEach(function (b) {
      b.onclick = function () { var k = b.getAttribute("data-clear"); sendCmd({ cmd: "clear", key: k }, k + " back to config.js"); };
    });
    document.querySelectorAll("#page [data-act]").forEach(function (b) {
      b.onclick = function () {
        var a = b.getAttribute("data-act"), who = (document.getElementById("relsel") || {}).value;
        if (a === "manual-on" || a === "manual-off") sendCmd({ cmd: "manual", on: a === "manual-on" }, "manual mode " + (a === "manual-on" ? "on" : "off"));
        else if (a === "ponty") sendCmd({ cmd: "ponty" }, "Ponty round");
        else if ((a === "release" || a === "take") && confirm((a === "release" ? "Release " : "Take ") + who + "?")) sendCmd({ cmd: a, name: who }, a + " " + who);
      };
    });
  }
  function loadSteer() {
    getJson("/api/settings").then(function (s) { steer = s; render(); }).catch(function (e) { steerMsg = "settings: " + e.message; render(); });
  }

  // ---- Monsters (Control): every monster with its picture; tap to pick, the picks in order become the farm list ----
  var monsters = null, farmPick = null, monFilter = { text: "", reach: false, safe: false, sort: "hp" }, model = null;
  var md = function (k) { return model && model.monsters ? model.monsters[k] : null; };
  function farmText(v) {
    if (v == null) return "the bot decides";
    return (Array.isArray(v) ? v : [v]).map(function (k, i) { return (Array.isArray(v) ? i + 1 + ". " : "") + monName(k) + " (" + k + ")"; }).join(", ");
  }
  function subnav(on) {
    return "<div class='subnav'><a href='#/control'" + (on === "control" ? " class='on'" : "") + ">Switches</a><a href='#/control/monsters'" + (on === "monsters" ? " class='on'" : "") + ">Monsters</a><a href='#/control/items'" + (on === "items" ? " class='on'" : "") + ">Items</a><a href='#/control/lists'" + (on === "lists" ? " class='on'" : "") + ">Lists</a></div>";
  }
  function monPicture(m, box) {
    var s = m.sprite;
    if (!s) return "<div class='mpic none'>no picture</div>";
    var k = Math.min(3, box / s.h, 110 / s.w); // the game shows them at 1.5x - a little bigger here
    return "<div class='mpic'><div class='msprite' style='width:" + (s.w * k).toFixed(1) + "px;height:" + (s.h * k).toFixed(1) + "px;" +
      "background-image:url(/img/" + s.sheet + ".png);background-size:" + (s.W * k).toFixed(1) + "px " + (s.H * k).toFixed(1) + "px;" +
      "background-position:-" + (s.x * k).toFixed(1) + "px -" + (s.y * k).toFixed(1) + "px'></div></div>";
  }
  function monstersPage() {
    if (!monsters) return subnav("monsters") + "<div class='card muted'>loading…</div>";
    var farm = effective("targeting.farm");
    if (farmPick === null && steer) farmPick = farm.value == null ? [] : (Array.isArray(farm.value) ? farm.value.slice() : [farm.value]);
    var picks = farmPick || [];
    var can = steer && steer.canSteer && steer.loggedIn;
    var head = (steerMsg ? "<div class='card small' style='margin-bottom:12px'>" + esc(steerMsg) + "</div>" : "") +
      "<div class='card'><div class='ctl'><div><span class='muted small'>Farming now</span><div><b>" + esc(farmText(farm.value)) + "</b> " + tag(farm) + "</div>" +
      "<div class='muted small'>Hunts, Witch's Cipher and boss events still come first; with a list the bot takes the first one that isn't blocked.</div></div>" +
      (can ? "<div class='btns'>" + (farm.live ? "<button data-clear='targeting.farm'>config.js</button>" : "") + "<button id='decide'>the bot decides</button></div>" : "") + "</div></div>";
    var text = monFilter.text.toLowerCase();
    var keys = Object.keys(monsters).filter(function (k) {
      var m = monsters[k];
      if (monFilter.reach && m.reach !== "ok") return false;
      if (monFilter.safe && !(md(k) && md(k).ok)) return false;
      if (!text) return true;
      return (m.name + " " + k + " " + m.maps.map(mapName).join(" ")).toLowerCase().indexOf(text) >= 0;
    }).sort(function (a, b) {
      var A = monsters[a], B = monsters[b];
      if (monFilter.sort === "name") return A.name.localeCompare(B.name) || a.localeCompare(b);
      if (monFilter.sort === "xp") return (A.xp || 0) - (B.xp || 0);
      var est = function (k, f) { var x = md(k) || {}; return x[f] ? (x.walkLimited ? x[f] / 2 : x[f]) : -1; }; // walking-limited: an upper bound, ranked at half
      if (monFilter.sort === "gph") return est(b, "goldPerHour") - est(a, "goldPerHour");
      if (monFilter.sort === "xph") return est(b, "xpPerHour") - est(a, "xpPerHour");
      return (A.hp || 0) - (B.hp || 0);
    });
    var filters = "<div class='filters' style='margin-top:12px'><input id='m-text' placeholder='name, key or map' value='" + esc(monFilter.text) + "'>" +
      "<select id='m-sort'><option value='hp'" + (monFilter.sort === "hp" ? " selected" : "") + ">by HP</option><option value='xp'" + (monFilter.sort === "xp" ? " selected" : "") + ">by XP</option><option value='name'" + (monFilter.sort === "name" ? " selected" : "") + ">by name</option><option value='gph'" + (monFilter.sort === "gph" ? " selected" : "") + ">by gold/h (model)</option><option value='xph'" + (monFilter.sort === "xph" ? " selected" : "") + ">by XP/h (model)</option></select>" +
      "<label class='small check'><input id='m-safe' type='checkbox'" + (monFilter.safe ? " checked" : "") + "> safe only</label>" +
      "<label class='small check'><input id='m-reach' type='checkbox'" + (monFilter.reach ? " checked" : "") + "> reachable only</label></div>";
    var grid = "<div class='mgrid'>" + keys.map(function (k) {
      var m = monsters[k], at = picks.indexOf(k), ok = m.reach === "ok";
      return "<div class='mtile" + (ok ? "" : " off") + (at >= 0 ? " picked" : "") + "'" + (ok ? " data-mon='" + esc(k) + "'" : "") + " title='" + esc(ok ? m.name + " (" + k + ")" : m.reach) + "'>" +
        (at >= 0 ? "<span class='mnum'>" + (at + 1) + "</span>" : "") + monPicture(m, 64) +
        "<div class='mname'>" + esc(m.name) + "</div><div class='mkey'>" + esc(k) + "</div>" +
        "<div class='mstats'>" + (m.hp ? "HP " + human(m.hp) : "") + (m.xp ? " · XP " + human(m.xp) : "") + "</div>" + modelLines(k) +
        "<div class='mmaps'>" + (ok ? esc(m.maps.map(mapName).join(", ")) : "<span class='warn'>" + esc(m.reach) + "</span>") + "</div></div>";
    }).join("") + "</div>";
    var bar = "<div class='pickbar'><div class='picks'>" + (picks.length ? picks.map(function (k, i) { return "<span class='chip' data-unpick='" + esc(k) + "'>" + (i + 1) + ". " + esc(monName(k)) + " <span class='mkeyin'>" + esc(k) + "</span> ✕</span>"; }).join("") : "<span class='muted small'>Tap monsters to pick them; the order is the farm list's order.</span>") +
      "</div><div class='btns'>" + (picks.length ? "<button id='m-clear'>Clear</button>" : "") +
      (can ? "<button id='m-farm' class='on'" + (picks.length ? "" : " disabled") + ">Farm " + (picks.length > 1 ? "these (" + picks.length + ")" : "this") + "</button>" : "<a href='#/control'>Log in on Switches to steer</a>") + "</div></div>";
    return subnav("monsters") + head + filters + "<p class='muted small'>" + keys.length + " of " + Object.keys(monsters).length + " monsters; greyed ones can't be reached.</p>" + grid + bar;
  }
  function wireMonsters() {
    var t = document.getElementById("m-text"), so = document.getElementById("m-sort"), re = document.getElementById("m-reach");
    if (t) t.oninput = function () { monFilter.text = t.value; var pos = t.selectionStart; forceRender = true; render(); var n = document.getElementById("m-text"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
    if (so) so.onchange = function () { monFilter.sort = so.value; so.blur(); render(); };
    if (re) re.onchange = function () { monFilter.reach = re.checked; re.blur(); render(); };
    var sf = document.getElementById("m-safe");
    if (sf) sf.onchange = function () { monFilter.safe = sf.checked; sf.blur(); render(); };
    document.querySelectorAll("#page [data-mon]").forEach(function (el) {
      el.onclick = function () {
        if (!farmPick) farmPick = [];
        var k = el.getAttribute("data-mon"), at = farmPick.indexOf(k);
        if (at >= 0) farmPick.splice(at, 1); else if (farmPick.length < 10) farmPick.push(k);
        forceRender = true; render();
      };
    });
    document.querySelectorAll("#page [data-unpick]").forEach(function (el) {
      el.onclick = function () { if (farmPick) farmPick.splice(farmPick.indexOf(el.getAttribute("data-unpick")), 1); render(); };
    });
    var c = document.getElementById("m-clear");
    if (c) c.onclick = function () { farmPick = []; render(); };
    var f = document.getElementById("m-farm");
    if (f) f.onclick = function () {
      if (!farmPick || !farmPick.length) return;
      var v = farmPick.length === 1 ? farmPick[0] : farmPick.slice();
      sendCmd({ cmd: "set", key: "targeting.farm", value: v }, "farm " + farmText(v));
    };
    var d = document.getElementById("decide");
    if (d) d.onclick = function () { farmPick = []; sendCmd({ cmd: "set", key: "targeting.farm", value: null }, "farm target: the bot decides"); };
  }
  // The leader's team model on a tile (phase E): safe or why not, abilities, model kills / XP / gold per hour, farmed time.
  function modelLines(k) {
    var x = md(k);
    if (!x) return monsters[k] && monsters[k].reach === "ok" ? "<div class='mmodel muted'>no model yet</div>" : "";
    var badge = x.ok ? "<span class='safe ok'>✓ safe</span>" : "<span class='safe bad' title='" + esc(x.why || "") + "'>✗ " + esc(shortWhy(x.why)) + "</span>";
    return "<div class='mmodel'>" + badge +
      (x.abilities && x.abilities.length ? "<div class='mabil'>" + x.abilities.map(esc).join(", ") + "</div>" : "") +
      (x.goldPerHour ? "<div><span class='gold'>" + (x.walkLimited ? "≤ " : "") + human(x.goldPerHour) + " gold/h</span></div>" : "") +
      (x.xpPerHour ? "<div>" + (x.walkLimited ? "≤ " : "") + human(x.xpPerHour) + " XP/h · " + human(x.killsPerHour) + " kills/h</div>" : "") +
      (x.walkLimited ? "<div class='muted' title='The team kills it faster than it walks to the next one: walking and respawns decide.'>walking-limited</div>" : "") +
      (x.respawnLimited ? "<div class='warn' title='The map's spawns give fewer kills than the team could make: the numbers are capped at count x 3600 / respawn.'>respawn-limited</div>" : "") +
      (x.farmedMs ? "<div class='muted'>farmed " + dur(x.farmedMs) + "</div>" : "") + "</div>";
  }
  function shortWhy(w) { w = String(w || "not safe"); return w.length > 38 ? w.slice(0, 36) + "…" : w; }
  function loadModel() {
    getJson("/api/model").then(function (m) { model = m; }).catch(function () { /* tiles without the model */ });
  }

  // ---- Lists (Control, 2026-12-03): what the merchant sells to the NPC, what is exchanged or held ----
  var lists = null, listDraft = null, listText = "", holdText = "";
  var SELL_KEY = "merchantRole.sellLive.", HOLD_KEY = "workshop.exchange.holdLive.";
  function loadLists() { getJson("/api/lists").then(function (l) { lists = l; render(); }).catch(function (e) { steerMsg = "lists: " + e.message; render(); }); }
  function ownedOf(name) { return (lists.stock[name] || []).reduce(function (s, x) { return s + x[1]; }, 0); }
  // At most this many copies go: not locked, no title (but the entry's own), up to maxLevel, above keep. Copies a fighter
  // wishes for or a ladder keeps stay on top of that - only the bot knows those.
  function sellCount(name, keep, maxLevel, titles) {
    var fit = (lists.stock[name] || []).reduce(function (s, x) { return s + (x[0] <= maxLevel && !x[3] && (!x[2] || (titles || []).indexOf(x[2]) >= 0) ? x[1] : 0); }, 0);
    return Math.max(0, Math.min(fit, ownedOf(name) - keep));
  }
  function draftText() {
    var n = sellCount(listDraft.name, listDraft.keep, listDraft.maxLevel, listDraft.titles);
    return "We hold " + ownedOf(listDraft.name) + " - up to " + n + " would be sold" + (n ? ", about " + human(n * (lists.price[listDraft.name] || 0)) + " gold at +0 prices" : "") + ".";
  }
  function listsPage() {
    if (!lists) return subnav("lists") + "<div class='card muted'>loading…</div>";
    var can = steer && steer.canSteer && steer.loggedIn;
    var head = (steerMsg ? "<div class='card small' style='margin-bottom:12px'>" + esc(steerMsg) + "</div>" : "") +
      (can ? "" : "<div class='card small' style='margin-bottom:12px'><a href='#/control'>Log in on Switches</a> to change the lists.</div>");
    var pill = function (live) { return live ? "<span class='pill live'>live</span>" : "<span class='pill'>config.js</span>"; };
    var row = function (name, info, btns) {
      return "<div class='ctl'><div class='itemhead'>" + cell({ name: name, level: 0, q: 1 }) + "<div><b>" + esc(itemName(name)) + "</b> <span class='mkey'>" + esc(name) + "</span> " + info + "</div></div>" + (can ? "<div class='btns'>" + btns + "</div>" : "") + "</div>";
    };
    var byItem = function (a, b) { return itemName(a.name).localeCompare(itemName(b.name)); };
    var search = function (text) {
      return !can || !text ? [] : Object.keys(names.items).filter(function (k) { return (names.items[k] + " " + k).toLowerCase().indexOf(text.toLowerCase()) >= 0; })
        .sort(function (a, b) { return names.items[a].localeCompare(names.items[b]) || a.localeCompare(b); });
    };
    var addBox = function (id, attr, text, hint) { // a search field and what it finds, tap to pick
      var found = search(text);
      return !can ? "" : "<div class='filters'><input id='" + id + "' placeholder='" + hint + "' value='" + esc(text) + "'></div>" +
        (found.length ? "<div class='igrid' style='margin-bottom:10px'>" + found.slice(0, 40).map(function (k) { return "<div class='icell' " + attr + "='" + esc(k) + "' title='" + esc(names.items[k] + " (" + k + ")") + "'>" + cell({ name: k, level: 0, q: 1 }) + "<div class='iname'>" + esc(names.items[k]) + "</div></div>"; }).join("") + "</div>" + (found.length > 40 ? "<p class='muted small'>" + found.length + " items - type more to narrow down.</p>" : "") : "");
    };
    var crafts = function (list) { return !list.length ? "" : " · for " + list.slice(0, 4).map(itemName).join(", ") + (list.length > 4 ? " and " + (list.length - 4) + " more" : ""); };
    var exBox = "<section><h3>Exchange or hold <span class='muted small'>held: not exchanged, not opened, not used for crafting</span></h3>" + addBox("h-text", "data-hadd", holdText, "hold an item: name or key") + "<div class='card'>" + lists.exchange.slice().sort(byItem).map(function (x) {
      var open = x.onDemand ? "onDemand" : "exchange";
      var what = !x.canExchange ? (x.state === "hold" ? "held" : "used for crafting") : { hold: "held", onDemand: "opened when a wished item comes out of it", exchange: x.elixirs ? "exchanged while the team's elixirs are short" : "exchanged", off: "not exchanged" }[x.state];
      return row(x.name, (x.state === "off" ? "" : pill(x.live)) + "<div class='muted small'>" + what + " · we hold " + human(x.q) + (x.need > 1 ? " (" + x.need + " per exchange)" : "") + esc(crafts(x.usedIn)) + "</div>",
        (!x.canExchange ? (x.state === "hold" ? "" : "<button data-hold='true' data-name='" + esc(x.name) + "'>hold</button>") +
          (x.live ? "<button data-lclear='" + HOLD_KEY + esc(x.name) + "' data-name='" + esc(x.name) + "'>" + (x.inConfig ? "config.js" : "Remove") + "</button>" : "<button data-hold='false' data-name='" + esc(x.name) + "'>use</button>") :
        "<button data-hold='false' data-name='" + esc(x.name) + "' class='" + (x.state === open ? "on" : "") + "'>" + (x.onDemand ? "on demand" : "exchange") + "</button>" +
        "<button data-hold='true' data-name='" + esc(x.name) + "' class='" + (x.state === "hold" ? "on" : "") + "'>hold</button>" +
        (x.live ? "<button data-lclear='" + HOLD_KEY + esc(x.name) + "' data-name='" + esc(x.name) + "'>config.js</button>" : "")));
    }).join("") + "</div></section>";
    var edit = !can ? "" : listDraft ? "<section><h3>Sell entry</h3><div class='card'><div class='itemhead'>" + cell({ name: listDraft.name, level: 0, q: 1 }) + "<div><b>" + esc(itemName(listDraft.name)) + "</b> <span class='mkey'>" + esc(listDraft.name) + "</span><div class='muted small' id='l-est'>" + esc(draftText()) + "</div></div></div>" +
        "<div class='filters' style='margin-top:10px'><label class='check'>keep <input id='l-keep' class='lnum' type='number' min='0' max='99999' value='" + listDraft.keep + "'></label><label class='check'>sell up to + <input id='l-max' class='lnum' type='number' min='0' max='15' value='" + listDraft.maxLevel + "'></label><button id='l-save' class='on'>Save</button><button id='l-cancel'>Cancel</button></div>" +
        "<div class='muted small'>Selling starts " + Math.round(lists.waitMs / 60000) + " minutes after saving; until then no copy is sold.</div></div></section>" : "";
    var add = addBox("l-text", "data-ledit", listText, "add an item: name or key");
    var sellBox = "<section><h3>Sold to the NPC <span class='muted small'>bank seen " + (lists.bankAt ? hhmm(lists.bankAt) : "–") + "</span></h3>" + add + "<div class='card'>" + lists.sell.filter(function (x) { return !x.removed; }).sort(byItem).map(function (x) {
      var r = x.rule, n = r ? sellCount(x.name, r.keep, r.maxLevel, r.titles) : 0;
      var what = x.never ? "never sold" : !r ? "no entry any more" : "up to +" + r.maxLevel + (r.keep ? ", keeps " + r.keep : "") + (r.titles.length ? ", also titled " + r.titles.join(", ") : "");
      return row(x.name, pill(x.live) + (x.waitUntil ? " <span class='warn small'>" + (r ? "selling starts " : "protected until ") + hhmm(x.waitUntil) + "</span>" : "") +
        "<div class='muted small'>" + esc(what) + " · we hold " + human(ownedOf(x.name)) + (n ? ", up to " + human(n) + " to sell" : "") + "</div>",
        "<button data-ledit='" + esc(x.name) + "'>Edit</button>" + (x.never ? "" : "<button data-lnever='" + esc(x.name) + "'>Never sell</button>") +
        (x.live ? "<button data-lclear='" + SELL_KEY + esc(x.name) + "' data-name='" + esc(x.name) + "'>" + (x.inConfig ? "config.js" : "Remove") + "</button>" : "") +
        (x.inConfig ? "<button data-lremove='" + esc(x.name) + "'>Remove</button>" : ""));
    }).join("") + "</div></section>";
    var gone = lists.sell.filter(function (x) { return x.removed; }).sort(byItem);
    if (gone.length) sellBox += "<section><h3>Removed from the sell list <span class='muted small'>no entry; the merchant's other sell rules still count</span></h3><div class='card'>" + gone.map(function (x) {
      return row(x.name, (x.waitUntil ? "<span class='warn small'>protected until " + hhmm(x.waitUntil) + "</span>" : "") + "<div class='muted small'>we hold " + human(ownedOf(x.name)) + "</div>",
        "<button data-lclear='" + SELL_KEY + esc(x.name) + "' data-name='" + esc(x.name) + "'>" + (x.inConfig ? "Restore" : "Clear") + "</button><button data-lnever='" + esc(x.name) + "'>Never sell</button>");
    }).join("") + "</div></section>";
    var foot = "<p class='small muted'>Never sold, whatever the list says: locked and shiny copies, pieces a fighter wishes for, the ladders' stock. Without an entry the merchant also sells armor no ladder needs any more, spare Rings of Small Joys, outgrown shop gear and potions, and things a shop sells anyway; \"Never sell\" stops those too. The numbers are the most that can go.</p>";
    return subnav("lists") + head + edit + sellBox + exBox + foot;
  }
  function wireLists() {
    var redraw = function () { forceRender = true; render(); };
    var send = function (body, label) {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // a focused field keeps the page from redrawing
      sendCmd(body, label); setTimeout(loadLists, 3000);
    };
    var each = function (sel, fn) { document.querySelectorAll("#page " + sel).forEach(function (el) { el.onclick = function () { fn(el); }; }); };
    [["l-text", function (v) { listText = v; }], ["h-text", function (v) { holdText = v; }]].forEach(function (f) {
      var t = document.getElementById(f[0]);
      if (t) t.oninput = function () { f[1](t.value); var pos = t.selectionStart; redraw(); var n = document.getElementById(f[0]); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
    });
    each("[data-hadd]", function (el) {
      var n = el.getAttribute("data-hadd"), used = lists.usedIn[n] || [];
      if (!confirm("Hold " + itemName(n) + " (" + n + ")? We hold " + ownedOf(n) + ". It is not exchanged, opened or crafted with until you take it off." + (used.length ? "\nNot crafted meanwhile: " + used.map(itemName).join(", ") + "." : "\nNo recipe uses it."))) return;
      holdText = ""; redraw();
      send({ cmd: "set", key: HOLD_KEY + n, value: true }, itemName(n) + " held");
    });
    each("[data-ledit]", function (el) {
      var name = el.getAttribute("data-ledit"), x = lists.sell.filter(function (s) { return s.name === name; })[0], r = (x && x.rule) || { keep: 0, maxLevel: 0, titles: [] };
      listDraft = { name: name, keep: r.keep, maxLevel: r.maxLevel, titles: r.titles };
      listText = ""; redraw(); window.scrollTo(0, 0);
    });
    [["l-keep", "keep", 99999], ["l-max", "maxLevel", 15]].forEach(function (f) {
      var el = document.getElementById(f[0]);
      if (el) el.oninput = function () { listDraft[f[1]] = el.value.trim() === "" ? NaN : Number(el.value); document.getElementById("l-est").textContent = draftOk() ? draftText() : "whole numbers only: keep 0-99999, level 0-15"; };
    });
    var draftOk = function () { var ok = function (n, max) { return Math.floor(n) === n && n >= 0 && n <= max; }; return ok(listDraft.keep, 99999) && ok(listDraft.maxLevel, 15); };
    var save = document.getElementById("l-save"), cancel = document.getElementById("l-cancel");
    if (cancel) cancel.onclick = function () { listDraft = null; redraw(); };
    if (save) save.onclick = function () {
      if (!draftOk()) return;
      if (!confirm("Sell " + itemName(listDraft.name) + " (" + listDraft.name + ") up to +" + listDraft.maxLevel + ", keep " + listDraft.keep + "?\n" + draftText() + "\nStarts in " + Math.round(lists.waitMs / 60000) + " minutes. A sale can't be undone.")) return;
      var d = listDraft; listDraft = null;
      send({ cmd: "set", key: SELL_KEY + d.name, value: { keep: d.keep, maxLevel: d.maxLevel } }, "sell " + itemName(d.name));
    };
    each("[data-lnever]", function (el) { var n = el.getAttribute("data-lnever"); send({ cmd: "set", key: SELL_KEY + n, value: false }, "never sell " + itemName(n)); });
    each("[data-lremove]", function (el) {
      var n = el.getAttribute("data-lremove");
      if (!confirm("Remove " + itemName(n) + " (" + n + ") from the sell list? The merchant's other sell rules still count; \"Never sell\" stops those too.")) return;
      send({ cmd: "set", key: SELL_KEY + n, value: "off" }, itemName(n) + " off the sell list");
    });
    each("[data-lclear]", function (el) { send({ cmd: "clear", key: el.getAttribute("data-lclear") }, itemName(el.getAttribute("data-name")) + " back to config.js"); });
    each("[data-hold]", function (el) {
      var n = el.getAttribute("data-name"), hold = el.getAttribute("data-hold") === "true", x = lists.exchange.filter(function (e) { return e.name === n; })[0];
      if (!hold && x.canExchange && !confirm((x.onDemand ? "Open " : "Exchange ") + itemName(n) + (x.onDemand ? " on demand" : "") + "? We hold " + x.q + ". An exchange can't be undone.")) return;
      send({ cmd: "set", key: HOLD_KEY + n, value: hold }, itemName(n) + (hold ? " held" : !x.canExchange ? " used for crafting" : x.onDemand ? " on demand" : " exchanged"));
    });
  }

  // ---- Items (Control): every item; tap one for where it drops; "Farm this item" sets its best sources as the farm list ----
  var itemFilter = { text: "" }, itemSel = null, itemInfo = null, itemLoading = false;
  function itemsPage() {
    var can = steer && steer.canSteer && steer.loggedIn;
    var head = steerMsg ? "<div class='card small' style='margin-bottom:12px'>" + esc(steerMsg) + "</div>" : "";
    var text = itemFilter.text.toLowerCase();
    var keys = Object.keys(names.items).filter(function (k) {
      return !text || (names.items[k] + " " + k).toLowerCase().indexOf(text) >= 0;
    }).sort(function (a, b) { return names.items[a].localeCompare(names.items[b]) || a.localeCompare(b); });
    var detail = "";
    if (itemSel) {
      var name = itemName(itemSel);
      if (itemLoading || !itemInfo || itemInfo.item !== itemSel) detail = "<div class='card'><b>" + esc(name) + "</b> <span class='muted small'>loading…</span></div>";
      else {
        var reach = itemInfo.sources.filter(function (x) { return x.reach === "ok"; });
        var best = bestSources(itemInfo.sources);
        detail = "<div class='card'><div class='ctl'><div class='itemhead'>" + cell({ name: itemSel, level: 0, q: 1 }) + "<div><b>" + esc(name) + "</b> <span class='mkey'>" + esc(itemSel) + "</span>" +
          "<div class='muted small'>" + itemInfo.sources.length + " sources, " + reach.length + " reachable" + (itemInfo.modelAt ? "" : " - no team model yet (hours per copy missing)") + "</div></div></div>" +
          "<div class='btns'>" + (can && best.length ? "<button class='on' id='i-farm'>Farm this item (" + best.map(function (x) { return x.monster; }).join(", ") + ")</button>" : (best.length ? "<a href='#/control'>Log in on Switches to steer</a>" : "<span class='muted small'>no sensible farm spot: no safe source within 30 days per copy" + fastestSafe(itemInfo.sources) + "</span>")) + "</div></div>" +
          "<table class='srcs'><tr><th>monster</th><th>per kill</th><th>kills/h</th><th>per copy</th><th></th></tr>" +
          itemInfo.sources.slice(0, 40).map(function (x) {
            var m = monsters && monsters[x.monster];
            return "<tr class='" + (x.reach === "ok" ? "" : "off") + "'><td>" + (m ? "<span class='srcpic'>" + monPicture(m, 28) + "</span>" : "") + "<b>" + esc(x.name) + "</b> <span class='mkey'>" + esc(x.monster) + "</span>" +
              (x.mapWide && !x.own ? " <span class='muted small'>(map-wide drop on " + esc(mapName(x.mapName)) + ")</span>" : "") + "</td>" +
              "<td>" + chance(x.perKill) + "</td><td>" + (x.killsPerHour ? human(x.killsPerHour) : "–") + "</td><td>" + (x.hoursPerCopy ? dur(x.hoursPerCopy * 3600000) : "–") + "</td>" +
              "<td class='small'>" + (x.reach !== "ok" ? "<span class='warn'>" + esc(x.reach) + "</span>" : x.safe === false ? "<span class='bad' title='" + esc(x.why || "") + "'>✗ " + esc(shortWhy(x.why)) + "</span>" : x.safe ? "<span class='ok'>✓ safe</span>" : "") + "</td></tr>";
          }).join("") + "</table></div>";
      }
    }
    var grid = "<div class='igrid'>" + keys.slice(0, 400).map(function (k) {
      return "<div class='icell" + (k === itemSel ? " sel" : "") + "' data-item='" + esc(k) + "' title='" + esc(names.items[k] + " (" + k + ")") + "'>" + cell({ name: k, level: 0, q: 1 }) + "<div class='iname'>" + esc(names.items[k]) + "</div></div>";
    }).join("") + "</div>" + (keys.length > 400 ? "<p class='muted small'>" + keys.length + " items - search to narrow down.</p>" : "");
    return subnav("items") + head + detail + "<div class='filters' style='margin-top:12px'><input id='i-text' placeholder='item name or key' value='" + esc(itemFilter.text) + "'></div>" +
      "<p class='muted small'>" + keys.length + " items. Tap one to see where it drops - the same chances the bot's drop module uses (tables, chests, boxes, exchanges).</p>" + grid;
  }
  // the best farm sources: reachable, safe by the team check, at most 30 days per copy (else "Farm this item" would send
  // the team to a 1-in-900M spot - Super Mittens from xscorpions, 2026-11-30); fastest first, up to 3
  var MAX_HOURS_PER_COPY = 30 * 24;
  function bestSources(list) {
    return list.filter(function (x) { return x.reach === "ok" && x.safe === true && x.hoursPerCopy != null && x.hoursPerCopy <= MAX_HOURS_PER_COPY; }).sort(function (a, b) {
      return ((b.safe === true) - (a.safe === true)) || ((a.hoursPerCopy == null) - (b.hoursPerCopy == null)) || ((a.hoursPerCopy || 0) - (b.hoursPerCopy || 0)) || (b.perKill - a.perKill);
    }).slice(0, 3);
  }
  function fastestSafe(list) {
    var f = list.filter(function (x) { return x.reach === "ok" && x.safe === true && x.hoursPerCopy != null; }).sort(function (a, b) { return a.hoursPerCopy - b.hoursPerCopy; })[0];
    return f ? " (best safe: " + esc(f.name) + " " + esc(f.monster) + ", " + dur(f.hoursPerCopy * 3600000) + ")" : "";
  }
  function chance(p) {
    if (!(p > 0)) return "–";
    if (p >= 0.1) return (p * 100).toFixed(0) + " %";
    var n = 1 / p;
    return "1 in " + (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e4 ? Math.round(n / 1e3) + "k" : Math.round(n));
  }
  function wireItems() {
    var t = document.getElementById("i-text");
    if (t) t.oninput = function () { itemFilter.text = t.value; var pos = t.selectionStart; forceRender = true; render(); var n = document.getElementById("i-text"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
    document.querySelectorAll("#page [data-item]").forEach(function (el) {
      el.onclick = function () {
        itemSel = el.getAttribute("data-item"); itemLoading = true; forceRender = true; render(); window.scrollTo(0, 0);
        loadModel();
        getJson("/api/item?name=" + encodeURIComponent(itemSel)).then(function (i) { itemInfo = i; itemLoading = false; forceRender = true; render(); })
          .catch(function (e) { itemLoading = false; steerMsg = "item: " + e.message; render(); });
      };
    });
    var f = document.getElementById("i-farm");
    if (f) f.onclick = function () {
      var best = bestSources(itemInfo.sources).map(function (x) { return x.monster; });
      if (!best.length) return;
      farmPick = best.slice();
      var v = best.length === 1 ? best[0] : best;
      sendCmd({ cmd: "set", key: "targeting.farm", value: v }, "farm " + itemName(itemSel) + ": " + farmText(v));
    };
  }

  function loadMonsters() {
    if (monsters) return;
    getJson("/api/monsters").then(function (m) { monsters = m; render(); }).catch(function (e) { steerMsg = "monsters: " + e.message; render(); });
  }

  // ---- Gear (v1.240.75, player request 2026-12-01): ladders and swap sets per character / class, edited live ----
  // /api/gear: config.js's and the live values, the characters' classes and worn gear, the items per slot. A save sends
  // the whole slot (or the whole swap set list) as a live setting; the server and the bot check it like checkLadders.
  var gear = null, gearEdit = null, gearSearch = "";
  var SLOT_NAME = { helmet: "Helmet", chest: "Armor", pants: "Pants", gloves: "Gloves", shoes: "Shoes", cape: "Cape", mainhand: "Main hand",
    offhand: "Offhand", orb: "Orb", ring: "Rings", earring: "Earrings", amulet: "Amulet", belt: "Belt" };
  var clone = function (x) { return JSON.parse(JSON.stringify(x)); };
  // Does a "for" match this class / character? The server sends what each one matches, by the bot's rule (v1.240.103).
  function gMatches(f, ctype, name) {
    if (f == null) return true;
    var m = (gear && gear.match) || { classes: {}, chars: {} };
    var t = (name && m.chars[name]) || m.classes[ctype] || [ctype, name];
    return (Array.isArray(f) ? f : [f]).some(function (x) { return t.indexOf(x) >= 0; });
  }
  function forText(f) {
    if (f == null) return "everyone";
    return (Array.isArray(f) ? f : [f]).map(function (x) { return gear.groups[x] ? x + " (" + gear.groups[x].join(", ") + ")" : x; }).join(", ");
  }
  function resolveItem(n, ctype) { return String(n).replace("{stat}", (gear.mainStats || {})[ctype] || ""); }
  function fitsSlot(key, slot) { var it = gear.items[key]; return !!it && (it[2] || []).indexOf(slot) >= 0; } // the bot's rule, from the server (v1.240.103)
  function maxLevel(key) { var it = gear.items[key]; return it ? Math.max(0, it[1]) : 0; }
  function gearChar(name) {
    var cs = (gear && gear.characters) || [];
    return cs.filter(function (c) { return c.name === name; })[0] || cs.filter(function (c) { return c.name === (steer && steer.leader); })[0] || cs[0] || null;
  }
  function wornIn(c, slot) {
    var keys = slot === "ring" || slot === "earring" ? [slot + "1", slot + "2"] : [slot];
    return keys.map(function (k) { return c.slots[k]; }).filter(Boolean);
  }
  function canEdit() { return steer && steer.canSteer && steer.loggedIn; }
  // The ladder entry a character uses in a slot, and the class's own (first by class, a character entry skipped).
  function ladderEntry(slot, c) { var l = gear.slots[slot] || []; for (var i = 0; i < l.length; i++) if (gMatches(l[i].for, c.ctype, c.name)) return { i: i, e: l[i] }; return null; }
  function classEntry(slot, c) { var l = gear.slots[slot] || []; for (var i = 0; i < l.length; i++) if (gMatches(l[i].for, c.ctype, null)) return { i: i, e: l[i] }; return null; }
  function ownEntry(slot, c) { var l = gear.slots[slot] || []; for (var i = 0; i < l.length; i++) if (l[i].for === c.name) return { i: i, e: l[i] }; return null; }
  function setsOf(c) {
    var seen = {}, out = [];
    (gear.swapSets || []).forEach(function (s, i) { if (s && !seen[s.rule] && gMatches(s.for, c.ctype, c.name)) { seen[s.rule] = true; out.push({ i: i, s: s }); } });
    return out;
  }
  function liveTag(key) { return gear.live && Object.prototype.hasOwnProperty.call(gear.live, key) ? "<span class='pill live'>live</span>" : "<span class='pill'>config.js</span>"; }
  function scopeTag(f, c) { return "<span class='pill" + (f === c.name ? " own" : "") + "'>" + esc(f === c.name ? "only " + c.name : "for " + forText(f)) + "</span>"; }
  function rungBox(name, level, opts) {
    opts = opts || {};
    return "<div class='rung" + (opts.worn ? " worn" : "") + "'>" + cell({ name: name, level: level || 0 }) +
      (opts.badge ? "<span class='rbadge'>" + esc(opts.badge) + "</span>" : "") + "</div>";
  }
  function gearPage() {
    var head = steerMsg ? "<div class='card small' style='margin-bottom:12px'>" + esc(steerMsg) + "</div>" : "";
    if (!gear) return head + "<div class='card muted'>loading…</div>";
    var c = gearChar(route().name);
    if (!c) return head + "<div class='card muted'>No fighter has a state file yet.</div>";
    var tabs = "<div class='subnav'>" + gear.characters.map(function (x) {
      return "<a href='#/gear/" + encodeURIComponent(x.name) + "'" + (x.name === c.name ? " class='on'" : "") + ">" + esc(x.name) + " <span class='small'>" + esc(x.ctype) + "</span></a>";
    }).join("") + "</div>";
    var probs = gear.problems && gear.problems.length ? "<div class='card small warnbox'><b>Problems in the gear plan</b><ul class='list'>" + gear.problems.slice(0, 8).map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul></div>" : "";
    var login = canEdit() ? "" : "<div class='card small muted' style='margin-bottom:12px'>Watching only - <a href='#/control'>log in on Control</a> to edit.</div>";
    var wOff = gear.weaponsOn === false;
    var ladders = "<section><h3>Ladders <span class='muted small'>worst → best; the merchant builds the best rung that beats what is worn</span></h3>" +
      (wOff ? "<div class='card small warnbox'>Weapon ladders are off (Control → Switches): the main hand and a dual-wield offhand follow the old weapon lists.</div>" : "") +
      (gear.order.filter(function (s) { return gear.slots[s]; }).map(function (slot) { return ladderCard(slot, c); }).join("")) + "</section>";
    var sets = setsOf(c);
    var swaps = "<section><h3>Swap sets <span class='muted small'>worst → best, carried in the bag, put on when the class's rule says so</span></h3>" +
      sets.map(function (x) { return setCard(x, c); }).join("") +
      (gearEdit && gearEdit.kind === "set" && gearEdit.index === -1 ? setEditor(c) : "") +
      (canEdit() && !(gearEdit && gearEdit.kind === "set") ? "<button data-gact='addset'>+ Add swap set</button>" : "") +
      ("gearPlan.swapSets" in (gear.live || {}) && canEdit() ? " <button data-gclear='gearPlan.swapSets'>Swap sets back to config.js</button>" : "") + "</section>";
    var rm = Object.keys(gear.removed || {});
    var prot = rm.length ? "<p class='small muted'>Dropped off the plan, not sold until " + rm.map(function (n) { return esc(itemName(n)) + " (" + hhmm(gear.removed[n] + (gear.removedMs || 24 * 3600 * 1000)) + ")"; }).join(", ") + ".</p>" : "";
    return head + tabs + probs + login + "<div class='muted small'>" + esc(c.name) + " · " + esc(c.ctype) + " · level " + c.level + "</div>" + ladders + swaps + prot +
      "<div id='picked' class='picked muted small'>Tap an item for its name.</div>";
  }
  function ladderCard(slot, c) {
    var key = "gearPlan.ladders.slots." + slot;
    var at = ladderEntry(slot, c);
    var worn = wornIn(c, slot);
    var editing = gearEdit && gearEdit.kind === "ladder" && gearEdit.slot === slot;
    var rungs = at ? (at.e.ladder || []) : [];
    var row = rungs.length ? rungs.map(function (r) {
      var n = resolveItem(r[0], c.ctype);
      var w = worn.filter(function (x) { return x.name === n; });
      return rungBox(n, r[1], { worn: w.length, badge: r[2] ? "stop" : "" });
    }).join("<span class='rarrow'>›</span>") : "<span class='muted small'>no ladder</span>";
    var wornTxt = worn.length ? "worn: " + worn.map(function (x) { return itemName(x.name) + " +" + (x.level || 0); }).join(", ") : "nothing worn";
    var isWeapons = rungs.some(function (r) { var it = gear.items[resolveItem(r[0], c.ctype)]; return it && it[0] === "weapon"; });
    if (isWeapons) wornTxt += " · fire and \"of the Dead\" weapons are built by the material goals up to their level";
    return "<div class='card gslot'><div class='ctl'><div><b>" + esc(SLOT_NAME[slot] || slot) + "</b> " + (at ? scopeTag(at.e.for, c) : "") + " " + liveTag(key) +
      "<div class='muted small'>" + esc(wornTxt) + "</div></div><div class='btns'>" +
      (canEdit() && !editing ? "<button data-gedit='" + slot + "'>Edit</button>" : "") +
      (canEdit() && !editing && key in (gear.live || {}) ? "<button data-gclear='" + key + "'>config.js</button>" : "") + "</div></div>" +
      "<div class='rungs'>" + row + "</div>" + (editing ? ladderEditor(slot, c) : "") + "</div>";
  }
  function levelOptions(key, level, allowNull) {
    var max = maxLevel(key), out = allowNull ? "<option value='null'" + (level === null ? " selected" : "") + ">only if found</option>" : "";
    for (var l = 0; l <= max; l++) out += "<option value='" + l + "'" + (level === l ? " selected" : "") + ">+" + l + "</option>";
    return out;
  }
  function pieceSearch(slot, c, tag) {
    var text = gearSearch.toLowerCase();
    var list = Object.keys(gear.items).filter(function (k) {
      return fitsSlot(k, slot) && (!text || (itemName(k) + " " + k).toLowerCase().indexOf(text) >= 0);
    }).sort(function (a, b) { return itemName(a).localeCompare(itemName(b)); });
    return "<div class='filters' style='margin:8px 0 4px'><input id='g-search' data-gslot='" + slot + "' placeholder='add a piece: name or key' value='" + esc(gearSearch) + "'></div>" +
      (text ? "<div class='gpick'>" + list.slice(0, 24).map(function (k) {
        return "<div class='icell' data-gadd='" + esc(k) + "' data-gaddslot='" + slot + "' title='" + esc(itemName(k) + " (" + k + ")") + "'>" + cell({ name: k, level: 0 }) + "<div class='iname'>" + esc(itemName(k)) + "</div></div>";
      }).join("") + (list.length > 24 ? "<span class='muted small'>" + list.length + " fit - type more</span>" : list.length ? "" : "<span class='muted small'>nothing fits this slot</span>") + "</div>" : "");
  }
  function scopeChoice(c) {
    return "<div class='btns' style='margin:8px 0'><span class='muted small'>applies to</span>" +
      "<button data-gscope='class' class='" + (gearEdit.scope === "class" ? "on" : "") + "'>every " + esc(c.ctype) + "</button>" +
      "<button data-gscope='char' class='" + (gearEdit.scope === "char" ? "on" : "") + "'>only " + esc(c.name) + "</button></div>";
  }
  function ladderEditor(slot, c) {
    var e = gearEdit;
    var cls = classEntry(slot, c);
    var note = e.scope === "class" && cls && cls.e.for !== c.ctype ? "<div class='muted small'>The class shares this ladder with " + esc(forText(cls.e.for)) + " - saving gives every " + esc(c.ctype) + " its own entry; the others keep theirs.</div>" : "";
    var rows = e.rungs.map(function (r, i) {
      var n = resolveItem(r[0], c.ctype);
      return "<div class='erow'>" + cell({ name: n, level: r[1] }) + "<div class='ename'>" + esc(itemName(n)) + (r[0] !== n ? " <span class='mkeyin'>" + esc(r[0]) + "</span>" : "") + "</div>" +
        "<select data-glv='" + i + "'>" + levelOptions(n, r[1], false) + "</select>" +
        "<label class='small check'><input type='checkbox' data-gstop='" + i + "'" + (r[2] ? " checked" : "") + "> stop</label>" +
        "<button data-gmove='" + i + ":-1'" + (i ? "" : " disabled") + ">↑</button><button data-gmove='" + i + ":1'" + (i < e.rungs.length - 1 ? "" : " disabled") + ">↓</button><button data-gdel='" + i + "'>✕</button></div>";
    }).join("");
    var own = ownEntry(slot, c);
    return "<div class='editor'>" + scopeChoice(c) + note + (rows || "<div class='muted small'>no rungs yet</div>") + pieceSearch(slot, c) +
      "<div class='muted small'>A stop rung is never undone once worn. Levels: the highest the merchant builds it to.</div>" +
      "<div class='btns' style='margin-top:8px'><button class='on' data-gact='saveladder'" + (e.rungs.length ? "" : " disabled") + ">Save</button><button data-gact='cancel'>Cancel</button>" +
      (e.scope === "char" && own ? "<button data-gact='dropown'>Back to the class ladder</button>" : "") + "</div></div>";
  }
  function setCard(x, c) {
    var s = x.s, rule = gear.rules[s.rule] || { label: s.rule, classes: [] };
    if (gearEdit && gearEdit.kind === "set" && gearEdit.index === x.i) return setEditor(c);
    var hint = rule.classes.indexOf(c.ctype) < 0 ? "<div class='small warn'>A " + esc(c.ctype) + " has no " + esc(rule.label) + " swap yet - the pieces are only carried.</div>" : "";
    var rows = gear.order.filter(function (k) { return s.slots && s.slots[k]; }).map(function (k) {
      return "<div class='srow'><span class='muted small sname'>" + esc(SLOT_NAME[k] || k) + "</span><div class='rungs'>" + s.slots[k].map(function (r) {
        var n = resolveItem(r[0], c.ctype);
        return rungBox(n, r[1] == null ? 0 : r[1], { badge: r[1] == null ? "if found" : r[2] ? "stand-in" : "" });
      }).join("<span class='rarrow'>›</span>") + "</div></div>";
    }).join("");
    return "<div class='card gslot'><div class='ctl'><div><b>" + esc(rule.label) + "</b> " + scopeTag(s.for, c) + "<div class='muted small'>" + esc(rule.about || "") + "</div>" + hint + "</div>" +
      "<div class='btns'>" + (canEdit() && !gearEdit ? "<button data-gset='" + x.i + "'>Edit</button>" : "") + "</div></div>" + rows +
      "<div class='muted small' style='margin-top:4px'>Each slot worst → best: the best piece held goes on.</div></div>";
  }
  function setEditor(c) {
    var e = gearEdit;
    var used = setsOf(c).filter(function (x) { return x.i !== e.index; }).map(function (x) { return x.s.rule; });
    var rules = Object.keys(gear.rules).map(function (r) {
      return "<option value='" + r + "'" + (r === e.rule ? " selected" : "") + (used.indexOf(r) >= 0 ? " disabled" : "") + ">" + esc(gear.rules[r].label) + (used.indexOf(r) >= 0 ? " (has one)" : "") + "</option>";
    }).join("");
    var rule = gear.rules[e.rule] || { classes: [] };
    var hint = rule.classes && rule.classes.indexOf(c.ctype) < 0 ? "<div class='small warn'>A " + esc(c.ctype) + " has no " + esc(rule.label || e.rule) + " swap yet - the pieces would only be carried.</div>" : "";
    var orig = e.index >= 0 ? gear.swapSets[e.index] : null;
    var note = e.scope === "class" && orig && orig.for !== c.ctype && orig.for !== c.name ? "<div class='muted small'>This set is shared with " + esc(forText(orig.for)) + " - saving gives every " + esc(c.ctype) + " its own copy; the others keep theirs.</div>" : "";
    var slots = gear.order.filter(function (k) { return e.slots[k]; }).map(function (k) {
      var rows = e.slots[k].map(function (r, i) {
        var n = resolveItem(r[0], c.ctype);
        return "<div class='erow'>" + cell({ name: n, level: r[1] || 0 }) + "<div class='ename'>" + esc(itemName(n)) + "</div>" +
          "<select data-gslv='" + k + ":" + i + "'>" + levelOptions(n, r[1], true) + "</select>" +
          "<label class='small check' title='Only wished for the missing copies of the next better wished piece'><input type='checkbox' data-gsin='" + k + ":" + i + "'" + (r[2] ? " checked" : "") + (i < e.slots[k].length - 1 ? "" : " disabled") + "> stand-in</label>" +
          "<button data-gsmove='" + k + ":" + i + ":-1'" + (i ? "" : " disabled") + ">↑</button><button data-gsmove='" + k + ":" + i + ":1'" + (i < e.slots[k].length - 1 ? "" : " disabled") + ">↓</button><button data-gsdel='" + k + ":" + i + "'>✕</button></div>";
      }).join("");
      return "<div class='eslot'><div class='ctl'><b>" + esc(SLOT_NAME[k] || k) + "</b><div class='btns'>" + (e.addTo === k ? "" : "<button data-gsaddto='" + k + "'>+ piece</button>") + "<button data-gsdrop='" + k + "'>remove slot</button></div></div>" +
        (rows || "<div class='muted small'>empty - add a piece</div>") + (e.addTo === k ? pieceSearch(k, c) : "") + "</div>";
    }).join("");
    var free = gear.order.filter(function (k) { return !e.slots[k]; });
    return "<div class='card gslot editor'><div class='ctl'><div><b>" + (e.index === -1 ? "New swap set" : "Edit swap set") + "</b></div></div>" +
      "<div class='btns'><span class='muted small'>rule</span><select id='g-rule'>" + rules + "</select></div>" + hint + scopeChoice(c) + note + slots +
      "<div class='btns' style='margin-top:8px'><select id='g-newslot'><option value=''>+ slot …</option>" + free.map(function (k) { return "<option value='" + k + "'>" + esc(SLOT_NAME[k] || k) + "</option>"; }).join("") + "</select></div>" +
      "<div class='muted small' style='margin-top:6px'>Per slot worst → best like a ladder: the best piece held goes on. Level: what the merchant builds it to; \"only if found\": kept when we have one, never wished. Stand-in: only for the missing copies of the next better piece. Rings and earrings: each piece twice.</div>" +
      "<div class='btns' style='margin-top:8px'><button class='on' data-gact='saveset'>Save</button><button data-gact='cancel'>Cancel</button>" +
      (e.index >= 0 ? "<button data-gact='delset'>Delete set</button>" : "") + "</div></div>";
  }
  function slotItems(entries) {
    var out = {};
    (entries || []).forEach(function (e) { (e.ladder || []).forEach(function (r) { out[r[0]] = true; }); });
    return out;
  }
  function setItems(list) {
    var out = {};
    (list || []).forEach(function (s) { Object.keys(s.slots || {}).forEach(function (k) { (s.slots[k] || []).forEach(function (r) { out[r[0]] = true; }); }); });
    return out;
  }
  function droppedNote(before, after) {
    var gone = Object.keys(before).filter(function (n) { return !after[n]; });
    return gone.length ? "\n\nOff the plan now: " + gone.map(function (n) { return itemName(n.replace("{stat}", "")) + " (" + n + ")"; }).join(", ") + ".\nThe merchant won't sell them for 24 h." : "";
  }
  function sendGear(key, value, label, before, after) {
    if (!confirm("Save " + label + "?" + droppedNote(before, after))) return;
    gearEdit = null; gearSearch = "";
    sendCmd({ cmd: "set", key: key, value: value }, label);
    setTimeout(loadGear, 3500);
  }
  function startLadderEdit(slot, c, scope) {
    var own = ownEntry(slot, c), cls = classEntry(slot, c);
    if (!scope) scope = own && ladderEntry(slot, c).e === own.e ? "char" : "class";
    var src = scope === "char" ? (own || cls) : cls;
    gearEdit = { kind: "ladder", slot: slot, scope: scope, rungs: src ? clone(src.e.ladder || []) : [] };
    gearSearch = "";
  }
  function saveLadder(c) {
    var e = gearEdit, before = gear.slots[e.slot] || [], entries = clone(before);
    var ladder = e.rungs.map(function (r) { return r[2] ? [r[0], r[1], true] : [r[0], r[1]]; });
    if (e.scope === "char") {
      entries = entries.filter(function (x) { return x.for !== c.name; });
      entries.unshift({ for: c.name, ladder: ladder });
    } else {
      var i = -1;
      for (var j = 0; j < entries.length; j++) if (gMatches(entries[j].for, c.ctype, null)) { i = j; break; }
      if (i >= 0 && entries[i].for === c.ctype) entries[i] = Object.assign({}, entries[i], { ladder: ladder });
      else if (i >= 0) entries.splice(i, 0, { for: c.ctype, ladder: ladder });
      else entries.push({ for: c.ctype, ladder: ladder });
    }
    sendGear("gearPlan.ladders.slots." + e.slot, entries, (SLOT_NAME[e.slot] || e.slot) + " ladder (" + (e.scope === "char" ? c.name : "every " + c.ctype) + ")", slotItems(before), slotItems(entries));
  }
  function dropOwnLadder(c) {
    var before = gear.slots[gearEdit.slot] || [];
    var entries = before.filter(function (x) { return x.for !== c.name; });
    sendGear("gearPlan.ladders.slots." + gearEdit.slot, entries, (SLOT_NAME[gearEdit.slot] || gearEdit.slot) + ": " + c.name + " back to the " + c.ctype + " ladder", slotItems(before), slotItems(entries));
  }
  function startSetEdit(index, c, scope) {
    var s = index >= 0 ? gear.swapSets[index] : null;
    var used = setsOf(c).map(function (x) { return x.s.rule; });
    if (!scope) scope = s && s.for === c.name ? "char" : "class";
    gearEdit = { kind: "set", index: index, scope: scope, rule: s ? s.rule : (Object.keys(gear.rules).filter(function (r) { return used.indexOf(r) < 0; })[0] || Object.keys(gear.rules)[0]),
      slots: s ? clone(s.slots || {}) : {}, addTo: null };
    gearSearch = "";
  }
  function saveSet(c) {
    var e = gearEdit, before = gear.swapSets || [], list = clone(before);
    var slots = {};
    Object.keys(e.slots).forEach(function (k) {
      var l = e.slots[k].map(function (r, i, all) { return r[2] && i < all.length - 1 ? [r[0], r[1], true] : [r[0], r[1]]; });
      if (l.length) slots[k] = l;
    });
    if (!Object.keys(slots).length) { steerMsg = "a swap set needs at least one piece"; render(); return; }
    var orig = e.index >= 0 ? list[e.index] : null;
    var how = {};
    if (orig && orig.how) Object.keys(orig.how).forEach(function (n) { if (Object.keys(slots).some(function (k) { return slots[k].some(function (r) { return r[0] === n; }); })) how[n] = orig.how[n]; });
    var set = { for: e.scope === "char" ? c.name : c.ctype, rule: e.rule, slots: slots };
    if (Object.keys(how).length) set.how = how;
    var firstFor = function (pred) { for (var j = 0; j < list.length; j++) if (list[j] && list[j].rule === e.rule && pred(list[j])) return j; return -1; };
    if (orig && orig.for === set.for) list[e.index] = set;               // its own set (the class's or the character's)
    else if (e.scope === "char") list.unshift(set);                       // the character's own, before its class's
    else {
      if (orig && orig.for === c.name) list.splice(e.index, 1);           // its own set becomes the class's
      var i = firstFor(function (x) { return gMatches(x.for, c.ctype, null); });
      if (i >= 0 && list[i].for === c.ctype) list[i] = set; else if (i >= 0) list.splice(i, 0, set); else list.push(set);
    }
    sendGear("gearPlan.swapSets", list, (gear.rules[e.rule] || {}).label + " swap set (" + (e.scope === "char" ? c.name : "every " + c.ctype) + ")", setItems(before), setItems(list));
  }
  function deleteSet(c) {
    var before = gear.swapSets || [], s = before[gearEdit.index];
    var list = before.filter(function (_, i) { return i !== gearEdit.index; });
    sendGear("gearPlan.swapSets", list, "deleting the " + ((gear.rules[s.rule] || {}).label || s.rule) + " swap set for " + forText(s.for), setItems(before), setItems(list));
  }
  function wireGear() {
    var c = gear && gearChar(route().name);
    if (!c) return;
    var on = function (sel, fn) { document.querySelectorAll("#page " + sel).forEach(function (el) { el.onclick = function (ev) { fn(el, ev); }; }); };
    var redraw = function () { forceRender = true; render(); };
    on("[data-gedit]", function (el) { startLadderEdit(el.getAttribute("data-gedit"), c); redraw(); });
    on("[data-gset]", function (el) { startSetEdit(Number(el.getAttribute("data-gset")), c); redraw(); });
    on("[data-gclear]", function (el) { var k = el.getAttribute("data-gclear"); if (confirm(k + " back to config.js?")) { sendCmd({ cmd: "clear", key: k }, k + " back to config.js"); setTimeout(loadGear, 3500); } });
    on("[data-gscope]", function (el) {
      var sc = el.getAttribute("data-gscope");
      if (gearEdit.kind === "ladder") startLadderEdit(gearEdit.slot, c, sc); else { gearEdit.scope = sc; }
      redraw();
    });
    on("[data-gact]", function (el) {
      var a = el.getAttribute("data-gact");
      if (a === "cancel") { gearEdit = null; gearSearch = ""; }
      else if (a === "saveladder") return saveLadder(c);
      else if (a === "dropown") return dropOwnLadder(c);
      else if (a === "addset") startSetEdit(-1, c);
      else if (a === "saveset") return saveSet(c);
      else if (a === "delset") { if (confirm("Delete this swap set for " + forText(gear.swapSets[gearEdit.index].for) + "?")) return deleteSet(c); return; }
      redraw();
    });
    // ladder rows
    document.querySelectorAll("#page [data-glv]").forEach(function (el) { el.onchange = function () { gearEdit.rungs[Number(el.getAttribute("data-glv"))][1] = Number(el.value); el.blur(); redraw(); }; });
    document.querySelectorAll("#page [data-gstop]").forEach(function (el) { el.onchange = function () { gearEdit.rungs[Number(el.getAttribute("data-gstop"))][2] = el.checked; el.blur(); redraw(); }; });
    on("[data-gmove]", function (el) { var p = el.getAttribute("data-gmove").split(":"), i = Number(p[0]), j = i + Number(p[1]); var r = gearEdit.rungs; r.splice(j, 0, r.splice(i, 1)[0]); redraw(); });
    on("[data-gdel]", function (el) { gearEdit.rungs.splice(Number(el.getAttribute("data-gdel")), 1); redraw(); });
    // set rows
    var at = function (v) { var p = v.split(":"); return { k: p[0], i: Number(p[1]), d: Number(p[2] || 0) }; };
    document.querySelectorAll("#page [data-gslv]").forEach(function (el) { el.onchange = function () { var x = at(el.getAttribute("data-gslv")); gearEdit.slots[x.k][x.i][1] = el.value === "null" ? null : Number(el.value); el.blur(); redraw(); }; });
    document.querySelectorAll("#page [data-gsin]").forEach(function (el) { el.onchange = function () { var x = at(el.getAttribute("data-gsin")); gearEdit.slots[x.k][x.i][2] = el.checked; el.blur(); redraw(); }; });
    on("[data-gsmove]", function (el) { var x = at(el.getAttribute("data-gsmove")), r = gearEdit.slots[x.k]; r.splice(x.i + x.d, 0, r.splice(x.i, 1)[0]); redraw(); });
    on("[data-gsdel]", function (el) { var x = at(el.getAttribute("data-gsdel")); gearEdit.slots[x.k].splice(x.i, 1); redraw(); });
    on("[data-gsaddto]", function (el) { gearEdit.addTo = el.getAttribute("data-gsaddto"); gearSearch = ""; redraw(); });
    on("[data-gsdrop]", function (el) { delete gearEdit.slots[el.getAttribute("data-gsdrop")]; redraw(); });
    var rs = document.getElementById("g-rule");
    if (rs) rs.onchange = function () { gearEdit.rule = rs.value; rs.blur(); redraw(); };
    var ns = document.getElementById("g-newslot");
    if (ns) ns.onchange = function () { if (ns.value) { gearEdit.slots[ns.value] = []; gearEdit.addTo = ns.value; gearSearch = ""; } ns.blur(); redraw(); };
    // adding a piece
    var gs = document.getElementById("g-search");
    if (gs) gs.oninput = function () { gearSearch = gs.value; var pos = gs.selectionStart; redraw(); var n = document.getElementById("g-search"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
    on("[data-gadd]", function (el) {
      var k = el.getAttribute("data-gadd"), slot = el.getAttribute("data-gaddslot");
      if (gearEdit.kind === "ladder") gearEdit.rungs.push([k, Math.min(maxLevel(k), maxLevel(k) >= 12 ? 8 : 4)]);
      else gearEdit.slots[slot].push([k, 0]);
      gearSearch = ""; redraw();
    });
  }
  function loadGear() {
    getJson("/api/gear").then(function (g) { gear = g; render(); }).catch(function (e) { steerMsg = "gear: " + e.message; render(); });
  }

  // ---- 2026-12-02: prettier overview, Merchant, Market and History pages (pages.mjs on the server) ----
  var CLASS_COLOR = { warrior: "#e0614f", priest: "#e8c35a", mage: "#5b8fe6", ranger: "#4fb87a", rogue: "#a173e0", paladin: "#e8973d", merchant: "#64b8a8" };
  var ccol = function (c) { return CLASS_COLOR[c] || "#8d96a8"; };
  var merchant = null, market = null, histData = null, historyHours = 24;
  // "mittens +4" / "fireblade+8" -> { name, level }
  function parseItem(s) {
    var m = /^(\S+?)\s*\+(\d+)$/.exec(String(s || "").trim());
    return m ? { name: m[1], level: +m[2] } : { name: String(s || "").trim(), level: 0 };
  }
  function itemChip(s, extra) {
    var it = typeof s === "string" ? parseItem(s) : s;
    var ic = names.icons && names.icons.skins[it.name] ? sprite(names.icons.skins[it.name], 20, " ichip") : "";
    return "<span class='chip ichipwrap' title='" + esc(it.name) + "'>" + ic + esc(itemName(it.name)) + (it.level ? " +" + it.level : "") + (extra ? " <span class='muted'>" + extra + "</span>" : "") + "</span>";
  }
  var gp = function (n) { return "<span class='gold'>" + human(n) + "</span>"; };
  function tile(label, value, sub, cls) {
    return "<div class='tile" + (cls ? " " + cls : "") + "'><div class='tlabel'>" + esc(label) + "</div><div class='tvalue'>" + value + "</div>" + (sub ? "<div class='tsub'>" + sub + "</div>" : "") + "</div>";
  }

  // ---- charts: plain inline SVG, no library ----
  function lineChart(series, opts) {
    opts = opts || {};
    var W = opts.width || Math.max(320, Math.min(1400, (window.innerWidth || 1000) - 80)), H = opts.height || 190, L = 46, R = 10, T = 10, B = 22;
    var pts = [];
    series.forEach(function (s) { s.points.forEach(function (p) { pts.push(p); }); });
    if (pts.length < 2) return "<div class='muted small chartempty'>Not enough samples yet - one every 5 min.</div>";
    var t0 = Math.min.apply(null, pts.map(function (p) { return p[0]; })), t1 = Math.max.apply(null, pts.map(function (p) { return p[0]; }));
    var v0 = opts.zero ? 0 : Math.min.apply(null, pts.map(function (p) { return p[1]; })), v1 = Math.max.apply(null, pts.map(function (p) { return p[1]; }));
    if (v1 === v0) { v1 += 1; v0 = Math.max(0, v0 - 1); }
    var x = function (t) { return L + (t - t0) / Math.max(1, t1 - t0) * (W - L - R); };
    var y = function (v) { return T + (1 - (v - v0) / (v1 - v0)) * (H - T - B); };
    var fmt = opts.fmt || human;
    var grid = [0, 0.5, 1].map(function (f) {
      var v = v0 + (v1 - v0) * f, yy = y(v);
      return "<line x1='" + L + "' x2='" + (W - R) + "' y1='" + yy + "' y2='" + yy + "' class='cgrid'/><text x='" + (L - 6) + "' y='" + (yy + 4) + "' class='caxis' text-anchor='end'>" + esc(fmt(v)) + "</text>";
    }).join("");
    var hrs = (t1 - t0) / 3600000, step = hrs > 72 ? 24 : hrs > 24 ? 6 : hrs > 8 ? 2 : 1;
    var ticks = "";
    var first = Math.ceil(t0 / (step * 3600000)) * step * 3600000;
    for (var t = first; t <= t1; t += step * 3600000) {
      var d = new Date(t);
      ticks += "<text x='" + x(t) + "' y='" + (H - 6) + "' class='caxis' text-anchor='middle'>" + (step >= 24 ? (d.getDate() + "." + (d.getMonth() + 1) + ".") : String(d.getHours()).padStart(2, "0") + ":00") + "</text>";
    }
    var lines = series.map(function (s) {
      if (!s.points.length) return "";
      var d = s.points.map(function (p, i) { return (i ? "L" : "M") + x(p[0]).toFixed(1) + "," + y(p[1]).toFixed(1); }).join("");
      var last = s.points[s.points.length - 1];
      return "<path d='" + d + "' fill='none' stroke='" + s.color + "' stroke-width='2' stroke-linejoin='round'/>" +
        "<circle cx='" + x(last[0]) + "' cy='" + y(last[1]) + "' r='3' fill='" + s.color + "'/>";
    }).join("");
    var legend = series.map(function (s) {
      var last = s.points.length ? s.points[s.points.length - 1][1] : null;
      return "<span class='lg'><span class='lgdot' style='background:" + s.color + "'></span>" + esc(s.name) + (last != null ? " <b>" + esc(fmt(last)) + "</b>" : "") + "</span>";
    }).join("");
    return "<div class='chart'><svg viewBox='0 0 " + W + " " + H + "' style='max-width:" + W + "px' role='img'>" + grid + ticks + lines + "</svg><div class='legend'>" + legend + "</div></div>";
  }
  function barChart(bars, opts) {
    opts = opts || {};
    var W = opts.width || Math.max(320, Math.min(1400, (window.innerWidth || 1000) - 80)), H = opts.height || 170, L = 46, R = 10, T = 10, B = 22;
    if (!bars.length) return "<div class='muted small chartempty'>Nothing booked yet.</div>";
    // One huge bucket (a big sale) would flatten the rest: the scale stops at 1.3 x the second largest, the big one is cut
    // and labelled with its value.
    var vals = bars.map(function (b) { return Math.max(b.in, b.out); }).sort(function (a, b) { return b - a; });
    var max = Math.max(1, vals[0] || 1);
    if (vals.length > 3 && vals[1] > 0 && vals[0] > 4 * vals[1]) max = vals[1] * 1.3;
    var clip = function (v) { return Math.min(v, max); };
    var bw = (W - L - R) / bars.length;
    var y = function (v) { return T + (1 - v / max) * (H - T - B); };
    var out = bars.map(function (b, i) {
      var x = L + i * bw;
      var cut = function (v, cls) { return v > max ? "<text x='" + (x + bw / 2).toFixed(1) + "' y='" + (T + 9) + "' class='caxis ccut' text-anchor='end'>" + human(v) + " ↑</text>" : ""; };
      return "<rect x='" + (x + bw * 0.1).toFixed(1) + "' y='" + y(clip(b.in)).toFixed(1) + "' width='" + (bw * 0.4).toFixed(1) + "' height='" + (H - B - y(clip(b.in))).toFixed(1) + "' class='bin'><title>" + hhmm(b.t) + " in " + human(b.in) + "</title></rect>" +
        "<rect x='" + (x + bw * 0.5).toFixed(1) + "' y='" + y(clip(b.out)).toFixed(1) + "' width='" + (bw * 0.4).toFixed(1) + "' height='" + (H - B - y(clip(b.out))).toFixed(1) + "' class='bout'><title>" + hhmm(b.t) + " out " + human(b.out) + "</title></rect>" + cut(b.in) + cut(b.out);
    }).join("");
    var axis = [0, 0.5, 1].map(function (f) { var v = max * f; return "<text x='" + (L - 6) + "' y='" + (y(v) + 4) + "' class='caxis' text-anchor='end'>" + human(v) + "</text><line x1='" + L + "' x2='" + (W - R) + "' y1='" + y(v) + "' y2='" + y(v) + "' class='cgrid'/>"; }).join("");
    var lbl = "<text x='" + L + "' y='" + (H - 6) + "' class='caxis'>" + hhmm(bars[0].t) + "</text><text x='" + (W - R) + "' y='" + (H - 6) + "' class='caxis' text-anchor='end'>" + hhmm(bars[bars.length - 1].t) + "</text>";
    return "<div class='chart'><svg viewBox='0 0 " + W + " " + H + "' style='max-width:" + W + "px'>" + axis + out + lbl + "</svg><div class='legend'><span class='lg'><span class='lgdot bin'></span>gold in</span><span class='lg'><span class='lgdot bout'></span>gold out</span></div></div>";
  }

  // ---- the overview: a team banner, then a card per character ----
  function teamNumbers(cs) {
    var t = { xph: 0, gph: 0, kph: 0, fighters: 0, items: {}, counts: {}, dph: null, since: null, spanMs: null };
    cs.forEach(function (c) {
      var L = c.live;
      // Drops (v1.240.112, player request): what the team looted since the Reset, kept across restarts - each looted item has
      // one looter, so the team's = the sum over all of us.
      if (L && L.loot && L.loot.since) {
        t.since = t.since == null ? L.loot.since : Math.min(t.since, L.loot.since);
        Object.keys(L.loot.items || {}).forEach(function (k) { t.counts[k] = (t.counts[k] || 0) + L.loot.items[k]; });
      }
      if (!L || L.role === "merchant") return;
      t.fighters++;
      t.xph += L.xpPerHour || 0;
      if (L.chests && L.chests.spanMs > 60000) { t.gph += L.chests.gold / L.chests.spanMs * 3600000; t.kph = Math.max(t.kph, L.chests.count / L.chests.spanMs * 3600000); }
    });
    if (t.since) {
      t.spanMs = Date.now() - t.since;
      if (t.spanMs >= DROP_MIN_MS) {
        t.dph = 0;
        Object.keys(t.counts).forEach(function (k) { t.items[k] = t.counts[k] / t.spanMs * 3600000; t.dph += t.items[k]; });
      }
    }
    return t;
  }
  // ---- the overview (player request 2026-12-02): every character as the game's character sheet - bars, stats and the gear
  // grid at a glance - then the gold balance over time ----
  var goldData = null, goldHours = 24;
  function statRow(a, av, b, bv) {
    return "<div class='gsr'><span>" + esc(a) + "</span><b>" + av + "</b></div><div class='gsr'><span>" + esc(b) + "</span><b>" + bv + "</b></div>";
  }
  var pctOf = function (m) { return m == null ? "–" : "~" + Math.round((m - 1) * 100) + "%"; };
  var num = function (v, d) { return v == null || !isFinite(v) ? "–" : (d ? Number(v).toFixed(d) : Math.round(v).toLocaleString("en-US")); };
  function gbar(cls, a, b, text) {
    return "<div class='gbar " + cls + "'><div style='width:" + pct(a, b).toFixed(1) + "%'></div><span class='gbl'>" + esc(cls.toUpperCase()) + "</span><span class='gbr'>" + esc(text) + "</span></div>";
  }
  // The character's swap sets (2026-12-02, player request): per set its rule and the pieces worst -> best; a piece we hold
  // (bag or worn, any level) is bright, a missing one dim with its wanted level. From /api/gear (the effective sets, live
  // edits included). The same item twice in one slot is steps (Shield M +0, then +7; player request 2026-12-03): our piece
  // lights only the highest step its level reaches, the steps below are done and left out, the ones above stay dim.
  function swapBlock(c, L) {
    if (!gear || !L || L.role === "merchant") return "";
    var sets = setsOf({ ctype: L.ctype, name: c.name });
    if (!sets.length) return "";
    var held = {};
    (L.items || []).concat(Object.keys(L.slots || {}).map(function (k) { return L.slots[k]; })).forEach(function (i) { if (i && i.name) held[i.name] = Math.max(held[i.name] || 0, (i.level || 0) + 1); });
    return "<div class='gswaps'>" + sets.map(function (x) {
      var s = x.s, rule = gear.rules[s.rule] || { label: s.rule };
      var cells = gear.order.filter(function (k) { return s.slots && s.slots[k]; }).map(function (k) {
        var reached = {}; // item -> the index of the step our piece has reached
        s.slots[k].forEach(function (r, i) {
          var n = resolveItem(r[0], L.ctype);
          if (held[n] && (reached[n] == null || (r[1] || 0) <= held[n] - 1)) reached[n] = i;
        });
        return s.slots[k].map(function (r, i) {
          var n = resolveItem(r[0], L.ctype), has = reached[n] === i;
          if (i < reached[n]) return "";
          return "<span class='swc" + (has ? "" : " miss") + "' title='" + esc(itemName(n) + (r[1] == null ? " (if found)" : " +" + r[1]) + (r[2] ? ", stand-in" : "") + (has ? " - held +" + (held[n] - 1) : " - missing")) + "'>" +
            cell({ name: n, level: has ? held[n] - 1 : r[1] || 0 }) + "</span>";
        }).join("");
      }).join("");
      return "<div class='gswap'><span class='gswl'>" + esc(rule.label) + "</span><div class='gswcells'>" + cells + "</div></div>";
    }).join("") + "</div>";
  }
  function charPanel(c, now) {
    var L = c.live, R = c.run, s = state(c, now);
    var ctype = (L && L.ctype) || "";
    var head = "<div class='gphead'><span class='gpcls' style='color:" + ccol(ctype) + "'>" + esc(ctype || "?") + "</span> <b>" + esc(c.name) + "</b>" +
      (L ? " <span class='muted'>lvl " + L.level + (L.age != null ? " · age " + L.age : "") + "</span>" : "") +
      "<span class='gpright'>" + (L && L.manual ? "<span class='pill manual'>manual</span>" : "") + "<span class='pill'>" + esc((L && L.role) || (R && R.role) || "?") + "</span><span class='dot bg-" + s.cls + "' title='heartbeat " + (s.age == null ? "–" : ago(s.age)) + " ago'></span></span></div>";
    if (!L) return "<div class='gpanel'>" + head + "<div class='muted small'>no state file yet" + (R && R.beatAt ? " · heartbeat " + ago(now - R.beatAt) : "") + "</div></div>";
    var bars = gbar("hp", L.hp, L.max_hp, num(L.hp) + " / " + num(L.max_hp)) + gbar("mp", L.mp, L.max_mp, num(L.mp) + " / " + num(L.max_mp)) +
      gbar("xp", L.xp, L.max_xp, human(L.xp) + " / " + human(L.max_xp) + " · " + pct(L.xp, L.max_xp).toFixed(1) + " %");
    var st = L.stats || {};
    var stats = L.role === "merchant"
      ? "<div class='gstats'>" + statRow("Gold", "<span class='gold'>" + human(L.gold) + "</span>", "Map", esc(mapName(L.map))) + statRow("Speed", num(st.speed), "Goldm", "<span class='gold'>" + pctOf(st.goldm) + "</span>") + "</div>"
      : "<div class='gstats'>" +
        statRow("ATK", num(st.attack), ctype === "priest" ? "Heal" : "Range", ctype === "priest" ? num(st.heal) : num(st.range)) +
        statRow("Armor", num(st.armor), "Res", num(st.resistance)) +
        statRow("Speed", num(st.speed), "Freq", num(st.frequency, 2)) +
        statRow("Luck", "<span class='ok'>" + pctOf(st.luck) + "</span>", "Goldm", "<span class='gold'>" + pctOf(st.goldm) + "</span>") +
        statRow("XP/h", human(L.xpPerHour), "Level-up", dur(L.levelUpInMs)) +
        statRow("Gold", "<span class='gold'>" + human(L.gold) + "</span>", "Crit", st.crit != null ? num(st.crit, 1) + " %" : "–") + "</div>";
    var slots = L.slots || {};
    var gear = "<div class='ggrid'>" + GEAR_ROWS.map(function (r) {
      return r.map(function (k) { return cell(slots[k] || null, SHADES[k]); }).join("");
    }).join("") + "</div>";
    var doing = "<div class='gdoing'>" + (s.dead ? "<span class='bad'>DEAD</span> " : "") + esc(L.status || "") +
      (doingText(L) ? "<div class='muted'>" + esc(doingText(L)) + "</div>" : "") + "<div class='muted'>" + esc(mapName(L.map)) + " · " + esc(L.server || "") + "</div></div>";
    // gear and stats side by side (2026-12-02: "use the whole width"), stacked when the panel is narrow
    return "<div class='gpanel' style='--cc:" + ccol(ctype) + "'><a class='gplink' href='#/c/" + encodeURIComponent(c.name) + "'>" + head + "</a>" + bars +
      "<div class='gbody'>" + gear + stats + "</div>" + swapBlock(c, L) + doing + "</div>";
  }
  function goldChart() {
    var pick = "<span class='gpick'>" + [24, 72, 168].map(function (h) { return "<a href='#' data-gh='" + h + "'" + (h === goldHours ? " class='on'" : "") + ">" + (h < 48 ? h + " h" : h / 24 + " d") + "</a>"; }).join("") + "</span>";
    // drawn at about the width it gets beside the drops (half the page on a wide screen, the page on a phone)
    var w = Math.max(320, Math.min(1100, Math.round((window.innerWidth || 1000) > 1100 ? ((window.innerWidth || 1000) - 80) * 0.6 : (window.innerWidth || 1000) - 64)));
    var body = !goldData ? "<div class='muted small chartempty'>loading…</div>" : lineChart([
      { name: "merchant", color: CLASS_COLOR.merchant, points: goldData.merchant },
      { name: "all characters", color: "#f0c24a", points: goldData.total },
    ], { width: w, height: 230 });
    return "<section class='halfsec'><h3 class='hrow2'><span>Gold balance</span>" + pick + "</h3><div class='card'>" + body +
      "<div class='muted small'>The merchant's own samples (every 10 min, its last 24 h) and, since 2026-12-02, every character every 5 min. Bank gold is not counted.</div></div></section>";
  }
  function loadGold() { getJson("/api/gold?h=" + goldHours).then(function (g) { goldData = g; render(); }).catch(function () { /* chart waits */ }); }
  function wireOverview() {
    var rr = document.getElementById("rate-reset");
    if (rr) rr.onclick = function () {
      if (!confirm("Reset the per-hour numbers (XP, chest gold, kills, drops) for every character? They measure from now on.")) return;
      sendCmd({ cmd: "ratereset" }, "Reset of the per-hour numbers");
    };
    document.querySelectorAll("#page [data-gh]").forEach(function (a) {
      a.onclick = function (e) { e.preventDefault(); goldHours = Number(a.getAttribute("data-gh")); goldData = null; render(); loadGold(); };
    });
  }
  // Why the team farms what it farms (2026-12-02, player request): the farm choice's source and reason from the leader's
  // live file, keys turned into game names.
  function farmReason(f) {
    if (!f || !f.source) return "";
    var s = f.source, m;
    if ((m = /^drop (\S+)$/.exec(s))) s = "drop: " + itemName(m[1]);
    else if (/^guide/.test(s)) s = "best XP spot";
    else if (/^config/.test(s)) s = "set in Control (" + s + ")";
    var why = String(f.why || "").replace(/^guide XP\/s (\d+)/, "$1 XP/s by the guide").replace(/\b([a-z][a-z0-9_]*)\b/g, function (k) { return names.monsters[k] ? monName(k) : k; });
    return s + (why ? " · " + why : "");
  }
  // The Reset of the per-hour numbers (v1.240.108, player request: a new farm target starts at 0, not mixed with the old
  // one). Logged in only; the bots take it within ~2 s, the page shows it with the next live files.
  function rateResetTile() {
    var can = steer && steer.canSteer && steer.loggedIn;
    var since = 0;
    characters().forEach(function (c) { if (c.live && c.live.ratesSince) since = Math.max(since, c.live.ratesSince); });
    return "<div class='tile'><div class='tlabel'>Per hour since</div><div class='tvalue small'>" + (since ? hhmm(since) : "–") + "</div><div class='tsub'>" +
      (can ? "<button id='rate-reset' class='small'>Reset</button>" : "<a href='#/control'>log in</a> to reset") + (steerMsg && /^(sending )?Reset/.test(steerMsg) ? " " + esc(steerMsg.replace(/^Reset of the per-hour numbers - /, "")) : "") + "</div></div>";
  }
  // Every item the team looted in the last hour: copies and copies per hour, the most first (v1.240.107, player request).
  var DROP_MIN_MS = 5 * 60000;
  function dropRates(t) {
    var keys = Object.keys(t.counts).sort(function (a, b) { return t.counts[b] - t.counts[a] || itemName(a).localeCompare(itemName(b)); });
    var rate = function (k) { var r = t.items[k]; return r == null ? "–" : r >= 10 ? human(r) : r.toFixed(1); };
    var total = Object.keys(t.counts).reduce(function (s, k) { return s + t.counts[k]; }, 0);
    var day = t.since && new Date(t.since).toDateString() !== new Date().toDateString() ? new Date(t.since).toLocaleDateString([], { day: "2-digit", month: "2-digit" }) + " " : "";
    var over = t.since == null ? "" : human(total) + " in total since " + day + hhmm(t.since) + " (" + dur(t.spanMs) + ") · average per hour";
    var note = t.spanMs != null && t.spanMs < DROP_MIN_MS ? " from 5 min on" : "";
    // An icon grid like the bag (2026-12-03, player request: the table pushed the characters down): the copies in the icon's
    // corner, the rate under it; a tap names the item.
    return "<section><h3>Drops <span class='muted small'>" + esc(over + note) + "</span></h3><div class='card'>" + (keys.length
      ? "<div class='dgrid'>" + keys.map(function (k) {
          return "<div class='dcell' title='" + esc(itemName(k) + ": " + human(t.counts[k]) + " copies, " + rate(k) + " per hour") + "'>" +
            cell({ name: k, q: t.counts[k] }) + "<div class='drate'>" + (t.items[k] == null ? "–" : rate(k) + "/h") + "</div></div>";
        }).join("") + "</div>"
      : "<div class='muted small'>no drops yet</div>") + "</div></section>";
  }
  function overview(now) {
    var cs = characters();
    var leader = cs.filter(function (c) { return c.live && c.live.role === "leader"; })[0] || cs.filter(function (c) { return c.live && c.live.role !== "merchant"; })[0];
    var L0 = leader && leader.live;
    var farmKey = L0 && ((L0.event && (L0.event.monster || L0.event.name)) || (L0.farm && L0.farm.monster));
    var m = farmKey && monsters ? monsters[farmKey] : null;
    var t = teamNumbers(cs);
    var banner = "<div class='banner'>" +
      "<div class='bfarm'>" + (m ? monPicture(m, 54) : "") + "<div><div class='tlabel'>" + (L0 && L0.event && L0.event.name ? "Event" : "Farming") + "</div>" +
      "<div class='bname'>" + esc(farmKey ? monName(farmKey) : "–") + "</div><div class='muted small'>" + esc(L0 ? mapName(L0.map) + " · " + (L0.server || "") : "") + "</div>" +
      (L0 && farmReason(L0.farm) ? "<div class='bwhy small'>" + esc(farmReason(L0.farm)) + "</div>" : "") + "</div></div>" +
      "<div class='tiles'>" + tile("Team XP/h", human(t.xph)) + tile("Chest gold/h", gp(t.gph)) + tile("Kills/h", human(t.kph)) + tile("Drops/h", t.dph == null ? "–" : human(t.dph), "average") +
      rateResetTile() + (report ? tile("Deaths", report.deaths && report.deaths.count ? "<span class='bad'>" + report.deaths.count + "</span>" : "<span class='ok'>0</span>") + tile("Errors", report.errors && report.errors.last ? "<span class='warn'>" + report.errors.caught + "</span>" : "<span class='ok'>0</span>") : "") +
      "</div></div>" + dropRates(t);
    var panels = "<div class='gpanels'>" + cs.map(function (c) { return charPanel(c, now); }).join("") + "</div>";
    // the gold chart and the latest drops side by side, one height (2026-12-02)
    return banner + panels + "<div id='picked' class='picked muted small'>Tap an item for its name.</div>" +
      "<div class='duo'>" + goldChart() + latestDrops(14, "").replace("<section>", "<section class='halfsec dropsec'>") + "</div>";
  }

  // ---- Merchant ----
  // The pots' + / - / Reset (v1.240.91, player request): the step is picked under the tiles; the merchant books it.
  var potStep = 10e6, POT_STEPS = [1e6, 5e6, 10e6, 50e6, 100e6];
  function potButtons(pot, b) {
    var adj = (b.adjust || {})[pot] || 0;
    var note = adj ? "<div class='tsub'>by hand " + (adj > 0 ? "+" : "−") + human(Math.abs(adj)) + " (24 h)</div>" : "";
    if (!steer || !steer.canSteer || !steer.loggedIn) return note;
    return note + "<div class='potbtns'><button data-pot='" + pot + "' data-amt='-1' title='take " + human(potStep) + " out'>−</button><button data-pot='" + pot + "' data-amt='1' title='add " + human(potStep) + "'>+</button>" +
      "<button data-pot='" + pot + "' data-amt='reset'" + (adj ? "" : " disabled") + " title='back to the income rule'>Reset</button></div>";
  }
  function potSteps() {
    if (!steer || !steer.canSteer) return "";
    if (!steer.loggedIn) return "<div class='muted small potline'><a href='#/control'>Log in on Control</a> to change the pots.</div>";
    return "<div class='potline'><span class='muted small'>Pot step</span>" + POT_STEPS.map(function (s) { return "<button data-potstep='" + s + "'" + (s === potStep ? " class='on'" : "") + ">" + human(s).replace(".0", "") + "</button>"; }).join("") +
      "<span class='muted small'>" + (steerMsg ? esc(steerMsg) : "a change counts for 24 h; Reset takes your changes back") + "</span></div>";
  }
  function sendPot(pot, amount) {
    var label = pot + " pot " + (amount === "reset" ? "reset" : (amount > 0 ? "+" : "−") + human(Math.abs(amount)));
    steerMsg = label + ": sending …"; forceRender = true; render();
    post("/api/command", { cmd: "budget", pot: pot, amount: amount }).then(function () {
      steerMsg = label + " - sent, the merchant books it within a few seconds"; render();
      setTimeout(loadMerchant, 2500); setTimeout(loadMerchant, 6000);
    }).catch(function (e) { steerMsg = label + " failed: " + e.message; render(); });
  }
  function merchantPage() {
    if (!merchant) return "<div class='card muted'>loading…</div>";
    var b = merchant.budget || {};
    var merchLive = characters().filter(function (c) { return c.live && c.live.role === "merchant"; })[0];
    var tiles = "<div class='tiles'>" + tile("Gold", merchLive ? gp(merchLive.live.gold) : "–") + tile("Gear pot", gp(b.goals), "what it may spend on gear now" + potButtons("gear", b)) +
      tile("Ladder pot", gp(b.ladder), "fire weapons, essence" + potButtons("ladder", b)) + tile("Income 24 h", gp(b.income), "fighters " + human(b.fighters) + " · sales/other " + human(b.sales)) +
      tile("Spent 24 h", gp(b.gearSpent), "consumables " + human(b.consumables)) + tile("Primlings", b.primlings == null ? "–" : String(b.primlings), "inflow " + (b.primlingInflow || 0) + "/day") + "</div>" + potSteps();
    var work = "<section><h3>Working on <span class='muted small'>" + (b.at ? hhmm(b.at) : "") + "</span></h3><div class='card'>" +
      ((b.workingOn || []).length ? b.workingOn.map(function (w) { var p = /^(.*?)\s+(\w+)$/.exec(w); return p ? itemChip(p[1], esc(p[2])) : itemChip(w); }).join("") : "<span class='muted'>nothing right now</span>") +
      ((b.materials || []).length ? "<div class='muted small' style='margin-top:8px'>" + b.materials.map(esc).join("<br>") + "</div>" : "") + "</div></section>";
    var flow = "<section><h3>Gold flow, last 24 h <span class='muted small'>per 10 min</span></h3><div class='card'>" + barChart(merchant.flow) + "</div></section>";
    var jobs = "<section><h3>Ladder round <span class='muted small'>the next step per fighter and slot</span></h3><div class='card'><table class='srcs'><tr><th>fighter</th><th>slot</th><th>builds</th><th>beats</th><th>gain</th></tr>" +
      (merchant.jobs.length ? merchant.jobs.map(function (j) { return "<tr><td>" + esc(j.fighter) + "</td><td>" + esc(j.slot) + "</td><td>" + itemChip(j.item) + "</td><td>" + itemChip(j.beats) + "</td><td>+" + j.gain + " %</td></tr>"; }).join("") : "<tr><td colspan='5' class='muted'>no ladder jobs logged in this run</td></tr>") + "</table></div></section>";
    var hunts = Object.keys(merchant.hunts).map(function (f) { return "<div class='hrow'><b>" + esc(f) + "</b> " + merchant.hunts[f].items.map(function (x) { return itemChip(x); }).join("") + "</div>"; }).join("");
    var huntBox = "<section><h3>Looking for <span class='muted small'>Ponty, players' stands, buy orders, the farm list</span></h3><div class='card'>" + (hunts || "<span class='muted'>nothing logged in this run</span>") + "</div></section>";
    var wishes = Object.keys(merchant.wishes).map(function (f) { var l = merchant.wishes[f] || []; return "<div class='hrow'><b>" + esc(f) + "</b> " + (l.length ? l.map(function (w) { return itemChip({ name: w.name, level: w.level }, w.count > 1 ? "×" + w.count : ""); }).join("") : "<span class='muted small'>none</span>") + "</div>"; }).join("");
    var wishBox = "<section><h3>The fighters' own wishes <span class='muted small'>carried pieces, swap sets</span></h3><div class='card'>" + (wishes || "<span class='muted'>none</span>") + "</div></section>";
    var short = Object.keys(merchant.shortages || {});
    var shortBox = "<section><h3>Missing <span class='muted small'>drops and ingredients we can't buy</span></h3><div class='card'>" + (short.length ? short.map(function (k) { var s = merchant.shortages[k]; return itemChip({ name: k, level: s.level || 0 }, s.forItem ? "for " + esc(itemName(s.forItem)) + (s.need ? " ×" + s.need : "") : ""); }).join("") : "<span class='muted'>nothing</span>") + "</div></section>";
    var recent = "<section><h3>Workshop, last 3 h</h3><div class='card'><ul class='list'>" + (merchant.recent.length ? merchant.recent.slice().reverse().map(function (x) { return "<li><span class='time'>" + hhmm(x.t) + "</span>" + esc(x.msg) + "</li>"; }).join("") : "<li class='muted'>nothing</li>") + "</ul></div></section>";
    // What the exchanges brought (2026-12-02, player request): per source the exchanges, every reward counted (most first),
    // the rare ones of the Holiday tables marked. From the web server's ledger of the merchant's "exchanged" lines.
    var ex = merchant.exchanges || { sources: {}, rewards: {} };
    var EX_RARE = { supermittens: 1, angelwings: 1, mshield: 1, northstar: 1, mearring: 1, orboftemporal: 1 };
    var srcKeys = Object.keys(ex.sources).sort(function (a, b) { return ex.sources[b].n - ex.sources[a].n; });
    var rewKeys = Object.keys(ex.rewards).sort(function (a, b) { return (EX_RARE[b] || 0) - (EX_RARE[a] || 0) || ex.rewards[b] - ex.rewards[a]; });
    var rareGot = rewKeys.filter(function (k) { return EX_RARE[k]; });
    var exBox = "<section><h3>Exchanges, last 24 h <span class='muted small'>" + (ex.first ? "since " + hhmm(ex.first) : "") + "</span></h3><div class='card'>" +
      (srcKeys.length
        ? "<div class='hrow'>" + srcKeys.map(function (k) { var s = ex.sources[k]; return itemChip(k, "×" + s.n + " <span class='muted small'>(" + s.rounds + " rounds)</span>"); }).join("") + "</div>" +
          (rareGot.length ? "<div class='hrow exrare'><b>Rare:</b> " + rareGot.map(function (k) { return itemChip(k, "×" + ex.rewards[k]); }).join("") + "</div>" : "<div class='muted small'>no rare reward yet (Super Mittens, Angel Wings, Shield M …)</div>") +
          "<div class='gamebox'><div class='inv exinv'>" + rewKeys.filter(function (k) { return k !== "?"; }).map(function (k) {
            return "<span class='exc" + (EX_RARE[k] ? " rare" : "") + "'>" + cell({ name: k, level: 0, q: ex.rewards[k] }) + "</span>";
          }).join("") + "</div></div>" +
          (ex.rewards["?"] ? "<div class='muted small'>" + ex.rewards["?"] + " rewards without a name in the game's answer</div>" : "")
        : "<span class='muted'>no exchanges in the last 24 h</span>") + "</div></section>";
    var bank = "<section><h3>Bank <span class='muted small'>" + merchant.bank.length + " kinds" + (merchant.bankAt ? " · seen " + hhmm(merchant.bankAt) : "") + "</span></h3><div class='filters'><input id='bk-text' placeholder='filter the bank' value='" + esc(bankFilter) + "'></div><div class='gamebox'><div class='inv bankinv'>" +
      merchant.bank.filter(function (it) { return !bankFilter || (itemName(it.name) + " " + it.name).toLowerCase().indexOf(bankFilter.toLowerCase()) >= 0; }).map(function (it) {
        var lv = Object.keys(it.levels).map(Number).sort(function (a, b) { return b - a; })[0] || 0;
        return cell({ name: it.name, level: lv, q: it.q });
      }).join("") + "</div></div></section>";
    return tiles + work + flow + jobs + huntBox + wishBox + shortBox + exBox + recent + bank + "<div id='picked' class='picked muted small'>Tap an item for its name.</div>";
  }
  var bankFilter = "";
  function wireMerchant() {
    document.querySelectorAll("#page [data-potstep]").forEach(function (x) { x.onclick = function () { potStep = Number(x.getAttribute("data-potstep")); steerMsg = ""; forceRender = true; render(); }; });
    document.querySelectorAll("#page [data-pot]").forEach(function (x) {
      x.onclick = function () { var a = x.getAttribute("data-amt"); sendPot(x.getAttribute("data-pot"), a === "reset" ? "reset" : Number(a) * potStep); };
    });
    var t = document.getElementById("bk-text");
    if (t) t.oninput = function () { bankFilter = t.value; var pos = t.selectionStart; forceRender = true; render(); var n = document.getElementById("bk-text"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
  }

  // ---- Market ----
  function marketPage() {
    if (!market) return "<div class='card muted'>loading…</div>";
    var r0 = market.rounds[0];
    var rounds = "<section><h3>Ponty rounds <span class='muted small'>all servers, the merchant's secondhand shop and players' stands</span></h3><div class='card'><table class='srcs'><tr><th>time</th><th>servers</th><th>items seen</th><th>bought</th></tr>" +
      market.rounds.map(function (r) { return "<tr><td>" + hhmm(r.at) + "</td><td>" + r.servers + "</td><td>" + r.items + "</td><td>" + (r.bought ? "<b>" + r.bought + "</b>" : "0") + "</td></tr>"; }).join("") + "</table>" +
      (r0 ? "<div class='muted small' style='margin-top:6px'>Last: " + r0.visits.map(function (v) { return esc(v.server) + " " + v.items + (v.bought ? " (+" + v.bought + ")" : ""); }).join(" · ") + "</div>" : "") + "</div></section>";
    var bought = "<section><h3>Bought <span class='muted small'>at Ponty and on players' stands</span></h3><div class='card'><ul class='list'>" + (market.bought.length ? market.bought.map(function (b) { return "<li><span class='time'>" + hhmm(b.t) + "</span>" + itemChip(b.item) + " " + gp(b.price) + " <span class='muted small'>" + esc(b.kind || "") + "</span></li>"; }).join("") : "<li class='muted'>nothing yet</li>") + "</ul></div></section>";
    var finds = "<section><h3>Finds <span class='muted small'>offers the merchant rated (gain for a fighter, % per 1M gold)</span></h3><div class='card'><table class='srcs'><tr><th>item</th><th>for</th><th>price</th><th>gain</th><th>per 1M</th></tr>" +
      market.finds.slice(0, 25).map(function (f) { return "<tr" + (f.better ? "" : " class='off'") + "><td>" + itemChip(f.item) + "</td><td>" + esc(f.fighter || "") + "</td><td>" + gp(f.price) + "</td><td>" + (f.gain != null ? "+" + f.gain + " %" : "–") + "</td><td>" + (f.perM != null ? f.perM : "–") + "</td></tr>"; }).join("") + "</table></div></section>";
    var sales = "<section><h3>Sold to players' buy orders</h3><div class='card'><ul class='list'>" + (market.sales.length ? market.sales.map(function (s) { return "<li><span class='time'>" + hhmm(s.at) + "</span>" + itemChip({ name: s.item, level: s.level || 0 }, s.q > 1 ? "×" + s.q : "") + " " + gp(s.price * (s.q || 1)) + " <span class='muted small'>to " + esc(s.buyer || "?") + " · " + esc(s.server || "") + "</span></li>"; }).join("") : "<li class='muted'>nothing yet</li>") + "</ul></div></section>";
    var vr = market.valueReport ? "<p class='muted small'>Leader's gold value estimate: " + human(market.valueReport.goldPerHour) + " gold/h (" + hhmm(market.valueReport.at) + ").</p>" : "";
    return rounds + bought + finds + sales + vr;
  }

  // ---- History ----
  function historyPage() {
    var pick = "<div class='subnav'>" + [6, 24, 72, 168].map(function (h) { return "<a href='#' data-hh='" + h + "'" + (h === historyHours ? " class='on'" : "") + ">" + (h < 48 ? h + " h" : h / 24 + " days") + "</a>"; }).join("") + "</div>";
    if (!histData) return pick + "<div class='card muted'>loading…</div>";
    var S = histData.samples;
    var namesAll = {};
    S.forEach(function (s) { Object.keys(s.chars).forEach(function (n) { namesAll[n] = s.chars[n]; }); });
    var fighters = Object.keys(namesAll).filter(function (n) { return n !== "VizMerch"; }).sort();
    var colorOf = function (n) {
      var c = characters().filter(function (x) { return x.name === n; })[0];
      return ccol(c && c.live ? c.live.ctype : null);
    };
    var series = function (fn, list) { return (list || fighters).map(function (n) { return { name: n, color: colorOf(n), points: S.filter(function (s) { return s.chars[n] && fn(s.chars[n]) != null; }).map(function (s) { return [s.t, fn(s.chars[n])]; }) }; }); };
    var xp = lineChart(series(function (c) { return c.xph; }), { zero: true });
    var lvl = lineChart(series(function (c) { return c.level + (c.max_xp ? c.xp / c.max_xp : 0); }), { fmt: function (v) { return (Math.round(v * 100) / 100).toFixed(2); } });
    var gph = lineChart(series(function (c) { return c.chests && c.chests.spanMs > 60000 ? c.chests.gold / c.chests.spanMs * 3600000 : null; }), { zero: true });
    var kills = lineChart([{ name: "team", color: "#8d96a8", points: S.map(function (s) { var k = 0; Object.keys(s.chars).forEach(function (n) { var c = s.chars[n]; if (c.chests && c.chests.spanMs > 60000) k = Math.max(k, c.chests.count / c.chests.spanMs * 3600000); }); return [s.t, k]; }).filter(function (p) { return p[1] > 0; }) }], { zero: true });
    var gold = lineChart([{ name: "VizMerch", color: CLASS_COLOR.merchant, points: S.filter(function (s) { return s.chars.VizMerch; }).map(function (s) { return [s.t, s.chars.VizMerch.gold]; }) }]);
    return pick + "<p class='muted small'>" + S.length + " samples (one every 5 min, kept 7 days) since " + (S.length ? hhmm(S[0].t) : "–") + ".</p>" +
      "<section><h3>XP per hour</h3><div class='card'>" + xp + "</div></section>" +
      "<section><h3>Level progress</h3><div class='card'>" + lvl + "</div></section>" +
      "<section><h3>Chest gold per hour (each fighter's own share)</h3><div class='card'>" + gph + "</div></section>" +
      "<section><h3>Kills per hour (chests opened)</h3><div class='card'>" + kills + "</div></section>" +
      "<section><h3>Merchant gold</h3><div class='card'>" + gold + "</div></section>";
  }
  function wireHistory() {
    document.querySelectorAll("#page [data-hh]").forEach(function (a) {
      a.onclick = function (e) { e.preventDefault(); historyHours = Number(a.getAttribute("data-hh")); histData = null; render(); loadHistory(); };
    });
  }
  function loadMerchant() { getJson("/api/merchant").then(function (m) { merchant = m; render(); }).catch(function (e) { steerMsg = "merchant: " + e.message; render(); }); }
  function loadMarket() { getJson("/api/market").then(function (m) { market = m; render(); }).catch(function (e) { steerMsg = "market: " + e.message; render(); }); }
  function loadHistory() { getJson("/api/history?h=" + historyHours).then(function (h) { histData = h; render(); }).catch(function (e) { steerMsg = "history: " + e.message; render(); }); }
  var pageLoadedAt = {};
  function loadForPage(p, force) {
    var every = { merchant: 30000, market: 60000, history: 60000, overview: 120000 };
    if (!every[p]) return;
    if (!force && Date.now() - (pageLoadedAt[p] || 0) < every[p]) return;
    pageLoadedAt[p] = Date.now();
    if (p === "merchant") { loadMerchant(); loadSteer(); } // steer: logged in or not, for the pots' buttons
    if (p === "market") loadMarket();
    if (p === "history") loadHistory();
    if (p === "overview") { loadMonsters(); loadGold(); loadGear(); loadSteer(); } // steer: for the Reset button
  }

  // ---- routing and refresh ----
  function route() {
    var h = location.hash.replace(/^#\/?/, "");
    if (/^c\//.test(h)) return { page: "char", name: decodeURIComponent(h.slice(2)) };
    if (h === "drops") return { page: "drops" };
    if (h === "run") return { page: "run" };
    if (h === "control") return { page: "control" };
    if (h === "control/monsters") return { page: "monsters" };
    if (h === "control/items") return { page: "items" };
    if (h === "control/lists") return { page: "lists" };
    if (h === "merchant") return { page: "merchant" };
    if (h === "market") return { page: "market" };
    if (h === "history") return { page: "history" };
    if (h === "gear") return { page: "gear", name: null };
    if (/^gear\//.test(h)) return { page: "gear", name: decodeURIComponent(h.slice(5)) };
    return { page: "overview" };
  }
  var forceRender = false;
  function render() {
    var r = route(), now = Date.now();
    document.querySelectorAll("nav a").forEach(function (a) { a.className = a.getAttribute("data-page") === (r.page === "char" ? "overview" : (r.page === "monsters" || r.page === "items" || r.page === "lists") ? "control" : r.page) ? "on" : ""; });
    var el = document.getElementById("page");
    var focus = document.activeElement && document.activeElement.id === "f-text";
    // Control: no redraw while a choice or the password field has the focus (the 5 s refresh would drop it)
    var busy = !forceRender && (r.page === "control" || r.page === "monsters" || r.page === "items" || r.page === "lists" || r.page === "gear" || r.page === "merchant") && document.activeElement && el.contains(document.activeElement) && /^(SELECT|INPUT)$/.test(document.activeElement.tagName);
    if (!busy) el.innerHTML = r.page === "char" ? characterPage(r.name, now) : r.page === "drops" ? dropsPage() : r.page === "run" ? runPage(now) : r.page === "control" ? controlPage() : r.page === "monsters" ? monstersPage() : r.page === "items" ? itemsPage() : r.page === "lists" ? listsPage() : r.page === "gear" ? gearPage() : r.page === "merchant" ? merchantPage() : r.page === "market" ? marketPage() : r.page === "history" ? historyPage() : overview(now);
    if ((r.page === "control" || r.page === "monsters" || r.page === "items") && !busy) wireControl();
    if (r.page === "items" && !busy) wireItems();
    if (r.page === "lists" && !busy && lists) wireLists();
    if (r.page === "monsters" && !busy) wireMonsters();
    if (r.page === "gear" && !busy) wireGear();
    if (r.page === "merchant" && !busy) wireMerchant();
    if (r.page === "history" && !busy) wireHistory();
    if (r.page === "overview" && !busy) wireOverview();
    forceRender = false;
    if (r.page === "drops") {
      var sel = document.getElementById("f-who"), inp = document.getElementById("f-text");
      sel.onchange = function () { dropFilter.who = sel.value; render(); };
      inp.oninput = function () { dropFilter.text = inp.value; render(); };
      if (focus) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
    var since = report && report.start ? "since " + hhmm(report.start) + " (" + ago(now - report.start) + ")" + (report.version ? " · bot v" + report.version : "") : "";
    document.getElementById("since").textContent = since;
    document.getElementById("updated").textContent = lastOk ? "updated " + new Date(lastOk).toLocaleTimeString() : "";
  }
  function getJson(url) { return fetch(url, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(url + ": HTTP " + r.status); return r.json(); }); }
  function load() {
    Promise.all([getJson("/api/live"), getJson("/api/report")]).then(function (res) {
      live = res[0]; report = res[1]; lastOk = Date.now();
      if (/^(control|monsters|items)$/.test(route().page)) { loadSteer(); loadModel(); }
      if (route().page === "gear" && !gearEdit) { loadSteer(); loadGear(); }
      if (route().page === "lists") { loadSteer(); loadLists(); }
      loadForPage(route().page);
      document.getElementById("error").style.display = "none";
      render();
    }).catch(function (e) {
      var el = document.getElementById("error");
      el.textContent = "No data from the server: " + e.message;
      el.style.display = "block";
    });
  }
  window.addEventListener("hashchange", function () { picked = ""; steerMsg = ""; gearEdit = null; gearSearch = ""; listDraft = null; listText = ""; if (route().page === "lists") { loadSteer(); loadLists(); } forceRender = true; render(); if (/^(control|monsters|items)$/.test(route().page)) { loadSteer(); loadMonsters(); loadModel(); } if (route().page === "gear") { loadSteer(); loadGear(); } loadForPage(route().page, true); });
  // A tap on an item cell shows its name under the sheet (phones have no hover); kept across the 5 s refresh.
  var picked = "";
  document.getElementById("page").addEventListener("click", function (e) {
    var s = e.target.closest && e.target.closest(".slot[data-label]");
    if (!s) return;
    picked = s.getAttribute("data-label");
    var el = document.getElementById("picked");
    if (el) { el.textContent = picked; el.className = "picked small"; }
  });
  var renderPage = render;
  render = function () {
    renderPage();
    var el = document.getElementById("picked");
    if (el && picked) { el.textContent = picked; el.className = "picked small"; }
  };
  getJson("/api/names").then(function (n) { names = n; render(); }).catch(function () { /* keys instead of names */ });
  if (/^(control|monsters|items)$/.test(route().page)) { loadSteer(); loadMonsters(); loadModel(); }
  if (route().page === "gear") { loadSteer(); loadGear(); }
  if (route().page === "lists") { loadSteer(); loadLists(); }
  loadForPage(route().page, true);
  load();
  setInterval(load, 5000);
})();
