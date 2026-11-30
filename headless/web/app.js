// The web app's pages (docs/headless/WEBAPP.md phase C, 2026-11-30): Overview, a page per character, Drops, Run.
// Reads /api/live (the bots' state files), /api/report (caracAL's log and storage) and /api/names (display names from the
// game data) - it only watches. Every text from the game or the log is escaped before it is shown.
(function () {
  "use strict";
  var names = { items: {}, monsters: {}, maps: {} };
  var live = null, report = null, lastOk = 0;
  var dropFilter = { who: "", text: "" };
  var SLOTS = ["helmet", "chest", "pants", "shoes", "gloves", "mainhand", "offhand", "earring1", "earring2", "ring1", "ring2", "amulet", "belt", "cape", "orb", "elixir"];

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
    facts.push(fact("Chest gold", "<span class='gold'>" + human(team.gold) + "</span> <span class='muted small'>(last " + dur(team.span) + ")</span>", "big"));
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
    var slots = Object.keys(L.slots || {});
    var ordered = SLOTS.filter(function (k) { return slots.indexOf(k) >= 0; }).concat(slots.filter(function (k) { return SLOTS.indexOf(k) < 0; }).sort());
    var gear = "<section><h3>Gear</h3><div class='card'><table class='gear'>" + ordered.map(function (k) {
      var it = L.slots[k];
      return "<tr><td>" + esc(k) + "</td><td>" + esc(itemName(it.name)) + (it.level ? " <b>+" + it.level + "</b>" : "") + (it.stat ? " <span class='muted'>(" + esc(it.stat) + ")</span>" : "") + (it.p ? " <span class='pill'>" + esc(it.p) + "</span>" : "") + "</td></tr>";
    }).join("") + "</table></div></section>";
    var items = (L.items || []).filter(Boolean);
    var bag = "<section><h3>Bag <span class='muted small'>" + items.length + " / " + (L.isize || (L.items || []).length) + "</span></h3><div class='card'>" +
      (items.length ? items.map(function (i) { return "<span class='chip'>" + esc(itemText(i)) + (i.l ? " 🔒" : "") + "</span>"; }).join("") : "<span class='muted'>empty</span>") + "</div></section>";
    var journal = "<section><h3>Journal</h3><div class='card'><ul class='list'>" + ((L.journal || []).slice().reverse().map(function (j) {
      return "<li><span class='time'>" + hhmm(j[0]) + "</span>" + esc(j[1]) + "</li>";
    }).join("") || "<li class='muted'>empty</li>") + "</ul></div></section>";
    return head + gear + bag + latestDrops(20, L.name) + journal;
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
      "</ul></div><p class='muted small'>The last 50 drops per character since its bot started - the items we looted and the gold of the chests we opened.</p>";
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

  // ---- routing and refresh ----
  function route() {
    var h = location.hash.replace(/^#\/?/, "");
    if (/^c\//.test(h)) return { page: "char", name: decodeURIComponent(h.slice(2)) };
    if (h === "drops") return { page: "drops" };
    if (h === "run") return { page: "run" };
    return { page: "overview" };
  }
  function render() {
    var r = route(), now = Date.now();
    document.querySelectorAll("nav a").forEach(function (a) { a.className = a.getAttribute("data-page") === (r.page === "char" ? "overview" : r.page) ? "on" : ""; });
    var el = document.getElementById("page");
    var focus = document.activeElement && document.activeElement.id === "f-text";
    el.innerHTML = r.page === "char" ? characterPage(r.name, now) : r.page === "drops" ? dropsPage() : r.page === "run" ? runPage(now) : overview(now);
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
      document.getElementById("error").style.display = "none";
      render();
    }).catch(function (e) {
      var el = document.getElementById("error");
      el.textContent = "No data from the server: " + e.message;
      el.style.display = "block";
    });
  }
  window.addEventListener("hashchange", render);
  getJson("/api/names").then(function (n) { names = n; render(); }).catch(function () { /* keys instead of names */ });
  load();
  setInterval(load, 5000);
})();
