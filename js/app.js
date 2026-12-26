/* ============================================================
 * app.js -- wiring
 * ============================================================
 * As in the cycling app there is no server that knows the truth: every phone receives the
 * positions of the others, finds out by itself on which lift or slope they are, and computes the
 * times to the meeting point. On the wire (encrypted, crypto.js):
 *
 *   { i, n, la, lo, v, e, t, m }     position; m: the meeting point this phone knows
 *   { i, n, p: 1, pa, po, t }        waiting in the lobby, p: 0 has left
 *   { i, n, q, mid, t }              short message
 *   meeting point m: { la, lo, n: name, t: when chosen }; the newest one counts, n '' = cancelled
 * ============================================================ */

(function () {
    'use strict';

    var SEND_MS = 2500, LOST_MS = 45000, GONE_MS = 1800000, LEAD = 900;
    var me = { id: null, name: null }, secret = null, key = null, topic = null;
    var R = null, running = false, sim = null, simTimer = null, warp = 1, simMe = null;
    var people = {}, track = [], myFix = null, lastSend = 0, meet = null, etas = {}, way = null, lastCalc = 0;
    var resortMap = null, liveMap = null, lobbyMap = null, tileMaps = [], area = null, listTab = 'lifts', follow = true, picking = false;

    function $(id) { return document.getElementById(id); }
    function isLive() { return running || !!sim; }
    function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
    function now() { return sim ? sim.now() : Date.now(); }
    function esc(s) { return UI.escapeHtml(s); }

    /* ---------------- You ---------------- */
    function initMe() { me.id = store('rid'); if (!me.id) { me.id = Math.random().toString(36).slice(2, 10); store('rid', me.id); } me.name = store('rname') || T('Gast {id}', { id: me.id.slice(0, 3) }); $('inName').value = me.name; }
    function syncMe() { $('meTitle').textContent = me.name; $('btnMe').textContent = me.name.trim().charAt(0).toUpperCase() || '?'; }
    function setName(n) { me.name = n || me.name; $('inName').value = me.name; store('rname', me.name); syncMe(); }

    /* ---------------- Group ---------------- */
    async function initRoom(from) {                                    // from: an invitation the app was opened with
        var fr = new URLSearchParams(from || location.hash.replace(/^#/, '')), who = (fr.get('n') || '').trim().slice(0, 14), res = fr.get('r');
        secret = fr.get('k'); var invited = !!secret && secret.length >= 20;
        if (!invited) secret = store('ski:room') || Crypt.newSecret();
        store('ski:room', secret); if (Resorts.has(res)) setResort(res);
        history.replaceState(null, '', location.pathname + location.search);
        topic = 'slopeday/v1/' + await Crypt.roomId(secret); key = await Crypt.aesKey(secret);
        if (invited && who !== store('rname')) showJoin(who);
    }
    function link() { var n = store('rname'); return Native.base() + '#k=' + secret + '&r=' + (R ? R.key : '') + (n ? '&n=' + encodeURIComponent(n) : ''); }
    async function invited(h) {                                        // an invitation while the app is already open
        if (running) { Msg.note(T('Einladung'), T('Beende zuerst deinen Skitag.'), 'flag'); return; }
        if (sim) stop(); if (!$('sum').hidden) closeDay(); if (new URLSearchParams(h).get('k') !== secret) { lobbyClose(); stopNet(); }
        await initRoom(h); if ($('joinView').hidden) go(R ? 'lobby' : 'home');
    }
    function pasteLink() { var u = prompt(T('Füge den Link ein, den du bekommen hast:'), ''); if (!u) return; var h = Native.invite(u); if (h) invited(h); else alert(T('Das ist kein Einladungslink von Slopeday.')); }
    var joinFrom = '';
    function showJoin(who) { joinFrom = who; $('joinTitle').textContent = who ? T('{name} wartet auf dich.', { name: who }) : T('Du bist eingeladen.'); $('joinLead').textContent = R ? T('Skitag in {r}. Ihr seht live, wer wo ist. Ohne Konto, ohne Installation.', { r: R.name }) : T('Ihr seht live, wer wo ist. Ohne Konto, ohne Installation.'); $('joinName').value = store('rname') || ''; $('joinView').hidden = false; drawJoin(); }
    function drawJoin() {
        var n = $('joinName').value.trim() || T('Du'), H = Math.max(150, $('joinArt').clientHeight);
        $('joinArt').innerHTML = '<svg aria-hidden="true"><path class="hline" d="M46 0V' + H + '"/>' + (joinFrom ? '<circle class="hdot" cx="46" cy="' + (H - 170) + '" r="10"/><text x="84" y="' + (H - 162) + '">' + esc(joinFrom) + '</text>' : '') + '<circle class="hdot me" cx="46" cy="' + (H - 80) + '" r="16"/><text class="me" x="84" y="' + (H - 70) + '">' + esc(n) + '</text></svg>';
    }
    async function share(btn) {
        var u = link(); if (Native.on) { try { await Native.shareLink(u); } catch (e) { prompt(T('Diesen Link weitergeben:'), u); } return; } try { if (navigator.share) { await navigator.share({ title: 'Slopeday', url: u }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
        try { await navigator.clipboard.writeText(u); btn.textContent = T('Link kopiert'); setTimeout(function () { btn.textContent = T('Link senden'); }, 1800); } catch (e) { prompt(T('Diesen Link weitergeben:'), u); }
    }

    /* ---------------- Network ---------------- */
    var netOn = false;
    function startNet() { if (netOn || !key) return; netOn = true; Net.start({ topic: topic, relayUrl: new URLSearchParams(location.search).get('relay'), onMessage: onWire, onState: function (s, d) { UI.net(s === 'online' ? 'online' : s === 'error' ? 'err' : 'wait', s === 'error' ? d || T('Fehler') : s === 'online' ? '' : T('verbinde …')); } }); }
    function stopNet() { netOn = false; Net.stop(); UI.net('off', ''); }
    function publish(m) { return key ? Crypt.seal(key, m).then(Net.publish) : Promise.resolve(); }
    async function onWire(str) { var m = await Crypt.open(key, str); if (m && m.i && m.i !== me.id) receive(m); }
    function receive(m) {
        if (m.q) { Msg.receive(m); return; }
        if (!isLive()) { lobbyGet(m); return; }
        if (typeof m.la !== 'number' || typeof m.lo !== 'number') return;
        heard(m.i, typeof m.n === 'string' ? m.n.slice(0, 14) : T('Gast'), { lat: m.la, lon: m.lo, speed: typeof m.v === 'number' ? m.v : null, ele: typeof m.e === 'number' ? m.e : null, t: typeof m.t === 'number' ? m.t : Date.now() });
        if (m.m && typeof m.m.t === 'number' && (!meet || m.m.t > meet.t)) { setMeet(m.m.n ? { lat: m.m.la, lon: m.m.lo, name: String(m.m.n).slice(0, 34), t: m.m.t } : { off: true, t: m.m.t }, m.n); }
    }
    function sendMine() { if (!running || !myFix) return; var c = myFix.coords, o = { i: me.id, n: me.name, la: +c.latitude.toFixed(5), lo: +c.longitude.toFixed(5), v: Math.round((c.speed || 0) * 10) / 10, e: c.altitude !== null && !isNaN(c.altitude) ? Math.round(c.altitude) : null, t: myFix.timestamp || Date.now() }; if (meet) o.m = meet.off ? { la: 0, lo: 0, n: '', t: meet.t } : { la: +meet.lat.toFixed(5), lo: +meet.lon.toFixed(5), n: meet.name, t: meet.t }; publish(o); }
    function sendMsg(code, mid) { if (sim) return 'sim'; if (!running || !Net.online()) return 'offline'; var p = { i: me.id, n: me.name, t: Date.now(), q: code, mid: mid }; publish(p); setTimeout(function () { publish(p); }, 1500); return 'sent'; }

    /* ---------------- Positions ---------------- */
    function heard(id, name, f) {
        var p = people[id]; if (!p) p = people[id] = { id: id, count: Days.counter(R) };
        p.name = name; p.seen = f.t; p.st = p.count.feed(f); p.lat = f.lat; p.lon = f.lon; return p;
    }
    var lastDraft = 0;
    function onFix(pos) {
        myFix = pos; UI.net(Net.online() || !isLive() ? 'online' : 'wait', T('kein Netz, nur eigene Daten'));
        if (!running) { lobbyDraw(); return; }
        var c = pos.coords, t = pos.timestamp || Date.now(), f = { lat: c.latitude, lon: c.longitude, speed: c.speed !== null && !isNaN(c.speed) ? c.speed : null, ele: c.altitude, t: t };
        if (c.accuracy > 120) return;                                  // in a cabin made of metal GPS sometimes only guesses
        heard(me.id, me.name, f); var l = track[track.length - 1]; if (!l || t - l.t > 3500) track.push({ lat: f.lat, lon: f.lon, t: t });
        if (Date.now() - lastSend > SEND_MS) { lastSend = Date.now(); Net.poke(); sendMine(); }
        if (document.hidden && Date.now() - lastDraft > 60000) { lastDraft = Date.now(); Days.draft(R.key, track); }
    }
    function onGpsError(m, no) { if (no && Native.on && confirm(m + '\n\n' + T('Einstellungen öffnen?'))) Native.settings(); UI.net('err', m); lobbyNote = m; if (!running) lobbyDraw(); }

    /* Where is somebody, in words */
    function place(p, short) {
        var s = p.st; if (!s || s.h === null && !s.run && !s.lift) return { txt: T('noch kein Standort') };
        if (s.mode === 'lift') return { w: s.lift, txt: s.lift.name, dir: s.up ? 'up' : 'down' };
        var spot = s.mode === 'stand' ? Resorts.spots(R).map(function (q) { return { q: q, d: Math.hypot(q.x - s.x, q.y - s.y) }; }).filter(function (q) { return q.d < 70; }).sort(function (a, b) { return a.d - b.d; })[0] : null;
        if (spot) return { txt: spot.q.kind === 'low' || spot.q.kind === 'top' ? Meet.kind(spot.q) + ' ' + spot.q.name : spot.q.name, stand: true };
        if (s.run) return { w: s.run.grp, txt: UI.label(s.run.grp), stand: s.mode === 'stand' };
        var b = R.box(); if (s.x < b.x0 - 1200 || s.x > b.x1 + 1200 || s.y < b.y0 - 1200 || s.y > b.y1 + 1200) return { txt: T('nicht im Skigebiet') };
        return { txt: T('abseits der Pisten') };
    }

    /* ---------------- Meeting point ---------------- */
    function chosen(s) {                                               // s: spot of the network or null, by you
        var t = now(); setMeet(s ? { lat: s.lat, lon: s.lon, name: s.name, t: t } : { off: true, t: t }, null);
        if (sim) sim.setMeet(s ? meet.spot : null); else { sendMine(); setTimeout(sendMine, 1500); }
        if (s) Msg.note(T('Treffpunkt für alle'), s.name, 'flag');
    }
    function setMeet(m, by) {
        var old = meet; meet = m; way = null; etas = {}; lastCalc = 0; picking = false;
        if (!m.off) {
            var q = R.frame.toXY(m.lat, m.lon), s = Resorts.spots(R).filter(function (x) { return Math.hypot(x.x - q.x, x.y - q.y) < 25 && x.name === m.name; })[0], n = s ? s.node : (R.near(q.x, q.y, 800)[0] || {}).i;
            m.spot = s || { id: 'x', name: m.name, kind: 'me', node: n, x: q.x, y: q.y, lat: m.lat, lon: m.lon, h: n === undefined ? null : R.N[n].h }; m.x = q.x; m.y = q.y; m.h = m.spot.h;
            if (by) { Msg.note(T('{n} schlägt vor', { n: by }), m.name, 'flag'); if (Native.on) { Native.buzz(); Native.notify(T('{n} schlägt vor', { n: by }), m.name); } else if (navigator.vibrate) { try { navigator.vibrate([120, 60, 120]); } catch (e) {} } }
        } else if (by && old && !old.off) Msg.note(by, T('Treffpunkt aufgehoben'), 'flag');
        render();
    }
    function there(p) { return meet && !meet.off && p.st && p.st.x !== null && Math.hypot(p.st.x - meet.x, p.st.y - meet.y) < 65; }
    function calc() {                                                  // times to the meeting point, every few seconds
        if (!meet || meet.off || meet.spot.node === undefined || Date.now() - lastCalc < 2500) return; lastCalc = Date.now();
        Object.keys(people).forEach(function (id) {
            var p = people[id]; if (there(p)) { etas[id] = 0; if (id === me.id) way = null; return; }
            var res = Resorts.reach(R, p.count.tracker.entry()); etas[id] = res.t[meet.spot.node];
            if (id === me.id) { var n = Resorts.trail(res, meet.spot.node); way = n ? { nodes: n, legs: Resorts.legs(R, res, n) } : null; }
        });
    }
    function eta(id) { var t = etas[id]; return t === undefined ? '' : t === 0 ? T('da') : isFinite(t) ? T('{n} Min.', { n: UI.mins(t) }) : '–'; }
    function legsHtml(max) {
        if (!way || !way.legs.length) return '';
        var l = way.legs, cut = l.length > max; return l.slice(0, max).map(function (x) { return x.lift ? UI.badge(x.what, true) + '<em>' + esc(x.what.name) + '</em>' : UI.badge(x.what, true) + (x.what.ref ? '' : '<em>' + esc(UI.label(x.what)) + '</em>'); }).join('') + (cut ? '<em>…</em>' : '');
    }

    /* ---------------- Live screen ---------------- */
    function render() {
        if (!isLive()) return;
        var mine = people[me.id], s = mine && mine.st, o = { big: '--', unit: '', l: T('Suche deinen Standort …'), r: '', part: null }, up = false;
        if (s && s.h !== null) {
            var w = place(mine), badge = w.w ? UI.badge(w.w, true) : '';
            if (s.mode === 'lift') { up = true; var m = Math.ceil(s.left / 60); o.big = s.left < 50 ? '<1' : String(m); o.unit = s.up ? T('Min. bis oben') : T('Min. bis unten'); o.l = badge + esc(w.txt); o.r = T('noch {n} m', { n: UI.thou(Math.abs((s.up ? s.lift.h1 : s.lift.h0) - s.h)) }); o.part = s.part; }
            else if (s.mode === 'stand') { o.big = UI.thou(s.h); o.unit = T('Meter Höhe'); o.l = badge + esc(w.txt); }
            else { o.big = String(Math.round(s.speed * 3.6)); o.unit = 'km/h'; o.l = badge + esc(w.txt); o.r = UI.thou(s.h) + ' m'; }
        }
        $('big').textContent = $('mapBig').textContent = o.big; $('big').classList.toggle('mid', o.big.length > 3); $('mapBig').classList.toggle('mid', o.big.length > 3); $('bigUnit').textContent = o.unit;
        html('nowL', o.l); html('mapL', o.l); $('nowR').textContent = o.r; $('nowBar').hidden = o.part === null; $('nowFill').style.width = Math.round((o.part || 0) * 100) + '%';
        if ($('v-live').classList.contains('up') !== up) { $('v-live').classList.toggle('up', up); chrome(); }
        calc();
        var on = meet && !meet.off; $('meetBar').hidden = !on;
        if (on) html('meetBar', '<b>' + esc(meet.name) + '</b><strong class="num">' + (there(mine || {}) ? T('Du bist da') : eta(me.id)) + '</strong>' + (way ? '<span class="legs">' + legsHtml(7) + '</span>' : ''));
        $('mapR').textContent = on ? meet.name + ', ' + eta(me.id) : o.unit === 'km/h' ? o.r : o.unit;
        if ($('lv-hill').classList.contains('active')) hill(); else drawLive();
    }
    function html(id, h) { var el = $(id); if (el._h !== h) { el.innerHTML = h; el._h = h; } }

    /* The mountain: one line, everybody at his height. Names that would cover each other move apart. */
    var rows = {}, ROW = 56;
    function hill() {
        var box = $('hill'), H = box.clientHeight, t = now(), on = meet && !meet.off, l = [], lo = Infinity, hi = -Infinity;
        Object.keys(people).forEach(function (id) { var p = people[id]; if (id !== me.id && t - p.seen > GONE_MS) { delete people[id]; return; } if (!p.st || p.st.h === null) return; l.push({ id: id, p: p, h: p.st.h, me: id === me.id, gone: t - p.seen > LOST_MS }); });
        if (on && meet.h !== null) l.push({ id: '*', h: meet.h, flag: true });
        if (!box.firstChild) box.innerHTML = '<div class="hillin"><svg aria-hidden="true"></svg><div class="hticks"></div><div class="hrows"></div><button class="hinvite"></button></div>';
        var inn = box.firstChild, alone = l.filter(function (q) { return !q.flag; }).length < 2 && !sim; inn.lastChild.hidden = !alone; if (alone) inn.lastChild.textContent = T('Noch niemand da? Link senden');
        if (!l.length) { inn.querySelector('svg').innerHTML = '<path class="hline" d="M46 0V' + H + '"/>'; return; }
        l.forEach(function (q) { lo = Math.min(lo, q.h); hi = Math.max(hi, q.h); });
        var mid = (lo + hi) / 2, span = Math.max(260, (hi - lo) * 1.02), top = 34, bot = alone ? 74 : 34, HH = Math.max(H, l.length * ROW + 20); lo = mid - span / 2; hi = mid + span / 2;
        function y(h) { return top + (hi - h) / span * (HH - top - bot); }
        l.forEach(function (q) { q.y = q.ly = y(q.h); }); l.sort(function (a, b) { return a.y - b.y || (a.flag ? 1 : -1); });
        for (var k = 0; k < 40; k++) { var mv = false; for (var i = 1; i < l.length; i++) { var d = ROW - (l[i].ly - l[i - 1].ly); if (d > .5) { l[i].ly += d / 2; l[i - 1].ly -= d / 2; mv = true; } } if (l[0].ly < 28) { l[0].ly = 28; } var z = l[l.length - 1]; if (z.ly > HH - 28) z.ly = HH - 28; if (!mv) break; }
        inn.style.height = HH + 'px';
        var step = span > 900 ? 200 : span > 400 ? 100 : 50, g = '<path class="hline" d="M46 0V' + HH + '"/>', tk = '';
        for (var a = Math.ceil(lo / step) * step; a <= hi; a += step) { var ya = y(a).toFixed(0); if (ya < 10 || ya > HH - 8) continue; g += '<path class="htick" d="M38 ' + ya + 'h8"/>'; tk += '<span class="tk num" style="top:' + ya + 'px">' + a + '</span>'; }
        l.forEach(function (q) { g += '<path class="hconn" d="M' + (q.me ? 64 : 57) + ' ' + q.y.toFixed(1) + 'L84 ' + q.y.toFixed(1) + 'L98 ' + q.ly.toFixed(1) + 'H106"/>'; });
        l.slice().sort(function (a2, b) { return (a2.me ? 1 : 0) - (b.me ? 1 : 0); }).forEach(function (q) { g += q.flag ? '<path class="hflag" d="M46 ' + (q.y - 9) + 'l9 9-9 9-9-9z" stroke="var(--bg)" stroke-width="3"/>' : '<circle class="hdot' + (q.me ? ' me' : '') + (q.gone ? ' gone' : '') + '" cx="46" cy="' + q.y.toFixed(1) + '" r="' + (q.me ? 15 : 10) + '"/>'; });
        inn.querySelector('svg').innerHTML = g; var tb = inn.querySelector('.hticks'); if (tb._h !== tk) { tb.innerHTML = tk; tb._h = tk; }
        var seen = {}, rb = inn.querySelector('.hrows');
        l.forEach(function (q) {
            var h, el = rows[q.id];
            if (q.flag) h = '<span><b>' + esc(meet.name) + '</b><small>' + T('Treffpunkt') + ', ' + UI.thou(meet.h) + ' m</small></span>';
            else { var w = place(q.p), arr = w.dir ? '<em>' + (w.dir === 'up' ? '↑' : '↓') + '</em>' : ''; h = '<span><b>' + esc(q.me ? T('Du') : q.p.name) + '</b><small>' + (w.w ? UI.badge(w.w, true) : '') + '<em>' + (q.gone ? T('vor {n} Min.', { n: UI.mins((t - q.p.seen) / 1000) }) + ' ' : '') + esc(w.txt) + '</em>' + (q.gone ? '' : arr) + '</small></span>' + (on ? '<i class="num">' + eta(q.id) + '</i>' : ''); }
            if (!el || !el.parentNode) { el = rows[q.id] = document.createElement('div'); rb.appendChild(el); }
            var c = 'hrow' + (q.me ? ' me' : '') + (q.gone ? ' gone' : ''); if (el.className !== c) el.className = c; if (el._h !== h) { el.innerHTML = h; el._h = h; } el.style.top = q.ly.toFixed(0) + 'px'; seen[q.id] = 1;
        });
        Object.keys(rows).forEach(function (id) { if (!seen[id]) { rows[id].remove(); delete rows[id]; } });
    }

    function dots() { var t = now(); return Object.keys(people).map(function (id) { var p = people[id]; return { lat: p.lat, lon: p.lon, name: id === me.id ? T('Du') : p.name, me: id === me.id, stale: t - p.seen > LOST_MS, h: p.st && p.st.mode === 'lift' ? p.st.h + 6 : null }; }); }
    function drawLive() {
        if (!liveMap) return; var on = meet && !meet.off, ds = dots();
        liveMap.set({ resort: R, people: ds, meet: on ? meet : null, way: on && way ? way.nodes : null });
        if (follow && ds.length && Date.now() - liveMap.moved() > 15000) { var pts = ds.filter(function (d) { return !d.stale; }).map(function (d) { return { lat: d.lat, lon: d.lon }; }); if (on) pts.push({ lat: meet.lat, lon: meet.lon }); liveMap.show(pts, [190, 60, 70], 1100); }
        $('btnAll').textContent = follow ? T('Ganzes Gebiet') : T('Zur Gruppe');
    }
    /* Card for what was tapped on a map */
    function card(el, q, map, live) {
        if (!q) { el.hidden = true; map.set({ pick: null }); return; }
        var t, s = null, w = q.lift || q.group, sub;
        if (q.hut) { t = q.hut.name; sub = (q.hut.bar ? T('Bar') : T('Hütte')) + ', ' + UI.thou(q.hut.h) + ' m'; s = Resorts.spots(R).filter(function (x) { return x.id === q.hut.id; })[0]; }
        else if (q.lift) { t = q.lift.name; sub = UI.kind(q.lift) + ', ' + T('{n} Min.', { n: Math.round(q.lift.min) || 1 }) + ', ' + T('{n} m hoch', { n: UI.thou(q.lift.h1 - q.lift.h0) }); s = Resorts.spots(R).filter(function (x) { return x.id === q.lift.id + (q.end || 'top'); })[0]; }
        else { t = UI.label(q.group); sub = UI.color(q.group.d) + ', ' + UI.dist(q.group.len) + ', ' + T('von {a} auf {b} m', { a: UI.thou(q.group.top), b: UI.thou(q.group.low) }); }
        el.innerHTML = '<div class="pt">' + (w ? UI.badge(w) : '<span class="badge lift">' + UI.icon('hut') + '</span>') + '<b>' + esc(t) + '</b><button class="x" data-x aria-label="' + esc(T('Schließen')) + '">' + UI.icon('x') + '</button></div><p>' + esc(sub) + '</p>' + (live && s ? '<button class="btn me" data-m><span>' + (q.lift ? T('Hier treffen: {k}', { k: Meet.kind(s) }) : T('Hier treffen')) + '</span>' + UI.icon('arrow') + '</button>' : '');
        el.hidden = false; map.set({ pick: w || null });
        el.querySelector('[data-x]').onclick = function () { card(el, null, map); syncRes(); }; var b = el.querySelector('[data-m]'); if (b) b.onclick = function () { card(el, null, map); chosen(s); follow = true; liveMap.free(); render(); };
    }

    /* ---------------- Demo ---------------- */
    function demo() {
        if (running) return; if (!R || !Sim.has(R.key)) setResort(Resorts.list()[0].key);
        lobbyClose(); fresh(); sim = Sim.create({ resort: R, meId: me.id, meName: me.name, lead: LEAD, end: LEAD + 7200 }); sim.t0 = Date.now() - LEAD * 1000; warp = 1;
        for (var i = 0; i < LEAD; i++) tick(true);                     // they have been out for a quarter of an hour
        simTimer = setInterval(function () { for (var k = 0; k < warp && sim && !sim.done; k++) tick(); if (sim && sim.done) stop(); else render(); }, 1000);
        $('simbar').hidden = false; syncWarp(); go('live'); pane('hill');
    }
    function tick(quiet) {
        sim.step().forEach(function (m) { heard(m.id, m.name, m); if (m.me) { var l = track[track.length - 1]; if (!l || m.t - l.t > 3500) track.push({ lat: m.lat, lon: m.lon, t: m.t }); } });
        sim.due().forEach(function (d) { if (quiet) return; if (d.q) Msg.receive({ i: d.who, n: d.n, q: d.q, mid: 'sim' + d.at + sim.t0, t: Date.now() }); else if (d.meet && (!meet || meet.off)) { var s = Resorts.spots(R).filter(function (x) { return d.meet.indexOf(x.name) >= 0; })[0]; if (s) { sim.setMeet(s); setMeet({ lat: s.lat, lon: s.lon, name: s.name, t: now() }, d.n); } } });
        if (sim.left) { sim.left = false; if (meet && !meet.off) { setMeet({ off: true, t: now() }, null); Msg.note(T('Alle waren da'), T('Weiter geht’s'), 'ok'); } }
    }
    function syncWarp() { document.querySelectorAll('[data-warp]').forEach(function (b) { b.classList.toggle('on', +b.dataset.warp === warp); }); }

    /* ---------------- A day from start to end ---------------- */
    function fresh() { people = {}; track = []; meet = null; etas = {}; way = null; follow = true; Object.keys(rows).forEach(function (id) { rows[id].remove(); }); rows = {}; $('livePick').hidden = true; if (liveMap) { liveMap.free(); liveMap.set({ pick: null, way: null, meet: null }); } }
    async function start() {
        if (isLive() || !R) return; lobbyClose(true); fresh(); running = true; if (myFix && Date.now() - (myFix.timestamp || 0) < 15000) onFix(myFix);
        go('live'); pane('hill'); Sensors.keepAwake(true); Native.ready(); if (!Sensors.startGps(onFix, onGpsError)) UI.net('err', T('Kein GPS verfügbar')); startNet();
    }
    function stop() {
        var demoRun = !!sim, t = now(), mine = people[me.id], others = Object.keys(people).filter(function (id) { return id !== me.id; }).map(function (id) { var p = people[id]; return { name: p.name, drop: Math.round(p.count.drop), km: Math.round(p.count.dist / 100) / 10 }; });
        clearInterval(simTimer); simTimer = null; sim = null; running = false; $('simbar').hidden = true; Msg.clear(); Meet.hide(); wake();
        Sensors.stopGps(); Sensors.keepAwake(false); if (!demoRun) stopNet(); $('v-live').classList.remove('up'); document.body.classList.remove('riding');
        var d = null; if (mine && track.length > 20) { d = Days.make({ resort: R.key, pts: track, c: mine.count, others: others }); if (!demoRun) { if (Days.save(d)) Days.dropDraft(); else alert(T('Speicher voll. Lösche alte Skitage.')); } }
        go(demoRun ? 'resort' : 'home'); if (d) openDay(d, demoRun);
    }
    function recover() { var d = Days.takeDraft(); if (!d || !Resorts.has(d.resort) || d.pts.length < 40) return; Days.save(Days.make({ resort: d.resort, pts: d.pts, c: Days.analyse(Resorts.get(d.resort), d.pts), others: [] })); }

    var cur = null;
    function openDay(d, isDemo) {
        var res = Resorts.get(d.resort); if (!res) return; var pts = Days.points(d), c = Days.analyse(res, pts); cur = { d: d, c: c, R: res, demo: isDemo, pts: pts };
        $('sum').hidden = false; $('sum').scrollTop = 0; drawDay(); hist('page'); chrome();
    }
    function drawDay() {
        var q = cur; $('sumBody').innerHTML = Summary.html(q.d, q.c, q.R, q.demo); q.map = Summary.mount(q.d, q.c, q.R, q.pts); $('sumMsg').textContent = '';
        $('sumActs').innerHTML = '<button class="btn go" data-act="share"><span>' + T('Teilen') + '</span>' + UI.icon('arrow') + '</button>' + (q.demo ? '<button class="btn line" data-act="again">' + T('Demo nochmal ansehen') + '</button>' : '<div class="rows"><button class="row del" data-act="del"><span>' + T('Löschen') + '</span></button></div>');
    }
    function closeDay() { $('sum').hidden = true; cur = null; $('sumBody').innerHTML = ''; chrome(); }

    /* ---------------- Lobby ---------------- */
    var lob = {}, lobTimer = null, lobbyNote = '';
    function lobbyOpen() { lob = {}; lobbyNote = ''; $('lobbyRes').textContent = R.name; try { $('btnQr').innerHTML = QR.svg(link()); } catch (e) {} startNet(); if (!Sensors.startGps(onFix, onGpsError)) lobbyNote = T('Kein GPS verfügbar'); clearInterval(lobTimer); lobTimer = setInterval(function () { hello(); lobbyDraw(); }, 4000); hello(); lobbyDraw(); }
    function lobbyClose(keep) { if (!lobTimer) return; clearInterval(lobTimer); lobTimer = null; if (keep) return; publish({ i: me.id, p: 0, t: Date.now() }).then(function () { setTimeout(function () { if (!running && !lobTimer) { stopNet(); Sensors.stopGps(); } }, 400); }); }
    function hello() { var m = { i: me.id, n: me.name, p: 1, t: Date.now() }; if (myFix) { m.pa = +myFix.coords.latitude.toFixed(5); m.po = +myFix.coords.longitude.toFixed(5); } publish(m); }
    function lobbyGet(m) { if (!lobTimer) return; if (m.p === 0) delete lob[m.i]; else { var riding = typeof m.la === 'number', isNew = !lob[m.i]; lob[m.i] = { name: typeof m.n === 'string' && m.n ? m.n.slice(0, 14) : T('Gast'), lat: riding ? m.la : m.pa, lon: riding ? m.lo : m.po, riding: riding, seen: Date.now() }; if (isNew) hello(); } lobbyDraw(); }
    function lobbyDraw() {
        if (!lobTimer) return; var t = Date.now(), n = 1, ds = [], mine = myFix && myFix.coords, first = null;
        Object.keys(lob).forEach(function (id) { if (t - lob[id].seen > 60000) delete lob[id]; });
        var h = '<div class="lrow me"><i></i><span>' + T('Du') + '</span><b>' + (mine ? T('bereit') : lobbyNote ? T('ohne Standort') : T('suche Standort')) + '</b></div>';
        Object.keys(lob).forEach(function (id) { var p = lob[id], d = mine && typeof p.lat === 'number' ? Geo.distance(mine.latitude, mine.longitude, p.lat, p.lon) : null; n++; if (p.riding) first = p.name; h += '<div class="lrow' + (p.riding || d === null || d < 150 ? ' here' : '') + '"><i></i><span>' + esc(p.name) + '</span><b>' + (p.riding ? T('ist schon unterwegs') : d === null ? T('dabei') : d < 150 ? T('bereit') : T('{d} entfernt', { d: UI.dist(d) })) + '</b></div>'; if (typeof p.lat === 'number') ds.push({ lat: p.lat, lon: p.lon, name: p.name }); });
        if (mine) ds.push({ lat: mine.latitude, lon: mine.longitude, me: true });
        $('lobbyTitle').textContent = first ? T('{n} ist losgefahren', { n: first }) : n === 1 ? T('Wer ist da?') : T('Ihr seid {n}', { n: UI.together(n) }); html('lobbyList', h);
        if (!lobbyMap) lobbyMap = SkiMap.mount($('lobbyMap'), { still: true }); var v = R.view, inside = ds.filter(function (d) { return d.lat > v[0] && d.lat < v[2] && d.lon > v[1] && d.lon < v[3]; });
        lobbyMap.set({ resort: R, people: inside }); if (inside.length) lobbyMap.show(inside, [50, 60, 30], 1800); else lobbyMap.fit(R.box(R.areas[0][1]), [20, 20, 20]);
    }

    /* ---------------- Resort ---------------- */
    function setResort(k) { if (R && R.key === k) return; R = Resorts.get(k); store('ski:resort', k); area = null; }
    function resort() {
        if (!resortMap) resortMap = SkiMap.mount($('resortMap'), { tilt: true, reserve: [[0, 0, 250, 122], [-90, 0, 90, 96]], onPick: function (q) { card($('resPick'), q, resortMap); syncRes(); } });
        $('resName').textContent = R.name; $('resSub').textContent = R.sub; $('resPick').hidden = true;
        $('resCount').textContent = T('{a} Lifte, {b} km', { a: R.lifts.filter(function (l) { return l.kind !== 'carpet'; }).length, b: Math.round(R.km) });
        $('areaChips').innerHTML = '<button data-ar="">' + T('Alles') + '</button>' + R.areas.map(function (a) { return '<button data-ar="' + a[1] + '">' + esc(a[0]) + '</button>'; }).join('');
        resortMap.set({ resort: R, pick: null }); syncRes(); showArea();
    }
    function showArea() { document.querySelectorAll('[data-ar]').forEach(function (b) { b.classList.toggle('on', b.dataset.ar === (area || '')); }); requestAnimationFrame(function () { resortMap.fit(R.box(area), [120, 30, document.querySelector('.resfoot').offsetHeight + 14]); }); }
    function syncRes() { var p = !$('resPick').hidden; $('resActs').hidden = p; $('areaChips').hidden = p; }
    function lists() {
        document.querySelectorAll('[data-lt]').forEach(function (b) { b.classList.toggle('on', b.dataset.lt === listTab); }); var h = '';
        if (listTab === 'huts') h = R.huts.map(function (x) { return '<button class="lrun" data-hut="' + x.id + '"><span class="badge lift">' + UI.icon(x.bar ? 'drink' : 'hut') + '</span><span><b>' + esc(x.name) + '</b><small>' + (x.bar ? T('Bar') : T('Hütte')) + '</small></span><span class="lv num">' + UI.thou(x.h) + ' m</span></button>'; }).join('');
        else R.areas.forEach(function (a) {
            var r = listTab === 'lifts' ? R.lifts.filter(function (l) { return a[1].indexOf(l.area) >= 0 && l.kind !== 'carpet'; }).map(function (l) { return '<button class="lrun" data-lift="' + l.id + '"><span class="badge lift">' + (l.ref ? esc(l.ref) : UI.icon('lift')) + '</span><span><b>' + esc(l.name) + '</b><small>' + UI.kind(l) + ', ' + T('{n} m hoch', { n: UI.thou(l.h1 - l.h0) }) + '</small></span><span class="lv num">' + T('{n} Min.', { n: Math.max(1, Math.round(l.min)) }) + '</span></button>'; })
                : R.groups.filter(function (g) { return a[1].indexOf(g.area) >= 0 && (g.ref || g.name) && g.d !== 'c' && g.len > 200; }).sort(function (x, y) { return (parseInt(x.ref, 10) || 999) - (parseInt(y.ref, 10) || 999) || x.ref.localeCompare(y.ref) || x.name.localeCompare(y.name); }).map(function (g) { return '<button class="lrun" data-grp="' + g.id + '">' + UI.badge(g) + '<span><b>' + esc(UI.label(g)) + '</b><small>' + UI.color(g.d) + ', ' + T('{n} Höhenmeter', { n: UI.thou(g.top - g.low) }) + '</small></span><span class="lv num">' + UI.dist(g.len) + '</span></button>'; });
            if (r.length) h += '<div class="lgrp">' + esc(a[0]) + '</div>' + r.join('');
        });
        $('listBox').innerHTML = h; $('listNote').innerHTML = T('Die Karte sagt nicht, was heute offen ist. Aktueller Stand:') + ' <a href="' + R.web + '" target="_blank" rel="noopener">' + esc(R.web.replace(/^https?:\/\/(www\.)?/, '')) + '</a>';
    }

    /* ---------------- Home, days ---------------- */
    function home() {
        var l = Resorts.list();
        if (!tileMaps.length) {
            $('tiles').innerHTML = l.map(function (r) { return '<button class="tile" data-res="' + r.key + '"><span><b>' + esc(r.name) + '</b><small></small></span></button>'; }).join('');
            document.querySelectorAll('.tile').forEach(function (el) { var res = Resorts.get(el.dataset.res), m = SkiMap.mount(el, { still: true, bare: true }); m.set({ resort: res }); tileMaps.push({ m: m, el: el, r: res }); });
        }
        tileMaps.forEach(function (t) { t.el.querySelector('small').innerHTML = T('{n} Lifte', { n: t.r.lifts.filter(function (q) { return q.kind !== 'carpet'; }).length }) + '<br>' + T('{n} km Pisten', { n: Math.round(t.r.km) }); t.m.fit(t.r.key === 'kitzbuehel' ? t.r.box('ABCD') : t.r.box(), [16, 16, 58]); });
        var d = Days.list(), sum = d.reduce(function (a, x) { return a + x.drop; }, 0); $('homeDay').textContent = d.length ? T('Letzter Skitag: {d}', { d: UI.day(d[0].start) }) : T('Deine Skitage'); $('homeDayV').textContent = d.length ? UI.thou(d[0].drop) + ' m' : T('noch keine'); $('homeDay').parentNode.classList.toggle('empty2', !sum);
    }
    function days() {
        var d = Days.list(), sum = d.reduce(function (a, x) { return a + x.drop; }, 0); $('daysTitle').textContent = d.length === 1 ? T('1 Skitag') : T('{n} Skitage', { n: d.length }); $('daysSub').textContent = d.length ? T('{n} Höhenmeter bergab', { n: UI.thou(sum) }) : '';
        $('dayList').innerHTML = d.map(function (x) { var r = Resorts.list().filter(function (q) { return q.key === x.resort; })[0]; return '<button class="dayrow" data-day="' + x.id + '"><span><b>' + esc(r ? r.name : x.resort) + '</b><small>' + UI.day(x.start) + ' ' + UI.together(x.who) + ', ' + (x.runs === 1 ? T('1 Abfahrt') : T('{n} Abfahrten', { n: x.runs })) + '</small></span><strong class="num">' + UI.thou(x.drop) + '<small> m</small></strong></button>'; }).join('') || '<div class="empty">' + T('Noch kein Skitag. Jeder beendete Tag landet hier.') + '</div>';
    }

    /* ---------------- Pages ---------------- */
    var VIEWS = ['home', 'resort', 'list', 'lobby', 'live', 'days', 'more'];
    function isView(v) { return $('v-' + v).classList.contains('active'); }
    function go(v, back) {
        VIEWS.forEach(function (x) { $('v-' + x).classList.toggle('active', x === v); }); $('v-' + v).scrollTop = 0; document.body.dataset.view = v; document.body.classList.toggle('riding', v === 'live'); if (v !== 'lobby') lobbyClose(isLive()); chrome();
        if (v === 'home') home(); if (v === 'resort') resort(); if (v === 'list') lists(); if (v === 'lobby') lobbyOpen(); if (v === 'days') days(); if (v === 'live') render();
        if (!back) hist(v === 'home' ? 'home' : 'page');
    }
    function hist(w) { if (w === 'page' && !(history.state && history.state.gr)) history.pushState({ gr: 1 }, ''); }
    Native.init({ invited: invited, back: function () { if (!$('endOverlay').hidden || !$('qrOverlay').hidden) { $('endOverlay').hidden = $('qrOverlay').hidden = true; return true; } if (!(history.state && history.state.gr)) return false; history.back(); return true; }, awake: function () { if (running) { Net.poke(); render(); } } });
    window.addEventListener('popstate', function () {
        if (history.state && history.state.gr) return; var stay = true;
        if (!$('pocket').hidden) { /* asleep */ } else if (!$('msgPanel').hidden) $('msgPanel').hidden = true; else if (!$('meetPage').hidden) Meet.hide(); else if (!$('sum').hidden) { closeDay(); stay = !isView('home'); }
        else if (isView('live')) { if (sim) stop(); else $('endOverlay').hidden = false; } else if (isView('list') || isView('lobby')) go('resort', true); else { go('home', true); stay = false; }
        if (stay) hist('page');
    });
    function pane(n) { ['hill', 'map'].forEach(function (x) { $('lv-' + x).classList.toggle('active', x === n); }); document.querySelectorAll('[data-lv]').forEach(function (b) { var on = b.dataset.lv === n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); if (n === 'map' && !liveMap) liveMap = SkiMap.mount($('liveMap'), { tilt: true, reserve: [[0, 0, 0, 132]], onPick: function (q) { card($('livePick'), q, liveMap, true); if (picking) { picking = false; } }, onMove: function () { $('btnAll').textContent = T('Zur Gruppe'); } }); render(); }
    function chrome() { Theme.chrome($('sum').hidden && isView('live') && $('v-live').classList.contains('up') && $('lv-hill').classList.contains('active') ? '#c9f21d' : null); }

    /* Pocket: black and deaf, but the phone stays awake and keeps its GPS */
    var pkT = null, held = null;
    function pocket() { $('pocket').hidden = false; $('pocketTxt').textContent = ''; Theme.chrome('#000000'); pkT = setInterval(pocketLine, 1000); pocketLine(); }
    function pocketLine() { var on = meet && !meet.off; $('pocketTxt').textContent = on ? meet.name + ', ' + eta(me.id) : T('Dein Standort läuft weiter.'); }
    function wake() { clearInterval(pkT); $('pocket').hidden = true; $('pocketOff').classList.remove('held'); chrome(); }

    function redraw() { if (isView('home')) home(); if (isView('list')) lists(); if (isView('days')) days(); tileMaps.forEach(function (t) { t.m.draw(); }); [resortMap, liveMap, lobbyMap].forEach(function (m) { if (m) { m.relabel(); m.draw(); } }); }
    function relang() { syncMe(); redraw(); Msg.render(); if (isView('resort')) resort(); if (cur) drawDay(); render(); }

    function wire() {
        document.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-go],[data-res],[data-lv],[data-ar],[data-lt],[data-lift],[data-grp],[data-hut],[data-day],[data-warp]'); if (!b) return; var d = b.dataset;
            if (d.go) go(d.go); else if (d.res) { setResort(d.res); go('resort'); } else if (d.lv) pane(d.lv); else if (d.ar !== undefined) { area = d.ar || null; showArea(); } else if (d.lt) { listTab = d.lt; lists(); } else if (d.warp) { warp = +d.warp; syncWarp(); } else if (d.day) { var x = Days.get(d.day); if (x) openDay(x); }
            else { go('resort'); var q = d.lift ? { lift: R.lifts.filter(function (l) { return l.id === d.lift; })[0] } : d.grp ? { group: R.groups.filter(function (g) { return g.id === d.grp; })[0] } : { hut: R.huts.filter(function (h) { return h.id === d.hut; })[0] }; card($('resPick'), q, resortMap); syncRes(); requestAnimationFrame(function () { requestAnimationFrame(function () { resortMap.show(q.lift ? q.lift.pts : q.group ? [].concat.apply([], q.group.runs.map(function (r) { return r.pts; })) : [q.hut], [130, 50, document.querySelector('.resfoot').offsetHeight + 30], 1100); }); }); }
        });
        $('btnPaste').onclick = pasteLink; $('btnDay').onclick = function () { go('lobby'); }; $('btnDemo').onclick = demo; $('btnStart').onclick = start; $('btnShare').onclick = function () { share(this); }; $('hill').addEventListener('click', function (e) { if (e.target.closest('.hinvite')) share(e.target); });
        $('btnQr').onclick = function () { $('qrBox').innerHTML = QR.svg(link()); $('qrOverlay').hidden = false; }; $('btnQrClose').onclick = function () { $('qrOverlay').hidden = true; };
        $('btnStop').onclick = function () { if (sim) stop(); else $('endOverlay').hidden = false; }; $('endYes').onclick = function () { $('endOverlay').hidden = true; stop(); }; $('endNo').onclick = function () { $('endOverlay').hidden = true; };
        ['endOverlay', 'qrOverlay'].forEach(function (id) { $(id).addEventListener('click', function (e) { if (e.target === this) this.hidden = true; }); });
        $('btnMeet').onclick = function () { Meet.show(); hist('page'); }; $('meetBar').onclick = function () { pane('map'); };
        $('btnAll').onclick = function () { if (follow && Date.now() - liveMap.moved() > 15000) { follow = false; liveMap.fit(R.box(), [150, 20, 40]); $('btnAll').textContent = T('Zur Gruppe'); } else { follow = true; liveMap.free(); drawLive(); } };
        $('btnPocket').onclick = pocket; var po = $('pocketOff'); po.addEventListener('pointerdown', function (e) { e.preventDefault(); po.classList.add('held'); held = setTimeout(wake, 900); }); ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { po.addEventListener(n, function () { clearTimeout(held); po.classList.remove('held'); }); });
        $('sumClose').onclick = function () { closeDay(); redraw(); };
        $('sumActs').addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (!b) return; if (b.dataset.act === 'share') Summary.share(cur.d, cur.c, cur.R).catch(function () { $('sumMsg').textContent = T('Teilen nicht möglich.'); }); else if (b.dataset.act === 'again') { closeDay(); demo(); } else if (confirm(T('Diesen Skitag löschen?'))) { Days.remove(cur.d.id); closeDay(); go(isView('days') ? 'days' : 'home'); } });
        $('btnJoin').onclick = function () { var n = $('joinName').value.trim().slice(0, 14); if (n) setName(n); $('joinView').hidden = true; if (!R) go('home'); else go('lobby'); }; $('joinName').addEventListener('input', drawJoin);
        $('inName').addEventListener('change', function () { setName(this.value.trim().slice(0, 14)); });
        $('btnNewRoom').onclick = async function () { if (!confirm(T('Neue Gruppe? Der bisherige Link verbindet dich dann nicht mehr mit den anderen.'))) return; secret = Crypt.newSecret(); store('ski:room', secret); topic = 'slopeday/v1/' + await Crypt.roomId(secret); key = await Crypt.aesKey(secret); Msg.note(T('Neue Gruppe'), T('Schick allen den neuen Link'), 'ok'); };
        function sync() { document.querySelectorAll('[data-th]').forEach(function (b) { b.classList.toggle('on', b.dataset.th === Theme.choice()); }); document.querySelectorAll('[data-lang]').forEach(function (b) { b.classList.toggle('on', b.dataset.lang === I18n.lang()); }); }
        $('btnTheme').addEventListener('click', function (e) { var b = e.target.closest('[data-th]'); if (b) { Theme.set(b.dataset.th); sync(); redraw(); } }); $('btnLang').addEventListener('click', function (e) { var b = e.target.closest('[data-lang]'); if (b) I18n.set(b.dataset.lang); }); I18n.onChange(function () { sync(); relang(); }); sync();
        Msg.init({ send: sendMsg, meId: function () { return me.id; }, meName: function () { return me.name; }, place: function (id) { return people[id] ? place(people[id]).txt : ''; }, showMap: function () { if (isLive()) pane('map'); },
            mine: function () { var p = people[me.id]; if (!p) return ''; var w = place(p); return T('Du bist hier: {w}, {h} m, {a} N {b} O', { w: w.txt, h: p.st.h === null ? '?' : UI.thou(p.st.h), a: p.lat.toFixed(5), b: p.lon.toFixed(5) }); } });
        Meet.init({ resort: function () { return R; }, current: function () { return meet && !meet.off; }, choose: chosen, onMap: function () { picking = true; pane('map'); Msg.note(T('Treffpunkt'), T('Tippe auf Hütte oder Lift'), 'flag'); },
            people: function () { var t = now(); return Object.keys(people).filter(function (id) { return t - people[id].seen < 600000 && people[id].st && people[id].st.x !== null; }).map(function (id) { return { entry: people[id].count.tracker.entry() }; }).filter(function (p) { return p.entry.length; }); },
            here: function () { var p = people[me.id]; if (!p || !p.st || p.st.x === null) return null; var n = R.near(p.st.x, p.st.y, 500)[0]; return n ? { id: 'me', name: T('Bei {n}', { n: me.name }), show: T('Hier bei dir'), kind: 'me', node: n.i, x: p.st.x, y: p.st.y, lat: p.lat, lon: p.lon, h: p.st.h } : null; } });
        window.addEventListener('resize', redraw);
    }

    window.addEventListener('load', async function () {
        if (history.state && history.state.gr) history.replaceState(null, '');
        I18n.scanStatic(); I18n.applyStatic(); initMe(); wire(); syncMe(); recover(); var k = store('ski:resort'); if (Resorts.has(k)) setResort(k); go('home', true);
        try { await initRoom(); } catch (e) { UI.net('err', T('Verschlüsselung nicht verfügbar. Ist die Seite über https:// geladen?')); }
        setInterval(function () { if (running) render(); }, 1000); setInterval(function () { if (running) Days.draft(R.key, track); }, 60000); window.addEventListener('pagehide', function () { if (running) Days.draft(R.key, track); });
        var q = new URLSearchParams(location.search).get('demo'); if (q && Resorts.has(q)) { setResort(q); go('resort'); demo(); }
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
    });
    window.wireIn = function (m) { receive(m); };                      // test/check.py plays the other phones
})();
