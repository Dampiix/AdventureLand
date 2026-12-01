// The web app's pages (docs/headless/WEBAPP.md phase C, 2026-11-30): Overview, a page per character, Drops, Run.
// Reads /api/live (the bots' state files), /api/report (caracAL's log and storage) and /api/names (display names from the
// game data) - it only watches. Every text from the game or the log is escaped before it is shown.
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
    return "<div class='slot" + (high ? " high" : "") + "' data-label='" + esc(cellLabel(i)) + "' title='" + esc(cellLabel(i)) + "'>" + icon +
      (i.level ? "<span class='lvl'>" + i.level + "</span>" : "") + (i.q > 1 ? "<span class='qty'>" + human(i.q) + "</span>" : "") +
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
  function overview(now) {
    var cs = characters();
    var team = { chests: 0, gold: 0, span: 0 };
    cs.forEach(function (c) { if (c.live && c.live.chests) { team.chests += c.live.chests.count; team.gold += c.live.chests.gold; team.span = Math.max(team.span, c.live.chests.spanMs || 0); } });
    // The opener only sees its own share of a chest's gold. One account's fighters in a party share equally (the game's
    // party docs; the merchant gets none), so the team got share x our fighters in the leader's party (2026-12-01).
    var leader = (cs.filter(function (c) { return c.live && c.live.role === "leader"; })[0] || {}).name;
    team.fighters = cs.filter(function (c) { return c.live && c.live.role !== "merchant" && (c.name === leader || (leader && c.live.party === leader)); }).length || 1;
    var html = "<div class='grid'>" + cs.map(function (c) {
      var L = c.live, R = c.run, s = state(c, now);
      var head = "<h2><span><span class='dot bg-" + s.cls + "'></span>" + esc(c.name) + "</span><span>" +
        (L && L.manual ? "<span class='pill manual'>manual</span> " : "") + "<span class='pill'>" + esc((L && L.role) || (R && R.role) || "?") + "</span></span></h2>";
      if (!L) return "<div class='card'>" + head + "<div class='muted small'>no state file yet" + (R && R.beatAt ? " · heartbeat " + ago(now - R.beatAt) : "") + "</div></div>";
      var lvl = "<div class='muted small'>" + esc(L.ctype || "") + " · level " + L.level + " · " + esc(L.server || "") + " · " + esc(mapName(L.map)) + "</div>";
      var xp = bar("xp", L.xp, L.max_xp, pct(L.xp, L.max_xp).toFixed(1) + " % XP");
      var rows = "<div class='row small'><span class='muted'>XP/h</span><span>" + human(L.xpPerHour) + "</span></div>" +
        "<div class='row small'><span class='muted'>level-up in</span><span>" + dur(L.levelUpInMs) + "</span></div>" +
        "<div class='row small'><span class='muted'>gold</span><span class='gold'>" + human(L.gold) + "</span></div>";
      var hp = bar("hp", L.hp, L.max_hp, "HP " + human(L.hp) + " / " + human(L.max_hp)) + bar("mp", L.mp, L.max_mp, "MP " + human(L.mp) + " / " + human(L.max_mp));
      var r = R && R.restarts, rs = [];
      if (r) { if (r.hops) rs.push(r.hops + " hops"); if (r.takes) rs.push(r.takes + " take"); if (r.watchdog) rs.push(r.watchdog + " watchdog"); if (r.retries) rs.push(r.retries + " login retries"); if (r.unplanned) rs.push("<span class='bad'>" + r.unplanned + " unplanned</span>"); }
      var doing = "<div class='doing'>" + (s.dead ? "<span class='bad'>DEAD</span> " : "") + esc(L.status || "") +
        (doingText(L) ? "<div class='muted'>" + esc(doingText(L)) + "</div>" : "") + "</div>";
      var foot = "<div class='muted small' style='margin-top:6px'>updated " + (s.age == null ? "–" : ago(s.age)) + " ago" + (R ? " · starts " + R.starts + (rs.length ? " (" + rs.join(", ") + ")" : "") : "") + "</div>";
      return "<a class='card' href='#/c/" + encodeURIComponent(c.name) + "'>" + head + lvl + xp + rows + hp + doing + foot + "</a>";
    }).join("") + "</div>";
    var facts = [];
    facts.push(fact("Chests opened", team.chests + " <span class='muted small'>(last " + dur(team.span) + ")</span>", "big"));
    facts.push(fact("Team chest gold", "<span class='gold'>" + human(team.gold * team.fighters) + "</span> <span class='muted small'>(last " + dur(team.span) + ")</span>" +
      "<div class='muted small'>opener's share " + human(team.gold) + " × " + team.fighters + " fighters (equal split)</div>", "big"));
    if (report && report.merchantGold) facts.push(fact("Merchant gold", "<span class='gold'>" + human(report.merchantGold.now) + "</span>", "big"));
    if (report) {
      facts.push(fact("Deaths", report.deaths && report.deaths.count ? "<span class='bad'>" + report.deaths.count + "</span>" : "<span class='ok'>none</span>", "big"));
      facts.push(fact("Errors", report.errors && report.errors.last ? "<span class='warn'>" + report.errors.caught + "</span>" : "<span class='ok'>none</span>", "big"));
    }
    return html + "<section><h3>Team</h3><div class='facts'>" + facts.join("") + "</div></section>" + latestDrops(8, "");
  }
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
      "</ul></div><p class='muted small'>The last 50 drops per character since its bot started - the items we looted and the gold of the chests we opened (the opener's own share; each of our fighters in the party got the same).</p>";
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
      onOff("merchantRole.pontyRound.enabled", "Ponty round", "The merchant's round over all servers.") + "</div></section>";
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
    var fs = document.getElementById("farmset");
    if (fs) fs.onclick = function () {
      var sel = document.getElementById("farmsel"), v = sel.value || null;
      sel.blur(); // the page redraws only without a focused choice
      sendCmd({ cmd: "set", key: "targeting.farm", value: v }, "farm target: " + (v ? monName(v) : "the bot decides"));
    };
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
    return "<div class='subnav'><a href='#/control'" + (on === "control" ? " class='on'" : "") + ">Switches</a><a href='#/control/monsters'" + (on === "monsters" ? " class='on'" : "") + ">Monsters</a><a href='#/control/items'" + (on === "items" ? " class='on'" : "") + ">Items</a></div>";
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
      (x.farmedMs ? "<div class='muted'>farmed " + dur(x.farmedMs) + "</div>" : "") + "</div>";
  }
  function shortWhy(w) { w = String(w || "not safe"); return w.length > 38 ? w.slice(0, 36) + "…" : w; }
  function loadModel() {
    getJson("/api/model").then(function (m) { model = m; }).catch(function () { /* tiles without the model */ });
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

  // ---- routing and refresh ----
  function route() {
    var h = location.hash.replace(/^#\/?/, "");
    if (/^c\//.test(h)) return { page: "char", name: decodeURIComponent(h.slice(2)) };
    if (h === "drops") return { page: "drops" };
    if (h === "run") return { page: "run" };
    if (h === "control") return { page: "control" };
    if (h === "control/monsters") return { page: "monsters" };
    if (h === "control/items") return { page: "items" };
    return { page: "overview" };
  }
  var forceRender = false;
  function render() {
    var r = route(), now = Date.now();
    document.querySelectorAll("nav a").forEach(function (a) { a.className = a.getAttribute("data-page") === (r.page === "char" ? "overview" : (r.page === "monsters" || r.page === "items") ? "control" : r.page) ? "on" : ""; });
    var el = document.getElementById("page");
    var focus = document.activeElement && document.activeElement.id === "f-text";
    // Control: no redraw while a choice or the password field has the focus (the 5 s refresh would drop it)
    var busy = !forceRender && (r.page === "control" || r.page === "monsters" || r.page === "items") && document.activeElement && el.contains(document.activeElement) && /^(SELECT|INPUT)$/.test(document.activeElement.tagName);
    if (!busy) el.innerHTML = r.page === "char" ? characterPage(r.name, now) : r.page === "drops" ? dropsPage() : r.page === "run" ? runPage(now) : r.page === "control" ? controlPage() : r.page === "monsters" ? monstersPage() : r.page === "items" ? itemsPage() : overview(now);
    if ((r.page === "control" || r.page === "monsters" || r.page === "items") && !busy) wireControl();
    if (r.page === "items" && !busy) wireItems();
    if (r.page === "monsters" && !busy) wireMonsters();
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
      document.getElementById("error").style.display = "none";
      render();
    }).catch(function (e) {
      var el = document.getElementById("error");
      el.textContent = "No data from the server: " + e.message;
      el.style.display = "block";
    });
  }
  window.addEventListener("hashchange", function () { picked = ""; steerMsg = ""; render(); if (/^(control|monsters|items)$/.test(route().page)) { loadSteer(); loadMonsters(); loadModel(); } });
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
  load();
  setInterval(load, 5000);
})();
