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

    var GONE_MS = 1800000, LEAD = 900;
    var me = { id: null, name: null }, secret = null, key = null, roomId = null;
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
        var fr = new URLSearchParams(from || location.hash.replace(/^#/, '')), who = UI.nick(fr.get('n')), res = fr.get('r');
        secret = fr.get('k'); var invited = !!secret && secret.length >= 20;
        if (!invited) secret = store('ski:room') || Crypt.newSecret();
        store('ski:room', secret); if (Resorts.has(res)) setResort(res);
        history.replaceState(null, '', location.pathname + location.search);
        await useSecret();
        if (invited && who !== store('rname')) showJoin(who);
    }
    async function useSecret() { roomId = await Crypt.roomId(secret); key = await Crypt.aesKey(secret); }
    /* To another of your groups, or with k null to a new one */
    async function toRoom(k) { if (isLive()) return; var lobby = isView('lobby'); lobbyClose(true); stopNet(); secret = k || Crypt.newSecret(); store('ski:room', secret); await useSecret(); if (lobby) lobbyOpen(); if (isView('home')) home(); }
    function crewList() {
        var l = Crew.list(); $('crewBox').innerHTML = l.map(function (c) { return '<div class="crew' + (c.id === roomId ? ' on' : '') + '"><button data-crew="' + esc(c.k) + '"><i></i><span><b>' + esc(Crew.label(c)) + '</b><small>' + (c.name ? esc(Crew.names(c)) + ', ' : '') + UI.day(c.last) + '</small></span></button><button class="x" data-crewname="' + esc(c.id) + '" aria-label="' + esc(T('Umbenennen')) + '">' + UI.icon('pen') + '</button></div>'; }).join('') || '<p class="note">' + T('Nach dem ersten gemeinsamen Skitag steht eure Gruppe hier. Dann braucht ihr keinen neuen Link mehr.') + '</p>';
        $('crewOverlay').hidden = false;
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
        var n = $('joinName').value.trim() || T('Du'), H = Math.max(150, $('joinArt').clientHeight), W = $('joinArt').clientWidth - 90; function fit(s, px) { var w = s.length * px * .58; return w > W ? ' style="font-size:' + Math.floor(px * W / w) + 'px"' : ''; }
        $('joinArt').innerHTML = '<svg aria-hidden="true"><path class="hline" d="M46 0V' + H + '"/>' + (joinFrom ? '<circle class="hdot" cx="46" cy="' + (H - 170) + '" r="10"/><text x="84" y="' + (H - 162) + '"' + fit(joinFrom, 25) + '>' + esc(joinFrom) + '</text>' : '') + '<circle class="hdot me" cx="46" cy="' + (H - 80) + '" r="16"/><text class="me" x="84" y="' + (H - 70) + '"' + fit(n, 30) + '>' + esc(n) + '</text></svg>';
    }
    async function share(btn) {
        var u = link(); if (Native.on) { try { await Native.shareLink(u); } catch (e) { prompt(T('Diesen Link weitergeben:'), u); } return; } try { if (navigator.share) { await navigator.share({ title: 'Slopeday', url: u }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
        try { await navigator.clipboard.writeText(u); btn.textContent = T('Link kopiert'); setTimeout(function () { btn.textContent = T('Link senden'); }, 1800); } catch (e) { prompt(T('Diesen Link weitergeben:'), u); }
    }

    /* ---------------- Network ---------------- */
    var netOn = false;
    function startNet() { if (netOn || !key) return; netOn = true; Net.start({ group: roomId, server: Native.on ? Native.base() : location.origin, onMessage: onWire, onState: function (s) { UI.net(s === 'online' ? 'online' : 'wait', s === 'online' ? '' : T('verbinde …')); } }); }
    function stopNet() { netOn = false; Net.stop(); UI.net('off', ''); }
    function publish(m) { return key ? Crypt.seal(key, m).then(Net.publish) : Promise.resolve(); }
    async function onWire(str) { var m = await Crypt.open(key, str); if (m && m.i && m.i !== me.id) receive(m); }
    function receive(m) {
        if (m.sh) { shutHeard(m); return; } if (m.co) { if (R) Crew.heard(roomId, secret, String(m.i), UI.nick(typeof m.n === 'string' ? m.n : '') || T('Gast'), m.co); return; }
        if (m.q) { Msg.receive(m); return; }
        if (m.rt) { if (running) offered(m); return; }
        if (m.hk !== undefined || m.ask) { if (running) pieces(m); return; }
        if (!isLive()) { lobbyGet(m); return; }
        if (m.p === 1 || m.p !== 0 && !people[m.i]) { answer(); tellSoon(); }
        if (typeof m.la !== 'number' || typeof m.lo !== 'number') return;
        heard(m.i, UI.nick(typeof m.n === 'string' ? m.n : '') || T('Gast'), { lat: m.la, lon: m.lo, speed: typeof m.v === 'number' ? m.v : null, ele: typeof m.e === 'number' ? m.e : null, t: typeof m.t === 'number' ? m.t : Date.now() });
        people[m.i].wait = Pace.lost(m.w);
        if (Array.isArray(m.hc) && m.hc.length === 2 && m.hc.every(function (v) { return Number.isInteger(v) && v > 0; }) && m.hc[1] - m.hc[0] < 200) people[m.i].hc = m.hc;
        if (Array.isArray(m.s) && m.s.length === 4 && m.s.every(function (v) { return typeof v === 'number' && v >= 0 && v < 1e6; })) people[m.i].sum = m.s;
        if (m.m && typeof m.m.t === 'number' && (!meet || m.m.t > meet.t)) { setMeet(m.m.n ? { lat: m.m.la, lon: m.m.lo, name: String(m.m.n).slice(0, 34), t: m.m.t } : { off: true, t: m.m.t }, m.n); }
    }
    function sendMine() { if (!running || !myFix) return; var c = myFix.coords, o = { i: me.id, n: me.name, la: +c.latitude.toFixed(5), lo: +c.longitude.toFixed(5), v: Math.round((c.speed || 0) * 10) / 10, e: c.altitude !== null && !isNaN(c.altitude) ? Math.round(c.altitude) : null, t: idle ? Date.now() : myFix.timestamp || Date.now(), w: Math.round(pace.send / 1000) }; lastSend = Date.now(); var c0 = people[me.id] && people[me.id].count; if (c0 && track.length) o.hc = [slotOf(track[0].t), slotOf(Date.now()) - 1]; if (c0) o.s = [Math.round(c0.drop), Math.round(c0.dist), c0.count(), Math.round(c0.top * 10)]; if (meet) o.m = meet.off ? { la: 0, lo: 0, n: '', t: meet.t } : { la: +meet.lat.toFixed(5), lo: +meet.lon.toFixed(5), n: meet.name, t: meet.t }; publish(o); slots(); }

    /* ---------------- Closing the gaps (js/day.js, piece): everybody sends each finished piece of five minutes once;
       every report says from when to when he has pieces (hc), and who misses one asks for it ---------------- */
    var sentTo = 0, gave = {}, askAt = 0, tries = {};
    function slotOf(t) { return Math.floor(t / Days.SLOT); }
    function give(k) { if (Date.now() - (gave[k] || 0) < 15000) return; gave[k] = Date.now(); publish({ i: me.id, n: me.name, t: Date.now(), hk: k, h: Days.piece(track, k) }); }
    function slots() {
        if (sim || !running || !track.length || !Net.online()) return; var t = Date.now(), last = slotOf(t - 4000) - 1;
        if (!sentTo) sentTo = slotOf(track[0].t) - 1; if (sentTo < last) { if (last - sentTo > 1) sentTo = last - 1; give(++sentTo); }      // after a long dead spot only the latest: the others ask for the rest
        if (t - askAt < 25000) return; askAt = t; var ask = [], from = slotOf(track[0].t);
        Object.keys(people).forEach(function (id) {
            var p = people[id]; if (id === me.id || !p.hc || ask.length > 3) return; var l = []; for (var k = Math.max(from, p.hc[0]); k <= p.hc[1] && l.length < 6; k++) { var q = id + '|' + k; if ((p.slots && p.slots[k]) || t < (k + 1) * Days.SLOT + 25000 || (tries[q] || 0) > 5) continue; tries[q] = (tries[q] || 0) + 1; l.push(k); }
            if (l.length) ask.push([id, l]);
        });
        if (ask.length) publish({ i: me.id, n: me.name, t: t, ask: ask });
    }
    function pieces(m) {
        if (Array.isArray(m.ask)) { var n = 0; m.ask.slice(0, 8).forEach(function (a) { if (!Array.isArray(a) || a[0] !== me.id || !Array.isArray(a[1]) || !track.length) return; a[1].slice(0, 6).forEach(function (k) { if (Number.isInteger(k) && k >= slotOf(track[0].t) && k < slotOf(Date.now())) setTimeout(function () { if (running) give(k); }, 200 + 350 * n++); }); }); return; }
        var p = people[m.i]; if (!p || !Number.isInteger(m.hk) || Math.abs(m.hk - slotOf(Date.now())) > 200) return; var l = Days.unpiece(m.h, m.hk); if (l) (p.slots || (p.slots = {}))[m.hk] = l;
    }
    /* Somebody's whole way today, and counted from it */
    function wayOf(p) { return Days.whole(p.trk || [], p.slots || {}); }
    function counted(p) { if (sim || !p.trk) return p.count; var l = wayOf(p); return l.length > 5 ? Days.settle(Days.analyse(R, l), p.sum) : Days.settle(p.count, p.sum); }
    function sendMsg(code, mid, auto, own) { if (sim) return 'sim'; if (!running || !Net.online()) return 'offline'; var p = { i: me.id, n: me.name, t: Date.now(), q: code, mid: mid }; if (auto) p.a = 1; if (own) p.x = own; publish(p); setTimeout(function () { publish(p); }, 1500); if (auto) [8000, 25000].forEach(function (d) { setTimeout(function () { publish(p); }, d); }); return 'sent'; }

    /* ---------------- Marked as closed: by you or somebody of your group, until midnight ---------------- */
    function shutKey(w) { return w.lift ? 'l:' + w.name : 'g:' + w.key; }
    function shutRead(k) { var o = null; try { o = JSON.parse(store('ski:shut:' + k)); } catch (e) {} var d = new Date().toDateString(), r = {}; Object.keys(o || {}).forEach(function (x) { if (new Date(o[x].t).toDateString() === d) r[x] = o[x]; }); return r; }
    function shutApply(q) { var o = shutRead(q.key), s = {}, n = 0; q.lifts.concat(q.groups).forEach(function (w) { var x = o[shutKey(w)]; if (x && x.v) { s[w.id] = 1; n++; } }); q.shut = n ? s : null; [resortMap, liveMap].forEach(function (m) { if (m) m.draw(); }); }
    function shutSet(q, l, by) { var o = shutRead(q.key), ch = 0; l.forEach(function (x) { var old = o[x[0]]; if (old && old.t >= x[2]) return; o[x[0]] = { v: x[1] ? 1 : 0, t: x[2], by: by }; ch++; }); if (ch) { store('ski:shut:' + q.key, JSON.stringify(o)); shutApply(q); lastCalc = lastNav = lastChase = 0; Weather.redraw(); } return ch; }
    function shutList(q) { var o = shutRead(q.key); return q.lifts.concat(q.groups).filter(function (w) { var x = o[shutKey(w)]; return x && x.v; }).map(function (w) { var x = o[shutKey(w)]; return { key: shutKey(w), what: w, name: w.lift ? w.name : UI.label(w), by: x.by === me.name ? T('du') : x.by, t: x.t }; }); }
    function shutMark(q, w, v) { var x = [shutKey(w), v ? 1 : 0, Date.now()]; shutSet(q, [x], me.name); if (sim) return; var m = { i: me.id, n: me.name, t: Date.now(), sh: { r: q.key, l: [x] } }; publish(m); setTimeout(function () { publish(m); }, 1500); }
    function shutHeard(m) {
        if (!m.sh || !Resorts.has(m.sh.r) || !Array.isArray(m.sh.l) || m.sh.l.length > 60) return; var q = Resorts.get(m.sh.r), n = UI.nick(typeof m.n === 'string' ? m.n : '') || T('Gast'), t = Date.now(), by = {};
        q.lifts.concat(q.groups).forEach(function (w) { by[shutKey(w)] = w; }); var l = m.sh.l.filter(function (x) { return Array.isArray(x) && by[x[0]] && typeof x[2] === 'number' && x[2] < t + 60000 && x[2] > t - 86400000; });
        if (shutSet(q, l, n) && running && l.length === 1) { var w = by[l[0][0]]; Msg.note(n, l[0][1] ? T('{n} ist zu', { n: w.lift ? w.name : UI.label(w) }) : T('{n} ist wieder offen', { n: w.lift ? w.name : UI.label(w) }), 'danger'); }
    }
    /* Somebody new is there: tell him what is closed and which slopes you have collected */
    var tell = null;
    function tellSoon() { if (tell || sim) return; tell = setTimeout(function () { tell = null; if (!netOn || !R || sim) return; publish({ i: me.id, n: me.name, t: Date.now(), co: Crew.mine(R) }); var o = shutRead(R.key), l = Object.keys(o).map(function (k) { return [k, o[k].v, o[k].t]; }); if (l.length) publish({ i: me.id, n: me.name, t: Date.now(), sh: { r: R.key, l: l.slice(0, 60) } }); }, 1500 + Math.random() * 3500); }

    /* ---------------- Positions ---------------- */
    function heard(id, name, f) {
        var p = people[id]; if (!p) p = people[id] = { id: id, count: Days.counter(R) };
        p.name = name; p.seen = f.t; p.st = p.count.feed(f); p.lat = f.lat; p.lon = f.lon;
        if (id !== me.id) { var l = p.trk || (p.trk = []), z = l[l.length - 1]; if (!z || f.t - z.t > (sim ? 12000 : 3000)) l.push({ t: f.t, lat: f.lat, lon: f.lon }); } return p;             // for the replay in the evening
    }
    function lost(p, t) { return t - p.seen > (p.wait || 45000); }
    /* Nobody looks at the screen: draw nothing, only keep what the voice needs */
    function dark() { return Native.away() || !$('pocket').hidden; }
    var lastDraft = 0, pacer = null, pace = { mode: 'ski', send: 5000, gps: 1000 };
    /* A phone that lies still may get no positions at all (iPhone): it still says that it is there, where it came to rest.
       If it was moving when GPS went silent, the old time stays on the report and the others see how old it is. */
    var lastPace = null, idle = false;
    function alive() {
        if (!running || !myFix || !pacer || !lastPace || Date.now() - (myFix.timestamp || 0) < 8000) return;
        idle = !((myFix.coords.speed || 0) > 1) && people[me.id] && people[me.id].st && people[me.id].st.mode !== 'lift'; var old = pace.gps;
        if (idle) { pace = pacer.feed({ x: lastPace.x, y: lastPace.y, t: Date.now(), acc: 0, speed: 0 }, null); if (pace.gps !== old) Sensors.pace(pace.gps); }
        if (Date.now() - lastSend > pace.send - 400) { Net.poke(); sendMine(); }
    }
    /* A browser stops when the phone is locked, the installed app does not. Say so once it is back. */
    function slept() {
        if (Native.on || sim || !running || document.hidden || !track.length) return; var g = Date.now() - track[track.length - 1].t; if (g > 90000) Msg.note(T('Dein Browser hat {n} Min. geschlafen', { n: UI.mins(g / 1000) }), T('Mit „Einstecken“ läuft die App in der Tasche weiter.'), 'wait');
    }
    function answer() { if (running && !sim && Date.now() - lastSend > 4000) { lastSend = Date.now(); setTimeout(sendMine, 300 + Math.random() * 1200); } }      // somebody new: do not let him wait for the next report
    function onFix(pos) {
        myFix = pos; idle = false; UI.net(Net.online() || !isLive() ? 'online' : 'wait', T('kein Netz, nur eigene Daten'));
        if (!running) { lobbyDraw(); return; }
        var c = pos.coords, t = pos.timestamp || Date.now(), f = { lat: c.latitude, lon: c.longitude, speed: c.speed !== null && !isNaN(c.speed) ? c.speed : null, ele: c.altitude, t: t, acc: c.accuracy || 0 };
        if (c.accuracy > 120) return;                                  // in a cabin made of metal GPS sometimes only guesses
        heard(me.id, me.name, f); var l = track[track.length - 1]; if (!l || t - l.t > 3500) track.push({ lat: f.lat, lon: f.lon, t: t });
        if (!pacer) pacer = Pace.create(); var xy = R.frame.toXY(f.lat, f.lon), old = pace.gps; pace = pacer.feed({ x: xy.x, y: xy.y, t: Date.now(), acc: c.accuracy || 0, speed: f.speed }, people[me.id].st);
        if (pace.gps !== old) Sensors.pace(pace.gps); Net.calm(pace.mode === 'rest' && dark());
        Fall.feed({ x: xy.x, y: xy.y, speed: f.speed === null ? people[me.id].st.speed : f.speed }); lastPace = xy; var gap = Date.now() - lastSend; if (gap > pace.send - 400 || pace.changed && gap > 2500) { Net.poke(); sendMine(); }
        if (dark() && pace.mode !== 'rest') { calc(true); navTick(); chaseTick(); var gd = coming(); if (gd) Route.say(gd, people[me.id].st); }
        if (Date.now() - lastOn > 20000) leaving(); if (dark()) homeCheck();
        if ((document.hidden || Native.away()) && Date.now() - lastDraft > 60000) { lastDraft = Date.now(); Days.draft(R.key, track); }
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
        if (s) { chase = null; cs = null; }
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
    function calc(mineOnly) {                                                  // times to the meeting point, every few seconds
        if (!meet || meet.off || meet.spot.node === undefined || Date.now() - lastCalc < 2500) return; lastCalc = Date.now();
        (mineOnly ? [me.id] : Object.keys(people)).forEach(function (id) {
            var p = people[id]; if (!p || !p.st) return; if (there(p)) { etas[id] = 0; if (id === me.id) way = null; return; }
            var res = Resorts.reach(R, p.count.tracker.entry()); etas[id] = res.t[meet.spot.node];
            if (id === me.id) { var n = Resorts.trail(res, meet.spot.node); way = n ? { nodes: n, edges: Route.edges(res, meet.spot.node) } : null; }
        });
    }
    /* Guidance along your route; a meeting point goes first, the route waits */
    var rs = null, lastNav = 0;
    function navTick() {
        var p = people[me.id]; if (!Route.on() || !p || !p.st || Date.now() - lastNav < (sim ? 300 : 1200)) return; lastNav = Date.now(); if (meet && !meet.off) return;
        rs = Route.update(p.st, p.count.tracker.entry()) || rs;
        if (rs && rs.done) { rs = null; Route.end(); if (sim) sim.lead(null); Msg.note(T('Route geschafft'), T('Du bist alles gefahren.'), 'ok'); }
    }
    function coming() { var p = people[me.id], on = meet && !meet.off, ed = chase !== null ? cs && cs.edges : on ? way && way.edges : rs && rs.edges; return p && p.st && ed && ed.length ? Route.guide(R, ed, p.st) : null; }
    function stepHtml(g, st) {
        if (!g) return ''; var a = Math.max(-150, Math.min(150, g.deg)), up = st.mode === 'lift';
        return '<span class="turn">' + (g.last ? UI.icon('flag') : g.lift ? UI.icon('lift') : '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(' + Math.round(up ? 0 : a) + 'deg)"><path d="M12 20V4M5 11l7-7 7 7"/></svg>') + '</span><span class="tstep"><b class="num">' + (up ? T('Oben') : g.m < 25 ? T('Jetzt') : UI.dist(g.m)) + '</b><em>' + (g.last ? T('bis zum Ziel') : (g.lift ? T('zum') : up ? T('weiter auf') : Route.word(g)) + ' ' + UI.badge(g.what, true) + ' ' + esc(g.what.name || (g.what.ref ? '' : UI.label(g.what)))) + '</em></span>';
    }
    function startRoute(stops, easy) {
        if (!isLive()) { Route.end(); pending = { stops: stops, easy: easy }; go('lobby'); return; }
        chase = null; cs = null; Route.go(R, stops, easy); rs = null; lastNav = 0; if (sim) sim.lead(Route.ahead); go('live'); toGroup();
    }
    function endRoute() { Route.end(); rs = null; if (sim) sim.lead(null); go('live'); }
    var pending = null;
    function offered(m) {                                              // somebody sends a route
        var l = m.rt && m.rt.r === R.key ? Route.read(m.rt.s) : []; if (!l.length || seenRt === m.i + m.t) return; seenRt = m.i + m.t; var easy = !!m.rt.e, el = $('livePick'), n = UI.nick(typeof m.n === 'string' ? m.n : '') || T('Gast');
        open = null; el._h = null; el.classList.remove('person'); el.innerHTML = '<div class="pt"><b>' + T('{n} schickt eine Route', { n: esc(n) }) + '</b><button class="x" data-x aria-label="' + esc(T('Schließen')) + '">' + UI.icon('x') + '</button></div><p>' + l.map(function (x) { return esc(x.name); }).join(', ') + '</p><button class="btn me" data-m><span>' + T('Mitfahren') + '</span>' + UI.icon('arrow') + '</button>'; el.hidden = false;
        el.querySelector('[data-x]').onclick = function () { el.hidden = true; }; el.querySelector('[data-m]').onclick = function () { el.hidden = true; Route.adopt(l, easy); startRoute(l, easy); };
        if (Native.on) { Native.buzz(); Native.notify(T('{n} schickt eine Route', { n: n }), l.map(function (x) { return x.name; }).join(', ')); }
    }
    var seenRt = '';
    function eta(id) { var t = etas[id]; return t === undefined ? '' : t === 0 ? T('da') : isFinite(t) ? T('{n} Min.', { n: UI.mins(t) }) : '–'; }

    /* ---------------- Lead me to a friend: his place moves, so the way is worked out anew all the time ---------------- */
    var HOME = '@home', homeAt = null, chase = null, cs = null, lastChase = 0;            // homeAt: { node, name, x, y }, where your day began
    function goal() { return chase === HOME ? homeAt : people[chase]; }
    /* Where he can be met: the top of his lift, the next point of the slope below him */
    function ahead(p) { if (p === homeAt) return p.node; var e = p.count.tracker.entry(); return e.length ? e[0][0] : undefined; }
    function chaseTick() {
        if (chase === null || Date.now() - lastChase < (sim ? 300 : 3000)) return; lastChase = Date.now();
        var p = goal(), m = people[me.id]; if (p && p === homeAt) { if (m && m.st && m.st.x !== null && Math.hypot(p.x - m.st.x, p.y - m.st.y) < 90) { endChase(); Msg.note(T('Du bist unten'), p.name, 'ok'); return; } } else if (!p || !p.st || p.st.x === null) { endChase(); return; } if (!m || !m.st || m.st.x === null) return;
        if (p !== homeAt && Math.hypot(p.st.x - m.st.x, p.st.y - m.st.y) < 70 && (p.st.mode !== 'lift' || m.st.mode === 'lift')) { var n = p.name; endChase(); Msg.note(T('Du bist bei {n}', { n: n }), T('Viel Spaß zusammen'), 'ok'); return; }
        var to = ahead(p), ent = m.count.tracker.entry(), r = to !== undefined && ent.length ? Resorts.reach(R, ent) : null, ed = r && Route.edges(r, to);
        cs = { edges: ed, secs: ed ? r.t[to] : null, all: ed && ed.length ? [ed[0].a].concat(ed.map(function (x) { return x.b; })) : null };
    }
    function startChase(id) { if (Route.on()) Route.end(); rs = null; chase = id; cs = null; lastChase = 0; if (sim) sim.lead(function (node) { var p = goal(), to = p && ahead(p); return to === undefined ? null : Route.edges(Resorts.reach(R, [[node, 0]]), to); }); closePerson(); toGroup(); }
    function endChase() { chase = null; cs = null; if (sim) sim.lead(null); render(); }

    /* ---------------- The last lift home. The map does not know when lifts close: you say it once per resort ---------------- */
    function lastLift() { return R && store('ski:last:' + R.key) || ''; }
    function homeSet() {                                               // the first lift of the day, or where you started: that is where the car or the bus is
        var p = people[me.id], c = p && p.count; if (!p || !p.st || p.st.x === null) return; var l = c.lifts[0] && c.lifts[0].lift; if (homeAt && homeAt.sure) return;
        if (l) homeAt = { node: l.n0, name: l.name, x: l.pts[0].x, y: l.pts[0].y, sure: true, st: null };
        else if (!homeAt) { var n = R.near(p.st.x, p.st.y, 600)[0]; if (n) homeAt = { node: n.i, name: T('deinem Start'), x: R.N[n.i].x, y: R.N[n.i].y, st: null }; }
    }
    /* -> { secs, lift: the last one you need, by: when you have to leave } */
    function homeWay() {
        var p = people[me.id], t = lastLift(); if (!homeAt || !p || !p.st || p.st.x === null) return null; var ent = p.count.tracker.entry(), r = ent.length ? Resorts.reach(R, ent) : null, ed = r && Route.edges(r, homeAt.node); if (!ed) return { secs: null };
        var out = { secs: r.t[homeAt.node], lift: null, by: null }, to = 0, first = ent.filter(function (e) { return ed.length && e[0] === ed[0].a; })[0]; to = first ? first[1] : 0;
        ed.forEach(function (e) { if (e.by && e.by.lift) { out.lift = e.by; out.to = to; } to += e.t; });
        if (out.lift && /^\d\d:\d\d$/.test(t)) { var d = new Date(now()); d.setHours(+t.slice(0, 2), +t.slice(3), 0, 0); out.by = d.getTime() - out.to * 1000 - 300000; }      // five minutes to spare
        return out;
    }
    var homeSaid = 0, homeTick = 0;
    function homeCheck() {
        if (!isLive() || Date.now() - homeTick < 15000) return; homeTick = Date.now(); homeSet(); var w = homeWay(), el = $('btnHome'); el.textContent = w && w.by ? T('Heim {t}', { t: UI.clock(w.by) }) : T('Heimweg'); el.classList.toggle('on', !!(w && w.by && w.by - now() < 1500000));
        if (!w || !w.by || chase === HOME) return; var left = w.by - now(), lv = left < 480000 ? 2 : left < 1500000 ? 1 : 0; if (left < -3600000 || lv <= homeSaid) return; homeSaid = lv;
        var tt = lv === 2 ? T('Jetzt heimfahren') : T('Bald heimfahren'), tx = T('Bis {t} musst du los, sonst ist {n} zu.', { t: UI.clock(w.by), n: w.lift.name }); Msg.note(tt, tx, 'home'); if (Native.on) { Native.buzz(lv === 2); Native.notify(tt, tx, lv === 2); } else if (navigator.vibrate) { try { navigator.vibrate([200, 80, 200]); } catch (e) {} } if (!sim) Route.speak(tt);
    }
    function homeOpen() {
        homeSet(); var w = homeWay(); $('homeTime').value = lastLift() || '16:00'; $('homeText').textContent = !homeAt ? T('Noch kein Standort.') : T('Zurück zu {n}', { n: homeAt.name }) + (w && w.secs ? ', ' + Route.time(w.secs) + (w.lift ? ', ' + T('zuletzt mit {l}', { l: w.lift.name }) : ', ' + T('ohne Lift')) : '') + '.';
        $('homeGo').hidden = !homeAt; $('homeGo').firstChild.textContent = chase === HOME ? T('Führung beenden') : T('Jetzt heimführen'); $('homeOverlay').hidden = false;
    }

    /* ---------------- Fall: call the group ---------------- */
    function fallHelp(self) { var r = sendMsg('help', 'f' + Date.now().toString(36), !self); Msg.mine(r, self); }

    /* ---------------- Forgot to stop? Off the mountain for a while: ask, and after an hour end the day ---------------- */
    var lastOn = 0, asked = 0;
    function leaving() {
        var p = running && people[me.id], s = p && p.st, t = Date.now(); if (!s || s.x === null) return; var b = R.box(), out = s.x < b.x0 - 600 || s.x > b.x1 + 600 || s.y < b.y0 - 600 || s.y > b.y1 + 600;
        if (!out && (s.run || s.lift || R.near(s.x, s.y, 150).length)) { lastOn = t; if (!$('endWhy').hidden) endAsk(false); return; }
        if (!p.count.lifts.length || !lastOn) return; var gone = t - lastOn;
        if (out && gone > 3600000) { endAsk(false); if (Native.on) Native.notify(T('Skitag beendet'), T('Du warst eine Stunde nicht mehr am Berg.')); stop(); return; }
        if ((out ? gone > 240000 : gone > 2400000) && t - asked > 1800000) { asked = t; $('endWhy').textContent = T('Du bist seit {n} Min. nicht mehr auf Pisten und Liften. Der Heimweg zählt nicht mit.', { n: UI.mins(gone / 1000) }); endAsk(true); if (Native.on) { Native.buzz(); Native.notify(T('Fertig für heute?'), T('Tippe, um den Skitag zu beenden.')); } }
    }
    function endAsk(on) { $('endOverlay').hidden = !on; $('endWhy').hidden = !on; }

    /* ---------------- Live screen ---------------- */
    function render() {
        if (!isLive()) return;
        var mine = people[me.id], s = mine && mine.st, o = { big: '--', unit: '', l: T('Suche deinen Standort …'), r: '', part: null }, up = false;
        if (s && s.h !== null) {
            var w = place(mine), badge = w.w ? UI.badge(w.w, true) : '';
            if (s.mode === 'lift') { up = true; var m = Math.ceil(s.left / 60); o.big = s.left < 50 ? '<1' : String(m); o.unit = T('Min.'); o.l = badge + esc(w.txt); var left = { n: UI.thou(Math.abs((s.up ? s.lift.h1 : s.lift.h0) - s.h)) }; o.r = s.up ? T('bis oben, noch {n} m', left) : T('bis unten, noch {n} m', left); o.part = s.part; }
            else if (s.mode === 'stand') { o.big = UI.thou(s.h); o.unit = 'm'; o.l = badge + esc(w.txt); }
            else { o.big = String(Math.round(s.speed * 3.6)); o.unit = 'km/h'; o.l = badge + esc(w.txt); o.r = UI.thou(s.h) + ' m'; }
        }
        $('big').textContent = o.big; $('big').classList.toggle('mid', o.big.length > 3); $('bigUnit').textContent = o.unit;
        html('nowL', o.l); $('nowR').textContent = o.r; $('nowBar').hidden = o.part === null; $('nowFill').style.width = Math.round((o.part || 0) * 100) + '%';
        if ($('v-live').classList.contains('up') !== up) { $('v-live').classList.toggle('up', up); chrome(); }
        calc();
        navTick(); chaseTick(); var on = meet && !meet.off, gd = coming(), nv = !on && Route.on(), ch = chase !== null && goal(); $('meetBar').hidden = !on && !nv && !ch; $('topCard').classList.toggle('guided', !!(on || nv || ch));
        if (ch && ch === homeAt) html('meetBar', stepHtml(gd, s) + '<b class="to">' + T('Heim zu {n}', { n: esc(ch.name) }) + '</b><strong class="num">' + (!cs ? '' : cs.secs === null ? T('kein Weg') : Route.time(cs.secs)) + '</strong>');
        else if (ch) { var pw = place(ch); html('meetBar', stepHtml(gd, s) + '<b class="to">' + T('Zu {n}', { n: esc(ch.name) }) + ', ' + esc(pw.txt) + (pw.dir ? pw.dir === 'up' ? ' ↑' : ' ↓' : '') + '</b><strong class="num">' + (!cs ? '' : cs.secs === null ? T('kein Weg') : Route.time(cs.secs)) + '</strong>'); }
        else if (on) html('meetBar', stepHtml(there(mine || {}) ? null : gd, s) + '<b class="to">' + esc(meet.name) + '</b><strong class="num">' + (there(mine || {}) ? T('Du bist da') : eta(me.id)) + '</strong>');
        else if (nv) html('meetBar', !rs ? '<b class="to">' + T('Suche den Weg …') + '</b><strong></strong>' : (rs.edges ? stepHtml(gd, s) : '') + '<b class="to">' + T('{a} von {b}: {n}', { a: rs.n, b: rs.of, n: esc(rs.stop.name) }) + '</b><strong class="num">' + (rs.edges ? Route.time(rs.secs) : T('kein Weg')) + '</strong>');
        if (gd && s && (!sim || warp === 1)) Route.say(gd, s);
        homeCheck(); whoRow(on); drawLive(); if (open !== null) personCard();
    }
    function html(id, h) { var el = $(id); if (el._h !== h) { el.innerHTML = h; el._h = h; } }

    /* Below the map: who is on which slope or lift right now. A tap jumps there. */
    function whoRow(on) {
        var t = now(), l = [];
        Object.keys(people).forEach(function (id) { if (id === me.id) return; var p = people[id]; if (t - p.seen > GONE_MS) { delete people[id]; return; } if (p.st) l.push(id); });
        l.sort(function (a, b) { return people[a].name < people[b].name ? -1 : 1; });
        var m0 = people[me.id], q0 = m0 && m0.st && sums(m0);
        html('who', (q0 ? '<button data-self><b>' + T('Du') + '</b><small class="num">' + UI.thou(q0.drop) + ' m, ' + (q0.runs === 1 ? T('1 Abfahrt') : T('{n} Abfahrten', { n: q0.runs })) + '</small></button>' : '') + l.map(function (id) {
            var p = people[id], w = place(p), gone = lost(p, t);
            return '<button data-who="' + esc(id) + '"' + (gone ? ' class="gone"' : '') + '><b>' + esc(p.name) + '</b><small>' + (gone ? T('vor {n} Min.', { n: UI.mins((t - p.seen) / 1000) }) : (w.w ? UI.badge(w.w, true) + (w.dir ? '<em class="ln">' + esc(w.txt) + '</em>' : '') : '<em class="ln">' + esc(w.txt) + '</em>') + (w.dir ? '<em>' + (w.dir === 'up' ? '↑' : '↓') + '</em>' : '')) + (on && !gone ? '<i class="num">' + eta(id) + '</i>' : '') + '</small></button>';
        }).join('') || (sim ? '' : '<button class="hinvite">' + T('Noch niemand da? Link senden') + '</button>'));
    }
    /* Numbers of the day so far. His phone sends its own, they also cover the time before you joined; until then what was seen here. */
    function sums(p) { var c = p.count; return p.sum ? { drop: p.sum[0], dist: p.sum[1], runs: p.sum[2], top: p.sum[3] / 10 } : { drop: c.drop, dist: c.dist, runs: c.count(), top: c.top }; }
    var open = null;                                                   // whose card is open
    function jump(id) { if (!people[id] || !people[id].st) return; open = id; follow = false; liveMap.free(); liveMap.set({ pick: null }); render(); liveMap.free(); personCard(); }
    function personCard() {
        var el = $('livePick'), p = people[open]; if (!p) { open = null; el.hidden = true; return; }
        var w = place(p), s = p.st, q = sums(p), t = now(), gone = lost(p, t), mine = people[me.id], me2 = open === me.id, on = meet && !meet.off;
        var far = !me2 && mine && typeof mine.lat === 'number' ? Geo.distance(mine.lat, mine.lon, p.lat, p.lon) : null, v = s.mode === 'stand' ? 0 : Math.round((s.speed || 0) * 3.6);
        function n(a, b, u) { return '<div><b class="num">' + a + (u ? '<em>' + u + '</em>' : '') + '</b><small>' + b + '</small></div>'; }
        html('livePick', '<div class="pt"><b>' + esc(me2 ? T('Du') : p.name) + '</b><button class="x" data-close aria-label="' + esc(T('Schließen')) + '">' + UI.icon('x') + '</button></div>' +
            '<p>' + (w.w ? UI.badge(w.w, true) + ' ' : '') + esc(w.txt) + (w.dir ? (w.dir === 'up' ? ' ↑' : ' ↓') : '') + (gone ? ', ' + T('vor {n} Min.', { n: UI.mins((t - p.seen) / 1000) }) : '') + '</p>' +
            '<div class="pstats">' + n(gone ? '–' : v, T('jetzt'), 'km/h') + n(UI.thou(q.drop), T('bergab'), 'm') + n(I18n.num(q.dist / 1000, 1), T('auf Pisten'), 'km') + n(q.runs, T('Abfahrten')) + n(Math.round(q.top * 3.6), T('Spitze'), 'km/h') + n(s.h === null ? '–' : UI.thou(s.h), T('Höhe'), 'm') + '</div>' +
            (far !== null || on ? '<p>' + (far !== null ? T('{d} von dir entfernt', { d: UI.dist(far) }) : '') + (on && !gone && eta(open) ? (far !== null ? ', ' : '') + T('{t} zum Treffpunkt', { t: eta(open) }) : '') + '</p>' : '') + (me2 ? track.length > 5 ? '<button class="btn me" data-today><span>' + T('Mein Tag bis jetzt') + '</span>' + UI.icon('arrow') + '</button>' : '' : !mine ? '' : '<button class="btn ' + (chase === open ? 'line' : 'me') + '" data-chase><span>' + (chase === open ? T('Führung beenden') : T('Hinführen')) + '</span>' + (chase === open ? '' : UI.icon('arrow')) + '</button>'));
        el.classList.add('person'); el.hidden = false;
        if (Date.now() - liveMap.moved() > 15000) liveMap.show([{ lat: p.lat, lon: p.lon }], room(30), 700);
    }
    function closePerson() { if (open === null) return; open = null; $('livePick').hidden = true; toGroup(); }
    function toGroup() { if (open !== null) { open = null; $('livePick').hidden = true; } follow = true; if (liveMap) liveMap.free(); render(); }

    function dots() { var t = now(); return Object.keys(people).map(function (id) { var p = people[id]; return { id: id, lat: p.lat, lon: p.lon, name: id === me.id ? T('Du') : UI.short(p.name), me: id === me.id, stale: lost(p, t), h: p.st && p.st.mode === 'lift' ? p.st.h + 6 : null }; }); }
    function drawLive() {
        if (!liveMap) return; var on = meet && !meet.off, ds = dots();
        liveMap.set({ resort: R, people: ds, meet: on ? meet : null, way: chase !== null ? cs && cs.all : on ? way && way.nodes : Route.on() && rs && rs.all && rs.all.length > 1 ? rs.all : null });
        if (follow && ds.length && Date.now() - liveMap.moved() > 15000) { var pts = ds.filter(function (d) { return chase !== null ? d.me || d.id === chase : !d.stale; }).map(function (d) { return { lat: d.lat, lon: d.lon }; }); if (on && chase === null) pts.push({ lat: meet.lat, lon: meet.lon }); if (chase === HOME && homeAt) pts.push({ x: homeAt.x, y: homeAt.y }); liveMap.show(pts, room(), 1100); }
        var wide = follow && Date.now() - liveMap.moved() > 15000, ba = $('btnAll'); if (ba._w !== wide || !ba.firstChild) { ba._w = wide; ba.classList.toggle('sq', wide); ba.innerHTML = wide ? '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>' : esc(T('Zur Gruppe')); if (wide) ba.setAttribute('aria-label', T('Ganzes Gebiet')); else ba.removeAttribute('aria-label'); }
    }
    /* Card for what was tapped on a map */
    function card(el, q, map, live) {
        if (!q) { el.hidden = true; map.set({ pick: null }); return; }
        var t, s = null, w = q.lift || q.group, sub;
        if (q.hut) { t = q.hut.name; sub = (q.hut.bar ? T('Bar') : T('Hütte')) + ', ' + UI.thou(q.hut.h) + ' m'; s = Resorts.spots(R).filter(function (x) { return x.id === q.hut.id; })[0]; }
        else if (q.lift) { t = q.lift.name; sub = UI.kind(q.lift) + ', ' + T('{n} Min.', { n: Math.round(q.lift.min) || 1 }) + ', ' + T('{n} m hoch', { n: UI.thou(q.lift.h1 - q.lift.h0) }); s = Resorts.spots(R).filter(function (x) { return x.id === q.lift.id + (q.end || 'top'); })[0]; }
        else { t = UI.label(q.group); sub = UI.color(q.group.d) + ', ' + UI.dist(q.group.len) + ', ' + T('von {a} auf {b} m', { a: UI.thou(q.group.top), b: UI.thou(q.group.low) }); }
        var zu = w && R.shut && R.shut[w.id]; if (zu) sub = T('Heute zu') + '. ' + sub;
        el.innerHTML = '<div class="pt">' + (w ? UI.badge(w) : '<span class="badge lift">' + UI.icon('hut') + '</span>') + '<b>' + esc(t) + '</b><button class="x" data-x aria-label="' + esc(T('Schließen')) + '">' + UI.icon('x') + '</button></div><p>' + esc(sub) + '</p>' + '<button class="btn line" data-r>' + (live ? T('Dorthin führen') : T('Zur Route hinzufügen')) + '</button>' + (live && s ? '<button class="btn me" data-m><span>' + (q.lift ? T('Hier treffen: {k}', { k: Meet.kind(s) }) : T('Hier treffen')) + '</span>' + UI.icon('arrow') + '</button>' : '') + (w ? '<button class="plainbtn" data-shut>' + (zu ? T('Ist wieder offen') : T('Ist zu')) + '</button>' : '');
        el.hidden = false; map.set({ pick: w || null });
        var sb = el.querySelector('[data-shut]'); if (sb) sb.onclick = function () { shutMark(R, w, !zu); card(el, q, map, live); };
        el.querySelector('[data-x]').onclick = function () { card(el, null, map); syncRes(); }; el.querySelector('[data-r]').onclick = function () { var id = (w || q.hut).id; card(el, null, map); if (live) startRoute([Route.stop(R, id)], false); else { syncRes(); Route.add(id); go('route'); } };
        var b = el.querySelector('[data-m]'); if (b) b.onclick = function () { card(el, null, map); chosen(s); follow = true; liveMap.free(); render(); };
    }

    /* ---------------- Demo ---------------- */
    function demo() {
        if (running) return; if (!R || !Sim.has(R.key)) setResort(Resorts.list()[0].key);
        lobbyClose(); fresh(); sim = Sim.create({ resort: R, meId: me.id, meName: me.name, lead: LEAD, end: LEAD + 7200 }); sim.t0 = Date.now() - LEAD * 1000; warp = 1;
        for (var i = 0; i < LEAD; i++) tick(true);                     // they have been out for a quarter of an hour
        simTimer = setInterval(function () { for (var k = 0; k < warp && sim && !sim.done; k++) tick(); if (sim && sim.done) stop(); else if ($('pocket').hidden) render(); }, 1000);
        $('simbar').hidden = false; syncWarp(); go('live');
    }
    function tick(quiet) {
        sim.step().forEach(function (m) { heard(m.id, m.name, m); if (m.me) { var l = track[track.length - 1]; if (!l || m.t - l.t > 3500) track.push({ lat: m.lat, lon: m.lon, t: m.t }); } });
        sim.due().forEach(function (d) { if (quiet) return; if (d.q) Msg.receive({ i: d.who, n: d.n, q: d.q, mid: 'sim' + d.at + sim.t0, t: Date.now() }); else if (d.meet && (!meet || meet.off)) { var s = Resorts.spots(R).filter(function (x) { return d.meet.indexOf(x.name) >= 0; })[0]; if (s) { sim.setMeet(s); setMeet({ lat: s.lat, lon: s.lon, name: s.name, t: now() }, d.n); } } });
        if (sim.left) { sim.left = false; if (meet && !meet.off) { setMeet({ off: true, t: now() }, null); Msg.note(T('Alle waren da'), T('Weiter geht’s'), 'ok'); } }
    }
    function syncWarp() { document.querySelectorAll('[data-warp]').forEach(function (b) { b.classList.toggle('on', +b.dataset.warp === warp); }); }

    /* ---------------- A day from start to end ---------------- */
    function fresh() { people = {}; track = []; sentTo = askAt = 0; gave = {}; tries = {}; meet = null; etas = {}; way = null; follow = true; open = null; rs = null; chase = null; cs = null; lastOn = asked = 0; homeAt = null; homeSaid = 0; warned = ''; endAsk(false); Route.end(); $('livePick').hidden = true; if (liveMap) { liveMap.free(); liveMap.set({ pick: null, way: null, meet: null }); } }
    /* Android app: say what the position is for, in the app and right before the phone asks (Google Play insists).
       Only the button counts as a yes. Without one the day runs on, just without a position. */
    function gpsOn() { if (Native.on && document.documentElement.getAttribute('data-app') === 'android' && store('ski:place') !== '1') { $('placeOverlay').hidden = false; return true; } return Sensors.startGps(onFix, onGpsError); }
    function placeYes() { store('ski:place', '1'); $('placeOverlay').hidden = true; if ((running && !sim) || lobTimer) { lobbyNote = ''; if (!gpsOn()) onGpsError(T('Kein GPS verfügbar')); lobbyDraw(); } }
    function placeNo() { $('placeOverlay').hidden = true; lobbyNote = T('Ohne deinen Standort sieht dich niemand auf der Karte.'); if (running) UI.net('err', T('Kein Standort')); lobbyDraw(); }
    async function start() {
        if (isLive() || !R) return; lobbyClose(true); fresh(); pacer = lastPace = null; idle = false; pace = { mode: 'ski', send: 5000, gps: 1000 }; running = true; if (myFix && Date.now() - (myFix.timestamp || 0) < 15000) onFix(myFix);
        go('live'); Sensors.keepAwake(true); Native.ready(); Fall.start(); tellSoon(); setTimeout(weatherNote, 6000); if (!gpsOn()) UI.net('err', T('Kein GPS verfügbar')); startNet();
        if (pending) { var q = pending; pending = null; Route.go(R, q.stops, q.easy); render(); }
    }
    function stop() {
        var demoRun = !!sim, t = now(), mine = people[me.id], cs = {}; Object.keys(people).forEach(function (id) { cs[id] = id === me.id ? people[id].count : counted(people[id]); });
        var others = Object.keys(people).filter(function (id) { return id !== me.id; }).map(function (id) { return Days.other(people[id].name, cs[id]); });
        var ppl = Object.keys(people).filter(function (id) { return people[id].st; }).map(function (id) { return { name: people[id].name, me: id === me.id, c: cs[id] }; }), trk = Object.keys(people).filter(function (id) { return id !== me.id && people[id].trk; }).map(function (id) { return { name: people[id].name, pts: wayOf(people[id]) }; });
        clearInterval(simTimer); simTimer = null; sim = null; running = false; Fall.stop(); $('simbar').hidden = true; Msg.clear(); Meet.hide(); wake();
        Sensors.stopGps(); Sensors.keepAwake(false); if (!demoRun) stopNet(); $('v-live').classList.remove('up'); document.body.classList.remove('riding');
        // counted from what is stored, so that the page of the day, the season and the awards say the same
        var d = null; if (mine && track.length > 20) { var pts = Days.trim(R, track); var ca = Days.analyse(R, Days.points({ start: pts[0].t, p: Days.pack(pts) })); if (mine.count.top) ca.top = mine.count.top; d = Days.make({ resort: R.key, pts: pts, c: ca, others: others }); ppl.forEach(function (q) { if (q.me) q.c = ca; }); d.aw = Crew.awards(ppl); d.lw = Crew.lifts(ppl); d.mate = {}; d.lw.pairs.forEach(function (q) { if (q.me) d.mate[q.b] = q.n; }); d.trk = trk; if (!demoRun) { if (others.length) Crew.met(roomId, secret, R.key, others.map(function (o) { return o.name; })); if (Days.save(d)) { Days.saveTracks(d.id, trk); Days.dropDraft(); Account.sync(); } else alert(T('Speicher voll. Lösche alte Skitage.')); } }
        go(demoRun ? 'resort' : 'home'); if (d) openDay(d, demoRun);
    }
    function recover() { var d = Days.takeDraft(); if (!d || !Resorts.has(d.resort) || d.pts.length < 40) return; var q = Resorts.get(d.resort), pts = Days.trim(q, d.pts); Days.save(Days.make({ resort: d.resort, pts: pts, c: Days.analyse(q, pts), others: [] })); }

    var cur = null;
    function openDay(d, isDemo, live) {
        var res = Resorts.get(d.resort); if (!res) return; var pts = Days.points(d), c = live || Days.analyse(res, pts); if (!live && d.top !== undefined) c.top = d.top; cur = { d: d, c: c, R: res, demo: isDemo, pts: pts, live: !!live };
        $('sum').hidden = false; $('sum').scrollTop = 0; drawDay(); hist('page'); chrome();
    }
    /* Your own numbers while you are still out: the page of the day, up to this moment */
    function today() {
        if (track.length < 6 || !people[me.id]) return; var c = people[me.id].count; c = Object.assign({}, c, { prof: c.prof.slice() }); var d = Days.make({ resort: R.key, pts: track, c: c, others: Object.keys(people).filter(function (id) { return id !== me.id; }).map(function (id) { return Days.other(people[id].name, counted(people[id])); }) });
        openDay(d, !!sim, c);                                             // the same count as on the card, not worked out again
    }
    function drawDay() {
        var q = cur; $('sumBody').innerHTML = Summary.html(q.d, q.c, q.R, q.demo); q.map = Summary.mount(q.d, q.c, q.R, q.pts); $('sumMsg').textContent = '';
        $('sumActs').innerHTML = q.live ? '<button class="btn go" data-act="back"><span>' + T('Zurück zur Karte') + '</span>' + UI.icon('arrow') + '</button>' : '<button class="btn me" data-act="replay"><span>' + T('Tag in 3D ansehen') + '</span>' + UI.icon('play') + '</button><button class="btn line" data-act="share"><span>' + T('Bild teilen') + '</span></button>' + (q.demo ? '<button class="btn line" data-act="again">' + T('Demo nochmal ansehen') + '</button>' : '<div class="rows">' + (Account.ready() && !Account.me() ? '<button class="row" data-act="keep"><span>' + T('Skitag sichern') + '</span><b class="mut">' + T('für das nächste Handy') + '</b></button>' : '') + '<button class="row del" data-act="del"><span>' + T('Löschen') + '</span></button></div>');
    }
    function replay() { var q = cur; if (!q) return; Replay.open({ R: q.R, d: q.d, others: q.d.trk || Days.tracks(q.d.id), awards: q.d.aw, demo: q.demo }); hist('page'); }
    function closeDay() { $('sum').hidden = true; cur = null; $('sumBody').innerHTML = ''; chrome(); }

    /* ---------------- Lobby ---------------- */
    var lob = {}, lobTimer = null, lobbyNote = '';
    function lobbyOpen() { lob = {}; lobbyNote = ''; $('lobbyRes').textContent = R.name; $('btnCrew').hidden = !Crew.list().length; $('btnCrew').firstChild.textContent = Crew.find(roomId) ? Crew.label(Crew.find(roomId)) : T('Neue Gruppe'); tellSoon(); try { $('btnQr').innerHTML = QR.svg(link()); } catch (e) {} startNet(); if (!gpsOn()) lobbyNote = T('Kein GPS verfügbar'); clearInterval(lobTimer); lobTimer = setInterval(function () { hello(); lobbyDraw(); }, 4000); hello(); lobbyDraw(); }
    function lobbyClose(keep) { if (!lobTimer) return; clearInterval(lobTimer); lobTimer = null; if (keep) return; publish({ i: me.id, p: 0, t: Date.now() }).then(function () { setTimeout(function () { if (!running && !lobTimer) { stopNet(); Sensors.stopGps(); } }, 400); }); }
    function hello() { var m = { i: me.id, n: me.name, p: 1, t: Date.now() }; if (myFix) { m.pa = +myFix.coords.latitude.toFixed(5); m.po = +myFix.coords.longitude.toFixed(5); } publish(m); }
    function lobbyGet(m) { if (!lobTimer) return; if (m.p === 0) delete lob[m.i]; else { var riding = typeof m.la === 'number', isNew = !lob[m.i]; lob[m.i] = { name: UI.nick(typeof m.n === 'string' ? m.n : '') || T('Gast'), lat: riding ? m.la : m.pa, lon: riding ? m.lo : m.po, riding: riding, seen: Date.now() }; if (isNew) { hello(); tellSoon(); } } lobbyDraw(); }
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
        if (!resortMap) resSheet = Sheet.make($('resSheet'), { changed: function () { if (resortMap && isView('resort') && $('resPick').hidden && !resortMap.moved()) showArea(); } }); resSheet.fresh();
        if (!resortMap) resortMap = SkiMap.mount($('resortMap'), { tilt: true, onMove: function () { resSheet.close(); }, reserve: function (H) { return [[0, 0, 250, 122], [-90, 0, 90, 156], [0, H - resSheet.height(), 0, 900]]; }, onPick: function (q) { card($('resPick'), q, resortMap); syncRes(); } });
        $('resName').textContent = R.name; $('resSub').textContent = R.sub; $('resPick').hidden = true;
        $('resCount').textContent = T('{a} Lifte, {b} km', { a: R.lifts.filter(function (l) { return l.kind !== 'carpet'; }).length, b: Math.round(R.km) });
        $('areaChips').innerHTML = '<button data-ar="">' + T('Alles') + '</button>' + R.areas.map(function (a) { return '<button data-ar="' + a[1] + '">' + esc(a[0]) + '</button>'; }).join('');
        resortMap.free(); resSheet.open(); resortMap.set({ resort: R, pick: null }); syncRes(); showArea(); $('slopeN').textContent = Season.progress(R); shutApply(R); Weather.load(R.key); nowRow(); var rn = Route.count(); $('routeN').textContent = rn ? rn === 1 ? T('1 Stopp') : T('{n} Stopps', { n: rn }) : T('mit Navigation');
    }
    function nowRow() { var a = Weather.get(R.key), v = a && a.av; $('nowRow').innerHTML = '<span>' + T('Wetter') + '</span><b class="num">' + (esc(Weather.line(R.key)) || '') + (v ? ' <i class="av av' + Weather.worst(v) + ' sm" title="' + esc(T('Lawinengefahr')) + '">' + Weather.worst(v) + '</i>' : '') + '</b>'; }
    /* Storm or a lot of snow today: said once */
    var warned = '';
    function weatherNote() { if (!running || !R) return; Weather.load(R.key); var w = Weather.warning(R.key, 5); if (!w || warned === w.id) return; warned = w.id; Msg.note(w.title, w.text, 'danger'); if (Native.on) Native.notify(w.title, w.text); }
    function showArea() { document.querySelectorAll('[data-ar]').forEach(function (b) { b.classList.toggle('on', b.dataset.ar === (area || '')); }); resortMap.free(); requestAnimationFrame(function () { resortMap.fit(R.box(area), [120, 30, resSheet.height() + 14]); }); }
    function syncRes() { var p = !$('resPick').hidden; $('resActs').hidden = $('resMore').hidden = p; }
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
            $('tiles').innerHTML = l.map(function (r) { return '<button class="tile" data-res="' + r.key + '"><i class="num"></i><span><b>' + esc(r.name) + '</b><small></small></span></button>'; }).join('');
            document.querySelectorAll('.tile').forEach(function (el) { var res = Resorts.get(el.dataset.res), m = SkiMap.mount(el, { still: true, bare: true }); m.set({ resort: res }); tileMaps.push({ m: m, el: el, r: res }); });
        }
        tileMaps.forEach(function (t) { t.el.querySelector('small').innerHTML = T('{n} Lifte', { n: t.r.lifts.filter(function (q) { return q.kind !== 'carpet'; }).length }) + '<br>' + T('{n} km Pisten', { n: Math.round(t.r.km) }); Weather.load(t.r.key); t.el.querySelector('i').textContent = Weather.line(t.r.key); t.m.fit(t.r.key === 'kitzbuehel' ? t.r.box('ABCD') : t.r.box(), [16, 16, 58]); });
        var s = Season.line(), k = store('ski:resort'); $('homeDay').textContent = T('Deine Statistik'); $('homeDayV').textContent = s ? s.v : T('noch keine'); $('homeDay').parentNode.classList.toggle('empty2', !s);
        $('btnQuick').hidden = !s || !Resorts.has(k); if (!$('btnQuick').hidden) { var cw = roomId && Crew.find(roomId), cn = Crew.list(); $('btnQuick').firstChild.innerHTML = esc(T('Skitag in {r}', { r: Resorts.get(k).name })) + (cw ? '<small>' + esc(T('mit {n}', { n: Crew.label(cw) })) + '</small>' : ''); $('crewRow').hidden = cn.length < 2; $('crewRow').innerHTML = cn.slice(0, 6).map(function (c) { return '<button data-crew="' + esc(c.k) + '"' + (c.id === roomId ? ' class="on"' : '') + '>' + esc(Crew.label(c)) + '</button>'; }).join(''); } else $('crewRow').hidden = true;         // whoever has been out before starts with one tap
    }

    /* ---------------- Pages ---------------- */
    var VIEWS = ['home', 'resort', 'list', 'lobby', 'live', 'days', 'more', 'account', 'users', 'route', 'slopes', 'now'];
    function isView(v) { return $('v-' + v).classList.contains('active'); }
    function go(v, back) {
        if (v === 'days' && (isView('more') || isView('home'))) $('daysClose').dataset.go = isView('more') ? 'more' : 'home';
        VIEWS.forEach(function (x) { $('v-' + x).classList.toggle('active', x === v); }); $('v-' + v).scrollTop = 0; document.body.dataset.view = v; document.body.classList.toggle('riding', v === 'live'); if (v !== 'lobby') lobbyClose(isLive()); chrome();
        if (v === 'home') home(); if (v === 'resort') resort(); if (v === 'list') lists(); if (v === 'lobby') lobbyOpen(); if (v === 'days') Season.draw(); if (v === 'more') Season.card($('meStats')); if (v === 'account') Account.draw(); if (v === 'route') Route.open(); if (v === 'slopes') Season.open(slopesOf); if (v === 'now') Weather.show(R); if (v !== 'lobby' && v !== 'live') pending = null; if (v === 'users') Account.drawUsers($('usersRoot')); if (v === 'live') { mountLive(); liveSheet.open(); render(); }
        if (!back) hist(v === 'home' ? 'home' : 'page');
    }
    function hist(w) { if (w === 'page' && !(history.state && history.state.gr)) history.pushState({ gr: 1 }, ''); }
    document.addEventListener('visibilitychange', slept);
    setTimeout(function () { var b = JSON.stringify(Season.line()); Days.known(); if (isView('home') && JSON.stringify(Season.line()) !== b) redraw(); }, 1200);      // days counted the old way
    Native.init({ idle: function () { return isView('home') && !isLive() && $('sum').hidden && $('joinView').hidden; }, invited: invited, back: function () { if (!$('placeOverlay').hidden) { placeNo(); return true; } if (!$('endOverlay').hidden || !$('qrOverlay').hidden || !$('crewOverlay').hidden || !$('homeOverlay').hidden) { $('endOverlay').hidden = $('qrOverlay').hidden = $('crewOverlay').hidden = $('homeOverlay').hidden = true; return true; } if (!(history.state && history.state.gr)) return false; history.back(); return true; }, awake: function () { if (running) { Net.calm(false); Net.poke(); render(); } } });
    window.addEventListener('popstate', function () {
        if (history.state && history.state.gr) return; var stay = true;
        if (!$('pocket').hidden) { /* asleep */ } else if (!$('placeOverlay').hidden) placeNo(); else if (Replay.isOpen()) Replay.close(); else if (!$('crewOverlay').hidden || !$('homeOverlay').hidden) $('crewOverlay').hidden = $('homeOverlay').hidden = true; else if (!$('msgPanel').hidden) $('msgPanel').hidden = true; else if (!$('meetPage').hidden) Meet.hide(); else if (!$('sum').hidden) { closeDay(); stay = !isView('home'); }
        else if (isView('live')) { if (sim) stop(); else $('endOverlay').hidden = false; } else if (isView('list') || isView('lobby')) go('resort', true); else if (isView('users')) go('account', true); else if (isView('route')) go(isLive() ? 'live' : 'resort', true); else if (isView('slopes')) go(slopesFrom); else if (isView('now')) go(isLive() ? 'live' : 'resort'); else if (isView('account') || isView('days') && $('daysClose').dataset.go === 'more') go('more', true); else { go('home', true); stay = false; }
        if (stay) hist('page');
    });
    var liveSheet = null, resSheet = null;
    function topH() { return $('topCard').offsetTop + $('topCard').offsetHeight; }
    /* Free space of the live map: below the card, above the sheet (or the card of a friend) */
    function room(x) { var h = $('livePick').hidden ? liveSheet.height() : $('livePick').offsetHeight + 16; return [topH() + 40, 78, h + (x || 60)]; }
    function mountLive() {
        if (liveMap) { liveSheet.fresh(); return; }
        liveSheet = Sheet.make($('liveSheet'), { changed: function () { if (isLive()) drawLive(); } });
        liveMap = SkiMap.mount($('liveMap'), { tilt: true, reserve: function (H) { return [[0, 0, 0, topH() + 4], [0, H - liveSheet.height(), 0, 900]]; }, onPick: function (q) { if (q && q.person && !picking) { jump(q.person); return; } if (q && q.person) q = null; open = null; $('livePick').classList.remove('person'); $('livePick')._h = null; card($('livePick'), q, liveMap, true); picking = false; }, onMove: function () { liveSheet.close(); $('btnAll').textContent = T('Zur Gruppe'); $('btnAll').classList.remove('sq'); } });
    }
    var slopesOf = null, slopesFrom = 'days';
    function openSlopes(k) { slopesOf = k; slopesFrom = isView('resort') ? 'resort' : isView('live') ? 'live' : 'days'; go('slopes'); }
    function chrome() { Theme.chrome(); }

    /* Pocket: black and deaf, but the phone stays awake and keeps its GPS */
    var pkT = null, held = null;
    function pocket() { $('pocket').hidden = false; $('pocketTxt').textContent = ''; Theme.chrome('#000000'); pkT = setInterval(pocketLine, 1000); pocketLine(); }
    function pocketLine() { var on = meet && !meet.off; $('pocketTxt').textContent = on ? meet.name + ', ' + eta(me.id) : T('Dein Standort läuft weiter.'); }
    function wake() { clearInterval(pkT); $('pocket').hidden = true; $('pocketOff').classList.remove('held'); chrome(); Net.calm(false); if (isLive()) render(); }

    function accountLine() {
        var on = Account.ready(), a = Account.me(); $('accRow').hidden = !on; $('accLine').textContent = a ? a.email : T('Skitage sichern'); document.querySelector('.savehint').hidden = !on || !!a || !Days.list().length;
        if (isView('account')) Account.draw(); if (isView('days') && $('sum').hidden) Season.draw(); if (isView('home')) home();
    }
    function redraw() { $('btnAll')._w = null; if (liveSheet) liveSheet.fresh(); if (resSheet) resSheet.fresh(); if (isView('account')) Account.draw(); if (isView('route')) Route.redraw(); if (isView('users')) Account.drawUsers($('usersRoot')); if (isView('home')) home(); if (isView('list')) lists(); if (isView('days')) Season.redraw(); if (isView('slopes')) Season.redraw(); if (isView('now')) Weather.redraw(); tileMaps.forEach(function (t) { t.m.draw(); }); [resortMap, liveMap, lobbyMap].forEach(function (m) { if (m) { m.relabel(); m.draw(); } }); }
    function relang() { syncMe(); redraw(); if (isView('more')) Season.card($('meStats')); Msg.render(); if (isView('resort')) resort(); if (isView('days')) Season.draw(); if (isView('slopes')) Season.open(slopesOf); if (cur) drawDay(); render(); }

    function wire() {
        document.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-go],[data-res],[data-ar],[data-lt],[data-lift],[data-grp],[data-hut],[data-day],[data-warp],[data-who]'); if (!b) return; var d = b.dataset;
            if (d.go) go(d.go); else if (d.res) { setResort(d.res); go('resort'); } else if (d.who) jump(d.who); else if (d.ar !== undefined) { area = d.ar || null; showArea(); } else if (d.lt) { listTab = d.lt; lists(); } else if (d.warp) { warp = +d.warp; syncWarp(); } else if (d.day) { var x = Days.get(d.day); if (x) openDay(x); else { b.classList.add('wait'); Account.fetchDay(d.day).then(function (y) { b.classList.remove('wait'); if (isView('days')) openDay(y); }, function (e) { b.classList.remove('wait'); alert(e.message || T('Keine Verbindung.')); }); } }
            else { go('resort'); var q = d.lift ? { lift: R.lifts.filter(function (l) { return l.id === d.lift; })[0] } : d.grp ? { group: R.groups.filter(function (g) { return g.id === d.grp; })[0] } : { hut: R.huts.filter(function (h) { return h.id === d.hut; })[0] }; card($('resPick'), q, resortMap); syncRes(); requestAnimationFrame(function () { requestAnimationFrame(function () { resortMap.show(q.lift ? q.lift.pts : q.group ? [].concat.apply([], q.group.runs.map(function (r) { return r.pts; })) : [q.hut], [130, 50, resSheet.height() + 30], 1100); }); }); }
        });
        if (UI.aperol) $('btnAperol').href = UI.aperol; $('btnAperol').addEventListener('click', function (e) { if (UI.aperol) return; e.preventDefault(); Msg.note(T('Danke!'), T('PayPal kommt bald dazu.'), 'drink'); }); $('btnAperol').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !UI.aperol) this.click(); });
        $('btnPaste').onclick = pasteLink; $('btnDay').onclick = function () { go('lobby'); }; $('btnDemo').onclick = demo; $('btnQuick').onclick = function () { go('lobby'); }; $('btnSlopes').onclick = function () { openSlopes(R.key); }; $('slopeClose').onclick = function () { go(slopesFrom); }; Season.init({ open: openSlopes, room: function () { return roomId; } }); $('btnStart').onclick = start; $('btnShare').onclick = function () { share(this); }; $('livePick').addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closePerson(); else if (e.target.closest('[data-today]')) today(); else if (e.target.closest('[data-chase]')) { if (chase === open) { endChase(); closePerson(); } else startChase(open); } }); $('who').addEventListener('click', function (e) { if (e.target.closest('[data-self]')) jump(me.id); else if (e.target.closest('.hinvite')) share(e.target); });
        $('btnQr').onclick = function () { $('qrBox').innerHTML = QR.svg(link()); $('qrOverlay').hidden = false; }; $('btnQrClose').onclick = function () { $('qrOverlay').hidden = true; };
        $('btnStop').onclick = function () { if (sim) stop(); else $('endOverlay').hidden = false; }; $('endYes').onclick = function () { endAsk(false); stop(); }; $('endNo').onclick = function () { endAsk(false); }; $('placeYes').onclick = placeYes; $('placeNo').onclick = placeNo;
        ['endOverlay', 'qrOverlay', 'crewOverlay', 'homeOverlay'].forEach(function (id) { $(id).addEventListener('click', function (e) { if (e.target === this) this.hidden = true; }); });
        $('btnMeet').onclick = function () { Meet.show(); hist('page'); }; $('meetBar').onclick = function () { if (chase === HOME) homeOpen(); else if (chase !== null) jump(chase); else if (Route.on() && !(meet && !meet.off)) go('route'); else toGroup(); }; $('routeClose').onclick = function () { go(isLive() ? 'live' : 'resort'); };
        Route.init({ resort: function () { return R; }, live: isLive, people: function () { return isLive() ? dots() : []; }, here: function () { var p = isLive() && people[me.id], e = p && p.st && p.st.x !== null ? p.count.tracker.entry() : []; return e.length ? e : null; }, start: startRoute, stop: endRoute,
            send: function (l, easy) { if (sim) return; var m = { i: me.id, n: me.name, t: Date.now(), rt: { r: R.key, e: easy ? 1 : 0, s: l } }; publish(m); setTimeout(function () { publish(m); }, 1500); } });
        $('btnAll').onclick = function () { if (open !== null) { closePerson(); return; } if (follow && Date.now() - liveMap.moved() > 15000) { follow = false; liveMap.fit(R.box(), room(20)); drawLive(); } else { follow = true; liveMap.free(); drawLive(); } };
        $('btnPocket').onclick = pocket; var po = $('pocketOff'); po.addEventListener('pointerdown', function (e) { e.preventDefault(); po.classList.add('held'); held = setTimeout(wake, 900); }); ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { po.addEventListener(n, function () { clearTimeout(held); po.classList.remove('held'); }); });
        $('sumClose').onclick = function () { closeDay(); redraw(); };
        $('sumBody').addEventListener('click', function (e) { var b = e.target.closest('[data-slopes]'); if (b) { closeDay(); openSlopes(b.dataset.slopes); } if (e.target.closest('[data-replay]')) replay(); });
        $('sumActs').addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (!b) return; if (b.dataset.act === 'back') closeDay(); else if (b.dataset.act === 'replay') replay(); else if (b.dataset.act === 'share') Summary.share(cur.d, cur.c, cur.R).catch(function () { $('sumMsg').textContent = T('Teilen nicht möglich.'); }); else if (b.dataset.act === 'keep') { closeDay(); go('account'); } else if (b.dataset.act === 'again') { closeDay(); demo(); } else if (confirm(T('Diesen Skitag löschen?'))) { var gone = cur.d.id; Days.remove(gone); Account.removed(gone); closeDay(); go(isView('days') ? 'days' : 'home'); } });
        $('btnJoin').onclick = function () { var n = UI.nick($('joinName').value); if (n) setName(n); $('joinView').hidden = true; if (!R) go('home'); else go('lobby'); }; $('joinName').addEventListener('input', drawJoin);
        $('inName').addEventListener('change', function () { setName(UI.nick(this.value)); Account.renamed(me.name); });
        $('btnNewRoom').onclick = async function () { if (!confirm(T('Neue Gruppe? Der bisherige Link verbindet dich dann nicht mehr mit den anderen.'))) return; await toRoom(null); Msg.note(T('Neue Gruppe'), T('Schick allen den neuen Link'), 'ok'); };
        function sync() { document.querySelectorAll('[data-th]').forEach(function (b) { b.classList.toggle('on', b.dataset.th === Theme.choice()); }); document.querySelectorAll('[data-lang]').forEach(function (b) { b.classList.toggle('on', b.dataset.lang === I18n.lang()); }); }
        $('btnTheme').addEventListener('click', function (e) { var b = e.target.closest('[data-th]'); if (b) { Theme.set(b.dataset.th); sync(); redraw(); } }); $('btnLang').addEventListener('click', function (e) { var b = e.target.closest('[data-lang]'); if (b) I18n.set(b.dataset.lang); }); I18n.onChange(function () { sync(); relang(); }); sync();
        Msg.init({ send: sendMsg, meId: function () { return me.id; }, meName: function () { return me.name; }, place: function (id) { return people[id] ? place(people[id]).txt : ''; }, showMap: function () { if (isLive()) toGroup(); },
            mine: function () { var p = people[me.id]; if (!p) return ''; var w = place(p); return T('Du bist hier: {w}, {h} m, {a} N {b} O', { w: w.txt, h: p.st.h === null ? '?' : UI.thou(p.st.h), a: p.lat.toFixed(5), b: p.lon.toFixed(5) }); } });
        Meet.init({ resort: function () { return R; }, current: function () { return meet && !meet.off; }, choose: chosen, onMap: function () { picking = true; toGroup(); Msg.note(T('Treffpunkt'), T('Tippe auf Hütte oder Lift'), 'flag'); },
            people: function () { var t = now(); return Object.keys(people).filter(function (id) { return t - people[id].seen < 600000 && people[id].st && people[id].st.x !== null; }).map(function (id) { return { entry: people[id].count.tracker.entry() }; }).filter(function (p) { return p.entry.length; }); },
            here: function () { var p = people[me.id]; if (!p || !p.st || p.st.x === null) return null; var n = R.near(p.st.x, p.st.y, 500)[0]; return n ? { id: 'me', name: T('Bei {n}', { n: me.name }), show: T('Hier bei dir'), kind: 'me', node: n.i, x: p.st.x, y: p.st.y, lat: p.lat, lon: p.lon, h: p.st.h } : null; } });
        document.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-crew],[data-crewname],[data-reopen]'); if (!b) return; var d = b.dataset;
            if (d.crew) { $('crewOverlay').hidden = true; toRoom(d.crew); }
            else if (d.crewname) { var c = Crew.find(d.crewname), n = prompt(T('Name der Gruppe. Leer lassen und bestätigen, um sie zu entfernen.'), c ? Crew.label(c) : ''); if (n === null) return; if (n.trim()) Crew.rename(d.crewname, n); else Crew.remove(d.crewname); crewList(); if (isView('home')) home(); }
            else if (d.reopen) { var w = R.lifts.concat(R.groups).filter(function (q) { return shutKey(q) === d.reopen; })[0]; if (w) shutMark(R, w, false); }
        });
        $('btnCrew').onclick = crewList; $('crewNew').onclick = function () { $('crewOverlay').hidden = true; toRoom(null); }; $('crewClose').onclick = function () { $('crewOverlay').hidden = true; };
        $('nowRow').onclick = function () { go('now'); }; $('nowClose').onclick = function () { go(isLive() ? 'live' : 'resort'); }; $('btnHome').onclick = homeOpen; $('homeClose').onclick = function () { $('homeOverlay').hidden = true; };
        $('homeTime').addEventListener('change', function () { if (/^\d\d:\d\d$/.test(this.value)) { store('ski:last:' + R.key, this.value); homeSaid = 0; homeTick = 0; if (isLive()) render(); } });
        $('homeGo').onclick = function () { $('homeOverlay').hidden = true; if ($('homeTime').value) store('ski:last:' + R.key, $('homeTime').value); if (chase === HOME) endChase(); else startChase(HOME); };
        $('btnFall').onclick = async function () { var on = !Fall.wanted(); if (!await Fall.set(on)) { alert(T('Ohne Zugriff auf den Bewegungssensor geht das nicht.')); return; } this.setAttribute('aria-pressed', on ? 'true' : 'false'); if (on && running) Fall.start(); }; $('btnFall').setAttribute('aria-pressed', Fall.wanted() ? 'true' : 'false');
        Fall.init({ sitting: function () { var p = people[me.id]; return !!(p && p.st && p.st.mode === 'lift'); }, help: fallHelp, alarm: function (t, x) { if (Native.on) { Native.buzz(true); if (x) Native.notify(t, x, true); } else if (navigator.vibrate) { try { navigator.vibrate([600, 200, 600, 200, 600]); } catch (e) {} } wake(); Route.speak(t); } });
        Weather.init({ changed: function (k) { if (isView('home')) home(); if (isView('resort') && R.key === k) nowRow(); }, shut: shutList }); Replay.init();
        window.addEventListener('resize', redraw);
    }

    window.addEventListener('load', async function () {
        if (Native.on && Native.apply()) return;                       // a newer version is there: start that one
        if (history.state && history.state.gr) history.replaceState(null, '');
        I18n.scanStatic(); I18n.applyStatic(); initMe(); wire(); syncMe(); recover(); var k = store('ski:resort'); if (Resorts.has(k)) setResort(k); go('home', true);
        Account.init({ busy: function () { return running; }, changed: accountLine, name: function () { return store('rname') || ''; }, adopt: function (n) { if (!store('rname') && n !== 'Gast') setName(n); }, open: function (v) { go(v); } });
        try { await initRoom(); } catch (e) { UI.net('err', T('Verschlüsselung nicht verfügbar. Ist die Seite über https:// geladen?')); }
        setInterval(function () { if (running && !dark()) render(); }, 1000); setInterval(alive, 5000); setInterval(leaving, 20000); setInterval(weatherNote, 300000); setInterval(function () { if (running && dark()) homeCheck(); }, 30000); setInterval(function () { if (running) Days.draft(R.key, track); }, 60000); window.addEventListener('pagehide', function () { if (running) Days.draft(R.key, track); });
        var pages = function () { document.querySelectorAll('a[data-page]').forEach(function (a) { a.href = UI.page(a.dataset.page); }); }; pages(); document.addEventListener('click', pages, true);
        var q = new URLSearchParams(location.search).get('demo'); if (q && Resorts.has(q)) { setResort(q); go('resort'); demo(); }
        if (new URLSearchParams(location.search).has('konto')) { history.replaceState(null, '', location.pathname); var tries = 0, ask = setInterval(function () { if (Account.ready() && isView('home')) go('account'); if (Account.ready() || ++tries > 40) clearInterval(ask); }, 200); }       // from the page that explains how to delete an account
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
        $('appVer').textContent = 'Slopeday ' + Native.build(); Native.booted();
    });
    window.wireIn = function (m) { receive(m); };                      // test/check.py plays the other phones
})();
