/* ============================================================
 * day.js -- a ski day in numbers, and where it is stored
 * ============================================================
 * Counts the way skiers count: only what you ski DOWN is height, the lift is a break.
 * The recorded track runs once more through the tracker; from its states come the sections
 * "lift" and "descent". A descent begins when you leave a lift and ends when you enter the next.
 *
 * Stored on this phone only (localStorage): your own track, and of the others nothing but the
 * numbers that were on the screen anyway (name, height, kilometres).
 *   ski:days            [{ id, resort, start, dur, drop, km, runs, who, best, sl }]
 *                       best: metres of the longest descent, sl: { slope: how often } (slope = number|name, so a new map file changes nothing)
 *   ski:day:<id>        { p: [dt in 0.1 s, dlat, dlon ...], others: [{ name, drop, km, sl }] }
 * ============================================================ */

var Days = (function () {
    'use strict';

    var IDX = 'ski:days', PFX = 'ski:day:';
    function read(k) { try { var s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
    function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

    /* Slopes that can be collected: with a number or a name, long enough, no connecting path */
    function named(g) { return g.d !== 'c' && !!(g.ref || g.name) && g.len > 200; }

    /* Adds up while somebody skis; the same code serves the live screen and the page of the day */
    function counter(R) {
        var tr = Tracker.create(R), o = { drop: 0, dist: 0, runs: 0, top: 0, lifts: [], by: { b: 0, r: 0, s: 0 }, slopes: {}, high: -1e9, liftMs: 0, skiMs: 0, restMs: 0, prof: [], list: [] };
        var last = null, peak = null, down = 0, inLift = null, vs = [], lastProf = 0, sm = null, desc = 0, cr = null;
        /* One descent: from leaving a lift to the next one */
        function close() { if (cr && desc > 40) { cr.drop = desc; o.list.push(cr); } cr = null; }
        o.tracker = tr;
        o.feed = function (f) {
            var before = tr.state().t, s = tr.feed(f); if (s.t === before) return s;
            var h = s.h, dt = last ? Math.min(20000, s.t - last.t) : 0;
            if (h === null) return s;
            sm = sm === null || s.mode === 'lift' ? h : sm + (h - sm) * .5;                          // steps between neighbouring slopes are no height
            o.high = Math.max(o.high, sm);
            if (s.mode === 'lift') {
                if (inLift !== s.lift.id) { inLift = s.lift.id; o.lifts.push({ lift: s.lift, t: s.t, up: s.up, q: [] }); if (desc > 40) o.runs++; close(); desc = 0; }
                var lr = o.lifts[o.lifts.length - 1].q, lz = lr[lr.length - 1]; if (typeof s.s === 'number' && (!lz || s.t - lz[0] >= 3000)) lr.push([s.t, s.s]);      // when at which metre of the lift: who sat next to whom (js/crew.js)
                peak = null; o.liftMs += dt;
            } else {
                if (inLift) { inLift = null; peak = sm; }
                if (peak === null) peak = sm;
                if (sm > peak + 8) peak = sm; else if (sm < peak - 3) { o.drop += peak - sm; desc += peak - sm; peak = sm; }
                if (s.mode === 'stand') o.restMs += dt;
                else if (last) {
                    o.skiMs += dt; if (!cr) cr = { t: last.t, drop: 0, dist: 0, ms: 0, top: 0, g: [], d: {} }; cr.ms += dt; cr.end = s.t; var d = Math.hypot(s.x - last.x, s.y - last.y); if (d < 45 * Math.max(1, dt / 1000)) { o.dist += d; cr.dist += d; if (s.run) { var c = s.run.d; if (o.by[c] !== undefined) o.by[c] += d; var g = s.run.grp, q = o.slopes[g.id] || (o.slopes[g.id] = { g: g, d: 0, n: 0 }); q.d += d;
                        var was = cr.d[g.id] || 0, min = Math.min(150, .4 * g.len); cr.d[g.id] = was + d; if (was < min && was + d >= min) { q.n++; cr.g.push(g); } } }      // crossing a slope is not skiing it
                    vs.push(s.speed); if (vs.length > 5) vs.shift(); var m = vs.slice().sort(function (a, b) { return a - b; })[vs.length >> 1]; if (vs.length > 3 && m < 45) { o.top = Math.max(o.top, m); cr.top = Math.max(cr.top, m); }    // median of five: one bad fix makes no record
                }
            }
            if (s.t - lastProf > 8000) { lastProf = s.t; o.prof.push({ t: s.t, h: sm, up: s.mode === 'lift', lat: s.lat, lon: s.lon, lift: s.lift, run: s.run }); }
            last = { t: s.t, x: s.x, y: s.y };
            return s;
        };
        o.descents = function () { return o.list.concat(cr && desc > 40 ? [Object.assign({}, cr, { drop: desc })] : []); };
        o.sl = function () { var r = {}; Object.keys(o.slopes).forEach(function (k) { var q = o.slopes[k]; if (q.n && named(q.g)) r[q.g.key] = q.n; }); return r; };
        o.count = function () { return o.runs + (desc > 40 ? 1 : 0); };
        return o;
    }
    function analyse(R, pts) { var c = counter(R); pts.forEach(function (p) { c.feed(p); }); return c; }

    /* The day without the way there and home: from the first to the last moment on slopes and lifts */
    function trim(R, pts) {
        function on(p) { var q = R.frame.toXY(p.lat, p.lon), b = R.box(); return q.x > b.x0 - 300 && q.x < b.x1 + 300 && q.y > b.y0 - 300 && q.y < b.y1 + 300 && R.near(q.x, q.y, 150).length > 0; }
        var a = 0, z = pts.length - 1; while (a < z && !on(pts[a])) a++; while (z > a && !on(pts[z])) z--; return z - a < 20 ? pts : pts.slice(a, z + 1);
    }
    function other(name, c) { return { name: name, drop: Math.round(c.drop), km: Math.round(c.dist / 100) / 10, sl: c.sl() }; }

    /* ---- Storage ---- */
    function pack(pts) { var out = [], t = pts[0].t, la = 0, lo = 0; pts.forEach(function (p) { var a = Math.round(p.lat * 1e5), b = Math.round(p.lon * 1e5); out.push(Math.round((p.t - t) / 100), a - la, b - lo); t = p.t; la = a; lo = b; }); return out; }
    function unpack(start, a) { var out = [], t = start, la = 0, lo = 0; for (var i = 0; i < a.length; i += 3) { t += a[i] * 100; la += a[i + 1]; lo += a[i + 2]; out.push({ t: t, lat: la / 1e5, lon: lo / 1e5 }); } return out; }
    function list() { return (read(IDX) || []).slice().sort(function (a, b) { return b.start - a.start; }); }
    function make(o) {                                              // o: { resort, pts, c: counter, others }
        return { id: 'd' + Date.now().toString(36), resort: o.resort, start: o.pts[0].t, dur: o.pts[o.pts.length - 1].t - o.pts[0].t, drop: Math.round(o.c.drop), km: Math.round(o.c.dist / 100) / 10, runs: o.c.count(), top: Math.round(o.c.top * 10) / 10, who: (o.others || []).length + 1, best: Math.round(o.c.descents().reduce(function (m, q) { return Math.max(m, q.drop); }, 0)), sl: o.c.sl(), p: pack(o.pts), others: o.others || [] };
    }
    function put(k, v) { while (!write(k, v)) if (!makeRoom(k)) return false; return true; }
    /* Memory full: the oldest track that is safe in the account goes, it can be fetched again */
    function makeRoom(not) { if (typeof Account === 'undefined') return false; var l = list().filter(function (d) { return PFX + d.id !== not && Account.safe(d.id) && read(PFX + d.id); }), d = l[l.length - 1]; if (!d) return false; try { localStorage.removeItem(PFX + d.id); } catch (e) {} return true; }
    /* Days from the account that this phone does not know: only the numbers, the track comes when it is opened */
    function merge(l) { var mine = read(IDX) || [], have = {}; mine.forEach(function (d) { have[d.id] = 1; }); l = l.filter(function (d) { return !have[d.id]; }); if (l.length) write(IDX, mine.concat(l)); }
    function body(id, p) { put(PFX + id, { p: p, others: [] }); }
    function save(d) {
        if (!put(PFX + d.id, { p: d.p, others: d.others, aw: d.aw, lw: d.lw })) return false;
        var l = read(IDX) || [], e = {}; ['id', 'resort', 'start', 'dur', 'drop', 'km', 'runs', 'top', 'who', 'best', 'sl', 'mate'].forEach(function (k) { e[k] = d[k]; }); l.push(e);
        if (!write(IDX, l)) { try { localStorage.removeItem(PFX + d.id); } catch (x) {} return false; }
        return true;
    }
    function get(id) { var e = list().filter(function (x) { return x.id === id; })[0], b = e && read(PFX + id); if (!b) return null; e.p = b.p; e.others = b.others || []; e.aw = b.aw || []; e.lw = b.lw || null; return e; }
    /* Days from before slopes were counted: work it out once from the track, if it is on this phone */
    /* The ways of the others, for the replay: only of the last five days, they take room */
    var TRK = 'ski:trk:', TRK_DAYS = 5;
    function saveTracks(id, l) {                                          // l: [{ name, pts }]
        var o = l.filter(function (x) { return x.pts.length > 5; }).map(function (x) { return { n: x.name, s: x.pts[0].t, p: pack(x.pts) }; }), keep = list().slice(0, TRK_DAYS).map(function (d) { return TRK + d.id; });
        try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(TRK) === 0 && keep.indexOf(k) < 0) localStorage.removeItem(k); }); } catch (e) {}
        if (o.length) write(TRK + id, o);
    }
    function tracks(id) { return (read(TRK + id) || []).map(function (x) { return { name: x.n, pts: unpack(x.s, x.p) }; }); }
    function known() {
        var l = read(IDX) || [], ch = false;
        l.forEach(function (d) { if (d.sl || !Resorts.has(d.resort)) return; var b = read(PFX + d.id); if (!b) return; var R = Resorts.get(d.resort), c = analyse(R, unpack(d.start, b.p)); d.sl = c.sl(); d.best = Math.round(c.descents().reduce(function (m, q) { return Math.max(m, q.drop); }, 0)); ch = true; });
        if (ch) write(IDX, l); return list();
    }
    function remove(id) { try { localStorage.removeItem(PFX + id); localStorage.removeItem(TRK + id); } catch (e) {} write(IDX, (read(IDX) || []).filter(function (x) { return x.id !== id; })); }

    /* Draft against an empty battery: cold phones die without warning */
    function draft(resort, pts) { if (pts.length > 40) write('ski:draft', { resort: resort, start: pts[0].t, p: pack(pts) }); }
    function takeDraft() { var d = read('ski:draft'); try { localStorage.removeItem('ski:draft'); } catch (e) {} return d ? { resort: d.resort, pts: unpack(d.start, d.p) } : null; }
    function dropDraft() { try { localStorage.removeItem('ski:draft'); } catch (e) {} }

    return { pack: pack, saveTracks: saveTracks, tracks: tracks, named: named, trim: trim, other: other, known: known, counter: counter, analyse: analyse, make: make, save: save, list: list, get: get, remove: remove, merge: merge, body: body, points: function (d) { return unpack(d.start, d.p); }, draft: draft, takeDraft: takeDraft, dropDraft: dropDraft };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Days;
