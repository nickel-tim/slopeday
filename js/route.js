/* ============================================================
 * route.js -- plan a way over the mountain, and be guided along it
 * ============================================================
 * A route is a list of stops: lifts to ride, slopes to ski, huts to sit in. The way between them comes from
 * the network (resort.js). While skiing the way to the next stop is computed anew from every position, so
 * taking another slope is no mistake, the route just goes on from there.
 *
 * Plan      Route.compute(R, from, stops, easy) -> { edges, parts, secs, drop, km, lifts, bad }
 * Guidance  Route.guide(R, edges, st) -> { m, deg, what, lift, last }: what comes next, in how many metres
 * Ride      Route.go / update / skip / end: which stop is next
 * Page      Route.open(): map, stops, sums (#v-route)
 *
 * The app does not know which slopes and lifts are open.
 * ============================================================ */

var Route = (function () {
    'use strict';

    var SHORT = 90;                                                       // pieces of slope shorter than this are no instruction of their own

    /* ---------------- Computing ---------------- */
    function taste(easy, g) { return function (l) { if (l.lift) return 1; if (g && l.grp === g) return .6; return easy && l.d === 's' ? 9 : easy && l.d === 'f' ? 5 : 1; }; }
    /* Edges of the way to a node */
    function edges(res, to) { var n = Resorts.trail(res, to), out = []; if (!n) return null; for (var i = 1; i < n.length; i++) out.push(edge(n[i - 1], res.by[n[i]])); return out; }
    function edge(a, e) { return { a: a, b: e.to, by: e.by, t: e.t }; }
    /* id of a stop -> { id, kind, what, name, inn: node, out: node, path: edges that belong to it } */
    function stop(R, id) {
        var c = R._stops || (R._stops = {}); if (c[id]) return c[id]; var o = null, k = id.charAt(0);
        if (k === 'l') { var l = R.lifts.filter(function (x) { return x.id === id; })[0]; if (l) o = { id: id, kind: 'lift', what: l, name: l.name, inn: l.n0, out: l.n1, path: [edge(l.n0, R.E[l.n0].filter(function (e) { return e.by === l && e.to === l.n1; })[0])], x: (l.pts[0].x + l.pts[l.pts.length - 1].x) / 2, y: (l.pts[0].y + l.pts[l.pts.length - 1].y) / 2 }; }
        else if (k === 'h') { var h = R.huts.filter(function (x) { return x.id === id; })[0]; if (h) o = { id: id, kind: 'hut', what: h, name: h.name, inn: h.node, out: h.node, path: [], x: h.x, y: h.y }; }
        else if (k === 'g') {
            var g = R.groups.filter(function (x) { return x.id === id; })[0]; if (!g) return null;
            // a number can consist of several unconnected pieces: the longest way down in one go counts
            var best = null;
            g.runs.forEach(function (r) {
                var top = r.nodes[0].i, low = top, res = Resorts.reach(R, [[top, 0]], function (l) { return l.grp === g ? 1 : Infinity; });
                g.runs.forEach(function (q) { q.nodes.forEach(function (n) { if (isFinite(res.t[n.i]) && R.N[n.i].h < R.N[low].h) low = n.i; }); });
                var h = R.N[top].h - R.N[low].h; if (!best || h > best.h) best = { h: h, top: top, low: low, path: edges(res, low) || [] };
            });
            var p = best.path, m = p.length ? R.N[p[p.length >> 1].a] : R.N[best.top], top = best.top, low = best.low;
            o = { id: id, kind: 'run', what: g, name: UI.label(g), inn: top, out: low, path: p, x: m.x, y: m.y };
        }
        return o && (c[id] = o);
    }
    function compute(R, from, stops, easy) {
        var out = { edges: [], parts: [], secs: 0, drop: 0, km: 0, lifts: 0, bad: -1 }, at = from;
        for (var i = 0; i < stops.length; i++) {
            var s = stops[i], e = []; if (R.shut && s.what && R.shut[s.what.id]) { out.bad = i; return out; }
            if (at) { var res = Resorts.reach(R, at, taste(easy)); e = edges(res, s.inn); if (!e) { out.bad = i; return out; } if (e.length && !i) { var f = from.filter(function (q) { return q[0] === e[0].a; })[0]; out.secs += f ? f[1] : 0; } }
            e = e.concat(s.path); e.forEach(function (x) { out.secs += x.t; if (x.by && x.by.lift) { out.lifts++; return; } var a = R.N[x.a], b = R.N[x.b]; if (x.by) out.km += Math.hypot(a.x - b.x, a.y - b.y) / 1000; out.drop += Math.max(0, a.h - b.h); });
            out.edges = out.edges.concat(e); out.parts.push({ secs: out.secs, edges: e }); at = [[s.out, 0]];
        }
        return out;
    }

    /* Edges -> [{ what, lift, len, s: metres until it begins, i: first edge }] */
    function steps(R, ed) {
        var out = [], s = 0;
        ed.forEach(function (e, i) {
            var a = R.N[e.a], b = R.N[e.b], d = Math.hypot(a.x - b.x, a.y - b.y), w = e.by ? (e.by.lift ? e.by : e.by.grp) : null, l = out[out.length - 1];
            if (w) { if (l && l.what === w) l.len += d; else out.push({ what: w, lift: !!e.by.lift, len: d, s: s, i: i }); } s += d;
        });
        out = out.filter(function (x, i) { return x.lift || x.len > (x.what.ref || x.what.name ? SHORT : 350) || !i; });
        return out.filter(function (x, i) { return !i || out[i - 1].what !== x.what; });
    }
    /* Turn at the start of edge i: degrees, negative = left */
    function turn(R, ed, i) {
        var P = [R.N[ed[0].a]].concat(ed.map(function (e) { return R.N[e.b]; })), c = P[i];
        function go(st, m) { var j = i, s = 0; while (P[j + st] && s < m) { s += Math.hypot(P[j].x - P[j + st].x, P[j].y - P[j + st].y); j += st; } return P[j]; }
        var a = go(-1, 60), b = go(1, 80); if (a === c || b === c) return 0;
        var d = (Math.atan2(b.x - c.x, b.y - c.y) - Math.atan2(c.x - a.x, c.y - a.y)) * 180 / Math.PI; return (d + 540) % 360 - 180;
    }
    /* What comes next? st: state of the tracker. null if there is nothing left */
    function guide(R, ed, st) {
        if (!ed || !ed.length) return null; var l = steps(R, ed), here = st && (st.mode === 'lift' ? st.lift : st.run ? st.run.grp : null), k = l.length && l[0].what === here ? 1 : 0, n = l[k];
        if (!n) { var s = 0; ed.forEach(function (e) { s += Math.hypot(R.N[e.a].x - R.N[e.b].x, R.N[e.a].y - R.N[e.b].y); }); return { m: s, last: true, deg: 0 }; }
        return { m: n.s, deg: n.i ? turn(R, ed, n.i) : 0, what: n.what, lift: n.lift, then: l[k + 1] || null };
    }
    function word(g) { return Math.abs(g.deg) < 28 ? T('geradeaus auf') : g.deg < 0 ? T('links auf') : T('rechts auf'); }

    /* ---------------- On the way ---------------- */
    var nav = null;
    function go(R, stops, easy) { nav = { R: R, stops: stops, i: 0, easy: easy, on: false, h: null, lost: 0, rest: [], ed: null }; for (var i = 1; i < stops.length; i++) nav.rest[i] = compute(R, [[stops[i - 1].out, 0]], [stops[i]], easy); }
    function next() { nav.i++; nav.on = false; nav.h = null; nav.lost = 0; nav.ed = null; }
    /* Position of the tracker -> state for the screen: { stop, n, of, edges, secs, all: nodes for the map } or { done } */
    function update(st, entry) {
        if (!nav || !st || st.x === null) return null; var R = nav.R, s = nav.stops[nav.i];
        if (s) {
            var on = s.kind === 'lift' ? st.mode === 'lift' && st.lift === s.what : s.kind === 'run' ? !!st.run && st.run.grp === s.what : Math.hypot(st.x - s.x, st.y - s.y) < 60, o = R.N[s.out], fin = Math.hypot(st.x - o.x, st.y - o.y) < 70;
            if (on) { nav.on = true; nav.lost = 0; if (nav.h === null) nav.h = st.h; } else if (nav.on) nav.lost++;
            if (s.kind === 'hut' ? on : nav.on && (s.kind === 'lift' ? !on || st.part > .97 : fin || (nav.lost > 6 && nav.h - st.h > .5 * (R.N[s.inn].h - R.N[s.out].h)))) { next(); s = nav.stops[nav.i]; }
        }
        if (!s) { nav = null; return { done: true }; }
        var ed, sec = 0, e0 = entry.length ? entry : null; if (!e0) return null;
        if (nav.on && s.kind === 'lift') { ed = s.path; sec = st.left || 0; }
        else { var skiing = nav.on && s.kind === 'run', res = Resorts.reach(R, e0, taste(nav.easy, skiing ? s.what : null)), to = skiing ? s.out : s.inn; ed = edges(res, to); if (!ed) return { stop: s, n: nav.i + 1, of: nav.stops.length, edges: null }; ed.forEach(function (x) { sec += x.t; }); if (!skiing) { ed = ed.concat(s.path); s.path.forEach(function (x) { sec += x.t; }); } }
        var r = nav.rest[nav.i + 1], more = r && r.bad < 0 ? r.edges : [], whole = sec, nodes = [];
        for (var i = nav.i + 1; i < nav.stops.length; i++) if (nav.rest[i].bad < 0) whole += nav.rest[i].secs;
        ed.concat.apply(ed, nav.rest.slice(nav.i + 1).map(function (q) { return q ? q.edges : []; })).forEach(function (x, j) { if (!j || nodes[nodes.length - 1] !== x.a) nodes.push(x.a); nodes.push(x.b); });
        return { stop: s, n: nav.i + 1, of: nav.stops.length, edges: ed.concat(more), secs: sec, whole: whole, all: nodes };
    }
    /* Demo: the way of the simulated skier */
    function ahead(node) { if (!nav) return null; var c = compute(nav.R, [[node, 0]], nav.stops.slice(nav.i), nav.easy); return c.edges.length ? c.edges.map(function (e) { return { a: e.a, b: e.b, by: e.by }; }) : null; }

    /* ---------------- Voice: 20 seconds before a turn and right at it ---------------- */
    var said = '';
    function say(g, st) {
        if (!g || !plan.voice || st.mode === 'stand' && g.m > 60) return; var v = Math.max(3, st.speed || 3), sec = st.mode === 'lift' ? (st.left || 0) : g.m / v;
        var near = sec < 7, k = (g.what ? g.what.id : 'end') + (near ? '!' : '?'); if (sec > 22 || said === k || said === (g.what ? g.what.id : 'end') + '!') return; said = k;
        var name = g.last ? '' : g.lift ? T('Lift {n}', { n: g.what.name }) : g.what.ref ? T('Piste {n}', { n: g.what.ref }) : UI.label(g.what), w = g.last ? T('Gleich am Ziel') : (g.lift ? T('zum') : word(g)) + ' ' + name;
        speak(near || g.last || st.mode === 'lift' ? w.charAt(0).toUpperCase() + w.slice(1) : T('In {n} Metern', { n: Math.max(50, Math.round(g.m / 50) * 50) }) + ' ' + w);
    }
    function speak(t) {
        if (Native.on && Native.speak(t, I18n.lang())) return;
        try { var u = new SpeechSynthesisUtterance(t); u.lang = I18n.locale(); speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
    }

    /* ---------------- Plan and page ---------------- */
    var plan = { ids: [], easy: false, voice: true }, cfg = null, map = null, sheet = null, cur = null;
    function $(id) { return document.getElementById(id); }
    function esc(s) { return UI.escapeHtml(s); }
    function key() { return 'ski:route:' + cfg.resort().key; }
    function load() { var p = null; try { p = JSON.parse(localStorage.getItem(key())); } catch (e) {} plan = { ids: p && Array.isArray(p.ids) ? p.ids.filter(function (i) { return stop(cfg.resort(), String(i)); }) : [], easy: !!(p && p.easy), voice: !p || p.voice !== false }; }
    function save() { try { localStorage.setItem(key(), JSON.stringify(plan)); } catch (e) {} }
    function stops() { var R = cfg.resort(); return plan.ids.map(function (i) { return stop(R, i); }); }
    function badge(s) { return s.kind === 'hut' ? '<span class="badge lift">' + UI.icon(s.what.bar ? 'drink' : 'hut') + '</span>' : UI.badge(s.what); }
    function time(s) { var m = Math.max(1, Math.round(s / 60)); return m < 60 ? T('{n} Min.', { n: m }) : T('{h} Std. {m} Min.', { h: Math.floor(m / 60), m: m % 60 }); }

    function open() {
        load(); var R = cfg.resort();
        if (!map) { sheet = Sheet.make($('routeSheet'), { changed: function () { if (map && !map.moved()) fit(); } }); map = SkiMap.mount($('routeMap'), { tilt: true, onMove: function () { sheet.close(); }, reserve: function (H) { return [[0, 0, 170, 110], [-90, 0, 90, 156], [0, H - sheet.height(), 0, 900]]; }, onPick: function (q) { var id = !q ? null : q.lift ? q.lift.id : q.group ? q.group.id : q.hut ? q.hut.id : null; if (id) add(id); } }); }
        map.free(); sheet.fresh(); if (plan.ids.length) sheet.open(); else sheet.close();
        map.set({ resort: R, pick: null }); $('routeFind').value = ''; find(); draw(); requestAnimationFrame(function () { fit(); });
    }
    function fit() { var R = cfg.resort(); if (cur && cur.edges.length) map.show(cur.edges.map(function (e) { return R.N[e.a]; }).concat([R.N[cur.edges[cur.edges.length - 1].b]]), [120, 45, sheet.height() + 30], 900); else map.fit(R.box(R.areas[0][1]), [110, 25, sheet.height() + 20]); }
    function add(id) { if (plan.ids[plan.ids.length - 1] === id) return; if (plan.ids.length >= 20) return; plan.ids.push(id); save(); map.free(); draw(); fit(); }
    function draw() {
        var R = cfg.resort(), s = stops(), here = cfg.here(), n = s.length; cur = n ? compute(R, here, s, plan.easy) : null;
        map.set({ way: cur && cur.edges.length > 1 ? nodes(cur.edges) : null, stops: s.map(function (q, i) { return { x: q.x, y: q.y, n: i + 1 }; }), people: cfg.people() });
        $('routeSum').innerHTML = !n ? '<p class="lead">' + T('Tippe auf der Karte an, was du fahren willst: Lifte, Pisten, Hütten. In deiner Reihenfolge.') + '</p>' :
            cur.bad >= 0 ? '<p class="accmsg err">' + (R.shut && R.shut[(s[cur.bad].what || {}).id] ? T('{n} ist heute als zu gemeldet.', { n: esc(s[cur.bad].name) }) : T('Zu „{n}“ führt von dort kein Weg auf Pisten und Liften.', { n: esc(s[cur.bad].name) })) + '</p>' :
            '<div class="rsum num"><b>' + time(cur.secs) + '</b><span>' + T('{a} km, {b} m bergab, {c}', { a: I18n.num(cur.km, 1), b: UI.thou(cur.drop), c: cur.lifts === 1 ? T('1 Lift') : T('{n} Lifte', { n: cur.lifts }) }) + '</span></div>';
        $('routeStops').innerHTML = s.map(function (q, i) { return '<div class="rstop"><i class="num">' + (i + 1) + '</i>' + badge(q) + '<span><b>' + esc(q.name) + '</b><small>' + (cur.parts[i] ? T('nach {t}', { t: time(cur.parts[i].secs) }) : '') + '</small></span>' + (i ? '<button data-up="' + i + '" aria-label="' + esc(T('Früher')) + '">' + UI.icon('up') + '</button>' : '') + '<button data-off="' + i + '" aria-label="' + esc(T('Entfernen')) + '">' + UI.icon('x') + '</button></div>'; }).join('');
        [['routeEasy', plan.easy], ['routeVoice', plan.voice]].forEach(function (q) { $(q[0]).setAttribute('aria-pressed', q[1] ? 'true' : 'false'); });
        var ok = n && cur.bad < 0; $('routeGo').hidden = !ok; $('routeGo').firstChild.textContent = nav ? T('Route übernehmen') : cfg.live() ? T('Los, führ mich') : T('Skitag mit dieser Route'); $('routeSend').hidden = !ok || !cfg.live(); $('routeEnd').hidden = !nav; $('routeClear').hidden = !n;
    }
    function nodes(ed) { var o = []; ed.forEach(function (x, j) { if (!j || o[o.length - 1] !== x.a) o.push(x.a); o.push(x.b); }); return o; }
    function find() {
        var R = cfg.resort(), q = $('routeFind').value.trim().toLowerCase(); if (!q) { $('routeHits').innerHTML = ''; return; }
        var l = R.groups.filter(function (g) { return g.d !== 'c' && (g.ref || g.name) && g.len > 200; }).filter(function (g) { return g.ref.toLowerCase() === q || q.length > 1 && g.name.toLowerCase().indexOf(q) >= 0; }).map(function (g) { return g.id; })
            .concat(q.length < 2 ? [] : R.lifts.filter(function (x) { return x.kind !== 'carpet' && x.name.toLowerCase().indexOf(q) >= 0; }).map(function (x) { return x.id; }), q.length < 2 ? [] : R.huts.filter(function (x) { return x.name.toLowerCase().indexOf(q) >= 0; }).map(function (x) { return x.id; })).sort(function (a, b) { return (stop(R, b).name.toLowerCase() === q ? 1 : 0) - (stop(R, a).name.toLowerCase() === q ? 1 : 0); }).slice(0, 10);
        $('routeHits').innerHTML = l.map(function (id) { var s = stop(R, id); return '<button class="lrun" data-add="' + id + '">' + badge(s) + '<span><b>' + esc(s.name) + '</b><small>' + (s.kind === 'lift' ? UI.kind(s.what) : s.kind === 'hut' ? T('Hütte') : UI.color(s.what.d) + ', ' + UI.dist(s.what.len)) + '</small></span></button>'; }).join('') || '<div class="empty">' + T('Nichts gefunden.') + '</div>';
    }
    /* c: { resort(), here() -> entry of the network or null, people(), live(), start(stops, easy), send(ids), stop() } */
    function init(c) {
        cfg = c;
        $('v-route').addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return; var d = b.dataset;
            if (d.add) { $('routeFind').value = ''; find(); add(d.add); } else if (d.off) { plan.ids.splice(+d.off, 1); save(); draw(); fit(); } else if (d.up) { var i = +d.up, z = plan.ids[i]; plan.ids[i] = plan.ids[i - 1]; plan.ids[i - 1] = z; save(); draw(); }
            else if (b.id === 'routeEasy') { plan.easy = !plan.easy; save(); draw(); fit(); } else if (b.id === 'routeVoice') { plan.voice = !plan.voice; save(); draw(); if (plan.voice) speak(T('Ansagen sind an')); }
            else if (b.id === 'routeClear') { plan.ids = []; save(); draw(); fit(); } else if (b.id === 'routeGo') { if (plan.voice) speak(T('Route gestartet')); cfg.start(stops(), plan.easy); } else if (b.id === 'routeSend') { cfg.send(plan.ids.map(function (x) { return [x, stop(cfg.resort(), x).name]; }), plan.easy); b.textContent = T('Geschickt'); setTimeout(function () { b.textContent = T('An die Gruppe schicken'); }, 1800); } else if (b.id === 'routeEnd') { cfg.stop(); }
        });
        $('routeFind').addEventListener('input', find);
    }
    /* A route from somebody else: [[id, name]] -> stops, by name if the maps differ */
    function read(list) { var R = cfg.resort(); return !Array.isArray(list) || list.length > 20 ? [] : list.map(function (q) { if (!Array.isArray(q)) return null; var s = stop(R, String(q[0])), n = String(q[1]); if (s && s.name === n) return s; var l = R.lifts.concat(R.huts).filter(function (x) { return x.name === n; })[0] || R.groups.filter(function (g) { return UI.label(g) === n; })[0]; return l ? stop(R, l.id) : null; }).filter(Boolean); }
    function adopt(s, easy) { load(); plan.ids = s.map(function (x) { return x.id; }); plan.easy = !!easy; save(); }

    return { init: init, open: open, compute: compute, edges: edges, stop: stop, guide: guide, word: word, time: time, go: go, update: update, skip: function () { if (nav) next(); }, end: function () { nav = null; said = ''; }, on: function () { return !!nav; }, ahead: ahead, say: say, speak: speak, read: read, adopt: adopt, add: function (id) { load(); plan.ids.push(id); save(); }, count: function () { load(); return plan.ids.length; }, redraw: function () { if (map) { map.relabel(); draw(); } } };
})();
