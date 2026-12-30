/* ============================================================
 * day.js -- a ski day in numbers, and where it is stored
 * ============================================================
 * Counts the way skiers count: only what you ski DOWN is height, the lift is a break.
 * The recorded track runs once more through the tracker; from its states come the sections
 * "lift" and "descent". A descent begins when you leave a lift and ends when you enter the next.
 *
 * Distance: a point counts once you are STEP_M away from the last one. GPS trembles by some metres; adding up every
 * second made the own phone 10 % longer than what the others saw of it. This way 1, 3 and 5 seconds give the same length.
 * Gaps (phone asleep in a browser, no reception): the shortest way over slopes and lifts between the two ends is taken,
 * if there was time for it. That is the least it can have been.
 *
 * Stored on this phone only (localStorage): your own track, and of the others nothing but the
 * numbers that were on the screen anyway (name, height, kilometres).
 *   ski:days            [{ id, resort, start, dur, drop, km, runs, who, best, sl }]
 *                       best: metres of the longest descent, sl: { slope: how often } (slope = number|name, so a new map file changes nothing)
 *   ski:day:<id>        { p: [dt in 0.1 s, dlat, dlon ...], others: [{ name, drop, km, sl }] }
 * ============================================================ */

var Days = (function () {
    'use strict';

    var IDX = 'ski:days', PFX = 'ski:day:', STEP_M = 20, GAP_MS = 40000, VER = 3;
    function read(k) { try { var s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
    function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

    /* Slopes that can be collected: with a number or a name, long enough, no connecting path */
    function named(g) { return g.d !== 'c' && !!(g.ref || g.name) && g.len > 200; }

    /* Adds up while somebody skis; the same code serves the live screen and the page of the day */
    function counter(R) {
        var tr = Tracker.create(R), o = { drop: 0, dist: 0, runs: 0, top: 0, lifts: [], by: { b: 0, r: 0, s: 0 }, slopes: {}, high: -1e9, liftMs: 0, skiMs: 0, restMs: 0, prof: [], list: [], gapMs: 0 };
        var last = null, peak = null, down = 0, inLift = null, ts = topper(), lastProf = 0, sm = null, desc = 0, cr = null, an = null;
        /* One descent: from leaving a lift to the next one */
        function close() { if (cr && desc > 40) { cr.drop = desc; o.list.push(cr); } cr = null; }
        function slope(g, d, c) {                                        // d metres on slope g
            if (o.by[c] !== undefined) o.by[c] += d; var q = o.slopes[g.id] || (o.slopes[g.id] = { g: g, d: 0, n: 0 }); q.d += d;
            var was = cr.d[g.id] || 0, min = Math.min(150, .4 * g.len); cr.d[g.id] = was + d; if (was < min && was + d >= min) { q.n++; cr.g.push(g); }      // crossing a slope is not skiing it
        }
        function begin(t) { if (!cr) cr = { t: t, drop: 0, dist: 0, ms: 0, top: 0, g: [], d: {} }; }
        function board(l, t, up, est) {
            var z = o.lifts[o.lifts.length - 1], end = z && z.q[z.q.length - 1];
            if (z && z.est && !est && z.lift === l && z.up === up && desc < 40 && t - z.t < l.min * 90000 + 60000) { z.est = false; desc = 0; return; }          // the ride we guessed, now we see it
            if (z && !est && !z.est && z.lift === l && z.up === up && desc < 40 && end && t - end[0] < 600000 && t - end[0] < l.min * 60000) { desc = 0; return; }      // lost for a moment, still the same ride
            o.lifts.push({ lift: l, t: t, up: up, q: [], est: est }); if (desc > 40) o.runs++; close(); desc = 0;
        }
        /* Nothing was heard for a while: which way did he take? */
        function bridge(f) {
            var gap = f.t - last.t, q = R.frame.toXY(f.lat, f.lon); if (gap < GAP_MS || gap > 3 * 3600000 || Math.hypot(q.x - last.x, q.y - last.y) < 120) return false;
            var ent = tr.entry(); if (!ent.length) return false;
            var res = Resorts.reach(R, ent, null, true), best = null; R.near(q.x, q.y, 80).slice(0, 4).forEach(function (n) { var t = res.t[n.i] + n.d; if (isFinite(t) && (!best || t < best.t)) best = { t: t, i: n.i }; });
            R.lifts.forEach(function (l) {                               // or he sits in the middle of a lift by now
                if (l.kind === 'carpet' || l === tr.state().lift) return; var c = Tracker.onLine(l, q.x, q.y); if (c.d > 35 || c.s < 30 || c.s > l.len - 30) return;
                [[l.n0, c.s / l.len, true]].concat(l.both ? [[l.n1, 1 - c.s / l.len, false]] : []).forEach(function (z) { var t = res.t[z[0]] + 20 + z[1] * l.min * 60; if (isFinite(t) && (!best || t < best.t)) best = { t: t, i: z[0], l: l, up: z[2], ride: z[1] * l.min * 60000 }; });
            });
            if (!best || best.t * 1000 > gap * 1.3 + 45000) return false; var way = Resorts.trail(res, best.i); if (!way) return false;
            inLift = null; o.gapMs += gap; var t0 = last.t, k = best.t > 0 ? gap / (best.t * 1000) : 1;
            for (var i = 1; i < way.length; i++) {
                var e = res.by[way[i]], A = R.N[way[i - 1]], B = R.N[way[i]], t = t0 + res.t[way[i - 1]] * 1000 * Math.min(1, k), ms = (res.t[way[i]] - res.t[way[i - 1]]) * 1000;
                if (e.by && e.by.lift) { board(e.by, t, way[i] === e.by.n1, true); o.liftMs += ms; continue; }
                if (!e.by) continue; var d = Math.hypot(B.x - A.x, B.y - A.y), dn = A.h - B.h; begin(t); o.dist += d; cr.dist += d; cr.ms += ms; o.skiMs += ms; cr.end = t; if (dn > 0) { o.drop += dn; desc += dn; } if (e.by.grp) slope(e.by.grp, d, e.by.d);
            }
            if (best.l) { board(best.l, f.t - best.ride, best.up, true); inLift = best.l.id; }
            sm = peak = null; an = null; ts.clear(); return true;
        }
        o.tracker = tr;
        o.feed = function (f) {
            if (last && f.t - last.t >= GAP_MS && bridge(f)) last = null;
            var before = tr.state().t, s = tr.feed(f); if (s.t === before) return s;
            var h = s.h, dt = last ? Math.min(20000, s.t - last.t) : 0;
            if (h === null) return s;
            sm = sm === null || s.mode === 'lift' ? h : sm + (h - sm) * .5;                          // steps between neighbouring slopes are no height
            o.high = Math.max(o.high, sm);
            if (s.mode === 'lift') {
                if (inLift !== s.lift.id) { inLift = s.lift.id; board(s.lift, s.t, s.up); }
                var lr = o.lifts[o.lifts.length - 1].q, lz = lr[lr.length - 1]; if (typeof s.s === 'number' && (!lz || s.t - lz[0] >= 3000)) lr.push([s.t, s.s]);      // when at which metre of the lift: who sat next to whom (js/crew.js)
                peak = null; an = null; o.liftMs += dt;
            } else {
                if (inLift) { inLift = null; peak = sm; }
                if (peak === null) peak = sm;
                if (sm > peak + 8) peak = sm; else if (sm < peak - 3) { o.drop += peak - sm; desc += peak - sm; peak = sm; }
                if (s.mode === 'stand') o.restMs += dt;
                else if (last) {
                    o.skiMs += dt; begin(last.t); cr.ms += dt; cr.end = s.t; if (!an) an = { t: last.t, x: last.x, y: last.y };
                    var d = Math.hypot(s.x - an.x, s.y - an.y); if (d >= STEP_M) { if (d < 45 * Math.max(1, Math.min(20, (s.t - an.t) / 1000))) { o.dist += d; cr.dist += d; if (s.run) slope(s.run.grp, d, s.run.d); } an = { t: s.t, x: s.x, y: s.y }; }
                }
            }
            if (s.mode === 'lift') ts.clear(); else { var m = ts.feed({ t: s.t, x: s.x, y: s.y, h: h, v: typeof f.speed === 'number' && f.speed >= 0 ? f.speed : null, acc: f.acc || 0 }); if (m > o.top) o.top = m; if (cr && m > cr.top) cr.top = m; }
            if (s.t - lastProf > 8000) { lastProf = s.t; o.prof.push({ t: s.t, h: sm, up: s.mode === 'lift', lat: s.lat, lon: s.lon, lift: s.lift, run: s.run }); }
            last = { t: s.t, x: s.x, y: s.y };
            return s;
        };
        o.descents = function () { return o.list.concat(cr && desc > 40 ? [Object.assign({}, cr, { drop: desc })] : []); };
        o.sl = function () { var r = {}; Object.keys(o.slopes).forEach(function (k) { var q = o.slopes[k]; if (q.n && named(q.g)) r[q.g.key] = q.n; }); return r; };
        o.count = function () { return o.runs + (desc > 40 ? 1 : 0); };
        return o;
    }
    /* ---- Top speed. GPS now and then runs away for some seconds and reports 120 km/h with it. A record counts if
         - it was held for three seconds,
         - the way covered fits to it (or it is worked out from the way, over eight seconds, if the phone gives no speed),
         - nothing jumped six seconds before and after: nobody speeds up by more than 5 m/s in a second,
         - the slope allows it: the height lost since then has to be enough for the speed (energy, 15 m to spare).
       Judged six seconds later, because a glitch shows when the position jumps back. ---- */
    function topper() {
        var b = [], SURE = 6000, KEEP = 40000;
        function clear() { b = []; }
        function feed(p) {
            var l = b[b.length - 1]; if (l && p.t - l.t > 15000) { b = []; l = null; }
            if (l && (p.v === null || p.t - l.t > 4000) && p.t - l.t < 3900) return 0;            // from positions alone: every four seconds
            var dt = l ? (p.t - l.t) / 1000 : 0, d = l ? Math.hypot(p.x - l.x, p.y - l.y) : 0; p.own = p.v !== null && dt <= 4; p.s = p.own ? p.v : dt ? d / dt : p.v || 0;
            p.bad = p.acc > 25 || p.s > 45 || !!l && (d > (Math.max(p.s, l.s) + 4) * dt + 12 || p.s - l.s > (p.own ? 5 : 2) * dt + 2.5 || l.s - p.s > (p.own ? 9 : 5) * dt + 4);
            b.push(p); while (p.t - b[0].t > KEEP + SURE) b.shift();
            var e = b.length - 1; while (e >= 0 && p.t - b[e].t < SURE) e--; if (e < 2) return 0; if (b[e].seen) return 0; b[e].seen = true;
            var z = b[e], a = e, own = true; while (a > 0 && (z.t - b[a].t < (own ? 3000 : 7500) || own && e - a < 2)) { own = own && b[a].own; a--; } var A = b[a], T = (z.t - A.t) / 1000; if (T < (own ? 2.9 : 7.4) || T > 14) return 0;
            var way = Math.hypot(z.x - A.x, z.y - A.y) / T, v = way; if (own) { v = 0; for (var i = a; i <= e; i++) v += b[i].s / (e - a + 1); if (way < .7 * v - 2) return 0; }
            else { var y0 = Math.max(0, a - 1), y1 = Math.min(b.length - 1, e + 1), Y = b[y0], X = b[y1]; v = Math.min(v, 1.2 * Math.hypot(X.x - Y.x, X.y - Y.y) / ((X.t - Y.t) / 1000)); }      // there and back again is no speed
            for (var k = 0; k < b.length; k++) { var q = b[k]; if (q.bad && q.t > A.t - SURE && q.t < z.t + SURE) return 0; if (k < a && z.t - q.t < KEEP && v * v > q.s * q.s + 19.62 * (Math.max(0, q.h - (A.h + z.h) / 2) + 15)) return 0; }
            return v;
        }
        return { feed: feed, clear: clear };
    }
    function analyse(R, pts) { var c = counter(R); pts.forEach(function (p) { c.feed(p); }); return c; }

    /* The day without the way there and home: from the first to the last moment on slopes and lifts */
    function trim(R, pts) {
        function on(p) { var q = R.frame.toXY(p.lat, p.lon), b = R.box(); return q.x > b.x0 - 300 && q.x < b.x1 + 300 && q.y > b.y0 - 300 && q.y < b.y1 + 300 && R.near(q.x, q.y, 150).length > 0; }
        var a = 0, z = pts.length - 1; while (a < z && !on(pts[a])) a++; while (z > a && !on(pts[z])) z--; return z - a < 20 ? pts : pts.slice(a, z + 1);
    }
    /* ---- What the others missed: every phone passes on its own way once more, in pieces of five minutes. Reception on a
       mountain comes and goes, and whoever was in a dead spot asks for the pieces he lacks (js/app.js) ---- */
    var SLOT = 300000;
    function piece(pts, k) {                                             // -> { s: start, p: packed } of slot k, 0 if there is nothing
        var l = [], z = 0; pts.forEach(function (p) { if (p.t >= k * SLOT && p.t < (k + 1) * SLOT && p.t - z >= 4500) { l.push(p); z = p.t; } }); return l.length ? { s: l[0].t, p: pack(l) } : 0;
    }
    function unpiece(h, k) {                                             // what came over the air: checked, or null
        if (h === 0) return []; if (!h || typeof h.s !== 'number' || !Array.isArray(h.p) || !h.p.length || h.p.length % 3 || h.p.length > 240 || !h.p.every(function (v) { return typeof v === 'number' && isFinite(v); })) return null;
        var l = unpack(h.s, h.p); return l.every(function (p, i) { return p.t >= k * SLOT - 1000 && p.t < (k + 1) * SLOT + 1000 && Math.abs(p.lat) < 90 && Math.abs(p.lon) < 180 && (!i || p.t > l[i - 1].t); }) ? l : null;
    }
    /* live: points as they came in, slots: { k: points } -> the whole way */
    function whole(live, slots) {
        var o = live.filter(function (p) { var s = slots[Math.floor(p.t / SLOT)]; return !s || !s.length; }); Object.keys(slots).forEach(function (k) { o = o.concat(slots[k]); });
        o.sort(function (a, b) { return a.t - b.t; }); return o.filter(function (p, i) { return !i || p.t > o[i - 1].t; });
    }
    /* His own phone counts every second, ours what arrived. His top speed is the better one, as long as his way does not speak against it (older versions).
       sum: [drop, dist, runs, top * 10] as he sent it */
    function settle(c, sum) { if (sum) { c.drop = Math.max(c.drop, sum[0]); c.dist = Math.max(c.dist, sum[1]); var v = sum[3] / 10; c.top = c.top > 3 && c.dist > .8 * sum[1] ? Math.min(v, c.top * 1.3) : v; } return c; }
    function thin(pts, ms) { var z = 0; return pts.filter(function (p) { if (p.t - z < ms) return false; z = p.t; return true; }); }

    function other(name, c) { return { name: name, drop: Math.round(c.drop), km: Math.round(c.dist / 100) / 10, sl: c.sl() }; }

    /* ---- Storage ---- */
    function pack(pts) { var out = [], t = pts[0].t, la = 0, lo = 0; pts.forEach(function (p) { var a = Math.round(p.lat * 1e5), b = Math.round(p.lon * 1e5); out.push(Math.round((p.t - t) / 100), a - la, b - lo); t = p.t; la = a; lo = b; }); return out; }
    function unpack(start, a) { var out = [], t = start, la = 0, lo = 0; for (var i = 0; i < a.length; i += 3) { t += a[i] * 100; la += a[i + 1]; lo += a[i + 2]; out.push({ t: t, lat: la / 1e5, lon: lo / 1e5 }); } return out; }
    function list() { return (read(IDX) || []).slice().sort(function (a, b) { return b.start - a.start; }); }
    function make(o) {                                              // o: { resort, pts, c: counter, others }
        return { v: VER, id: 'd' + Date.now().toString(36), resort: o.resort, start: o.pts[0].t, dur: o.pts[o.pts.length - 1].t - o.pts[0].t, drop: Math.round(o.c.drop), km: Math.round(o.c.dist / 100) / 10, runs: o.c.count(), top: Math.round(o.c.top * 10) / 10, who: (o.others || []).length + 1, best: Math.round(o.c.descents().reduce(function (m, q) { return Math.max(m, q.drop); }, 0)), sl: o.c.sl(), p: pack(o.pts), others: o.others || [] };
    }
    function put(k, v) { while (!write(k, v)) if (!makeRoom(k)) return false; return true; }
    /* Memory full: the oldest track that is safe in the account goes, it can be fetched again */
    function makeRoom(not) { if (typeof Account === 'undefined') return false; var l = list().filter(function (d) { return PFX + d.id !== not && Account.safe(d.id) && read(PFX + d.id); }), d = l[l.length - 1]; if (!d) return false; try { localStorage.removeItem(PFX + d.id); } catch (e) {} return true; }
    /* Days from the account that this phone does not know: only the numbers, the track comes when it is opened */
    function merge(l) { var mine = read(IDX) || [], have = {}; mine.forEach(function (d) { have[d.id] = 1; }); l = l.filter(function (d) { return !have[d.id]; }); if (l.length) write(IDX, mine.concat(l)); }
    function body(id, p) { put(PFX + id, { p: p, others: [] }); }
    function save(d) {
        if (!put(PFX + d.id, { p: d.p, others: d.others, aw: d.aw, lw: d.lw })) return false;
        var l = read(IDX) || [], e = {}; ['id', 'resort', 'start', 'dur', 'drop', 'km', 'runs', 'top', 'who', 'best', 'sl', 'mate', 'v'].forEach(function (k) { e[k] = d[k]; }); l.push(e);
        if (!write(IDX, l)) { try { localStorage.removeItem(PFX + d.id); } catch (x) {} return false; }
        return true;
    }
    function get(id) { var e = list().filter(function (x) { return x.id === id; })[0], b = e && read(PFX + id); if (!b) return null; e.p = b.p; e.others = b.others || []; e.aw = b.aw || []; e.lw = b.lw || null; return e; }
    /* Days from before slopes were counted: work it out once from the track, if it is on this phone */
    /* The ways of the others, for the replay: only of the last five days, they take room */
    var TRK = 'ski:trk:', TRK_DAYS = 5;
    function saveTracks(id, l) {                                          // l: [{ name, pts }]
        var o = l.filter(function (x) { return x.pts.length > 5; }).map(function (x) { var l = thin(x.pts, 9000); return { n: x.name, s: l[0].t, p: pack(l) }; }), keep = list().slice(0, TRK_DAYS).map(function (d) { return TRK + d.id; });
        try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(TRK) === 0 && keep.indexOf(k) < 0) localStorage.removeItem(k); }); } catch (e) {}
        if (o.length) write(TRK + id, o);
    }
    function tracks(id) { return (read(TRK + id) || []).map(function (x) { return { name: x.n, pts: unpack(x.s, x.p) }; }); }
    function known() {
        var l = read(IDX) || [], ch = false;
        l.forEach(function (d) {
            if (d.v >= VER && d.sl || !Resorts.has(d.resort)) return; var b = read(PFX + d.id); if (!b) return; var R = Resorts.get(d.resort), c = analyse(R, unpack(d.start, b.p)), n = make({ resort: d.resort, pts: unpack(d.start, b.p), c: c });
            if (!(d.top <= n.top * 1.25)) d.top = n.top;                 // a glitch, not a record
            ['drop', 'km', 'runs', 'best', 'sl', 'v'].forEach(function (k) { d[k] = n[k]; }); ch = true;
            // the others of the last days: count them again too, and who sat in the lift with whom
            var tk = tracks(d.id); if (!tk.length) return; var ppl = tk.map(function (x) { return { name: x.name, me: false, c: analyse(R, x.pts) }; });
            b.others = (b.others || []).map(function (o) { var x = ppl.filter(function (q) { return q.name === o.name; })[0]; if (!x) return o; var z = other(o.name, x.c); return { name: o.name, drop: Math.max(o.drop, z.drop), km: Math.max(o.km, z.km), sl: z.sl }; });
            b.lw = Crew.lifts([{ name: '', me: true, c: c }].concat(ppl)); d.mate = {}; b.lw.pairs.forEach(function (q) { if (q.me) d.mate[q.b] = q.n; }); write(PFX + d.id, b);
        });
        if (ch) write(IDX, l); return list();
    }
    function remove(id) { try { localStorage.removeItem(PFX + id); localStorage.removeItem(TRK + id); } catch (e) {} write(IDX, (read(IDX) || []).filter(function (x) { return x.id !== id; })); }

    /* Draft against an empty battery: cold phones die without warning */
    function draft(resort, pts) { if (pts.length > 40) write('ski:draft', { resort: resort, start: pts[0].t, p: pack(pts) }); }
    function takeDraft() { var d = read('ski:draft'); try { localStorage.removeItem('ski:draft'); } catch (e) {} return d ? { resort: d.resort, pts: unpack(d.start, d.p) } : null; }
    function dropDraft() { try { localStorage.removeItem('ski:draft'); } catch (e) {} }

    return { get SLOT() { return SLOT; }, _slot: function (ms) { SLOT = ms; }, _topper: topper, piece: piece, unpiece: unpiece, whole: whole, settle: settle, pack: pack, saveTracks: saveTracks, tracks: tracks, named: named, trim: trim, other: other, known: known, counter: counter, analyse: analyse, make: make, save: save, list: list, get: get, remove: remove, merge: merge, body: body, points: function (d) { return unpack(d.start, d.p); }, draft: draft, takeDraft: takeDraft, dropDraft: dropDraft };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Days;
