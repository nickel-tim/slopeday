/* ============================================================
 * tracker.js -- where on the mountain is somebody?
 * ============================================================
 * Turns GPS positions into "in the Hahnenkammbahn, 310 m to go" or "on slope 33".
 * Every phone does this for everybody in the group; only positions go over the air.
 *
 *   mode  'lift'   sits in a lift: moves along its line, at its pace, upwards (or down in a cabin)
 *         'run'    skis on a slope
 *         'stand'  has hardly moved for 25 seconds
 *         'off'    moves, but neither slope nor lift is near
 *
 * GPS heights jump by tens of metres. As long as somebody is on a slope or a lift the height
 * comes from the map; elsewhere from a coarse height grid, and only then from GPS.
 * ============================================================ */

var Tracker = (function () {
    'use strict';

    var RUN_M = 55, LIFT_M = 38, KEEP_M = 14, STILL_S = 25, STILL_M = 14, LIFT_S = 22;

    /* Nearest point on a line -> { d, s, h } */
    function onLine(l, x, y) {
        var best = null, p = l.pts;
        for (var i = 1; i < p.length; i++) {
            var a = p[i - 1], b = p[i], vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy, t = L ? Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / L)) : 0;
            var d = Math.hypot(x - a.x - t * vx, y - a.y - t * vy);
            if (!best || d < best.d) best = { d: d, s: a.s + t * (b.s - a.s), h: a.h + t * (b.h - a.h) };
        }
        return best;
    }
    var NOLIFT = { carpet: 1 };                      // a conveyor is as slow as a queue: not worth guessing
    function boxes(R) {
        if (R._bx) return R._bx;
        function bx(l) { var o = { l: l, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 }; l.pts.forEach(function (p) { o.x0 = Math.min(o.x0, p.x); o.x1 = Math.max(o.x1, p.x); o.y0 = Math.min(o.y0, p.y); o.y1 = Math.max(o.y1, p.y); }); return o; }
        return (R._bx = { lifts: R.lifts.filter(function (l) { return !NOLIFT[l.kind]; }).map(bx), runs: R.runs.map(bx) });
    }
    function near(list, x, y, r) {
        var out = [];
        list.forEach(function (o) {
            if (x < o.x0 - r || x > o.x1 + r || y < o.y0 - r || y > o.y1 + r) return;
            var q = onLine(o.l, x, y); if (q.d <= r) { q.l = o.l; out.push(q); }
        });
        return out.sort(function (a, b) { return a.d - b.d; });
    }

    function create(R) {
        var bx = boxes(R), hist = [], st = { mode: 'off', lift: null, run: null, h: null, speed: 0, t: null, x: null, y: null }, run = null, lift = null, out = 0;

        /* f: { lat, lon, t, speed|null, ele|null } -> state */
        function feed(f) {
            var q = R.frame.toXY(f.lat, f.lon), x = q.x, y = q.y, last = hist[hist.length - 1];
            if (last && f.t <= last.t) return st;
            if (last && f.t - last.t > 120000) { hist = []; lift = run = null; last = null; }
            var L = near(bx.lifts, x, y, 60), pos = {};
            L.forEach(function (c) { pos[c.l.id] = c; });
            hist.push({ t: f.t, x: x, y: y, L: pos });
            while (hist.length > 2 && f.t - hist[0].t > 60000) hist.shift();
            // speed: what GPS says, otherwise from the last seconds
            var i = hist.length - 1; while (i > 0 && f.t - hist[i].t < 4000) i--;
            var dt = (f.t - hist[i].t) / 1000, v = f.speed !== null && f.speed !== undefined && f.speed >= 0 ? f.speed : dt > 0 ? Math.hypot(x - hist[i].x, y - hist[i].y) / dt : 0;
            var rs = near(bx.runs, x, y, RUN_M), r = rs[0] || null;
            if (r && run) { var k = rs.filter(function (c) { return c.l.grp === run.grp; })[0]; if (k && k.d < r.d + KEEP_M) r = k; }

            // Lift: keep the one you sit in until its end, otherwise look for a steady movement along a line
            if (lift) {
                var c = pos[lift.l.id], up = lift.up;
                if (c && c.d <= 55) out = 0; else if (!out) out = f.t;
                if (out && f.t - out >= 4000 || (c && (up ? c.s > lift.l.len - 12 : c.s < 12)) || (c && v > 13 && r && r.d < 25)) { if (lift.moved) st.done = lift.l; lift = null; out = 0; }
                else if (c) { if (Math.abs(c.s - lift.s) > 1) lift.moved = true; if (up ? c.s < lift.s - 60 : c.s > lift.s + 60) lift = null; else lift.s = c.s; }
            }
            if (!lift) {
                var j = hist.length - 1; while (j > 0 && f.t - hist[j].t < LIFT_S * 1000) j--;
                var back = hist[j], span = (f.t - back.t) / 1000, best = null;
                if (span >= LIFT_S - 3) L.forEach(function (c) {
                    var b = back.L[c.l.id]; if (!b || c.d > LIFT_M || b.d > LIFT_M) return;
                    var pace = c.l.len / (c.l.min * 60), w = (c.s - b.s) / span, mid = hist[(j + hist.length - 1) >> 1].L[c.l.id];
                    if (!mid || mid.d > LIFT_M) return;
                    var m = (mid.s - b.s) / Math.max(1, (hist[(j + hist.length - 1) >> 1].t - back.t) / 1000);
                    var isUp = w > 0.45 * pace && w < 1.9 * pace && m > 0.3 * pace;
                    var isDown = c.l.both && w < -0.6 * pace && w > -1.5 * pace && m < -0.4 * pace && c.d < 22 && (!r || r.d > 40);
                    if ((isUp || isDown) && (!best || c.d + b.d < best.k)) best = { l: c.l, s: c.s, up: isUp, k: c.d + b.d, since: back.t };
                });
                if (best) { lift = best; run = null; }
            }

            var i2 = hist.length - 1, far = 0; for (var n = hist.length - 1; n >= 0 && (f.t - hist[n].t <= STILL_S * 1000 || f.t - hist[i2].t < (STILL_S - 6) * 1000); n--) {      // reports can be a minute apart
                 far = Math.max(far, Math.hypot(hist[n].x - x, hist[n].y - y)); i2 = n; }
            var still = far < STILL_M && f.t - hist[i2].t >= (STILL_S - 6) * 1000;

            st.t = f.t; st.x = x; st.y = y; st.lat = f.lat; st.lon = f.lon; st.speed = v; st.s = null;
            if (lift) {
                var c2 = onLine(lift.l, x, y); st.mode = 'lift'; st.lift = lift.l; st.up = lift.up; st.run = null; st.h = c2.h; st.s = c2.s;
                st.part = lift.up ? c2.s / lift.l.len : 1 - c2.s / lift.l.len; st.left = Math.max(0, (1 - st.part) * lift.l.min * 60);
            } else {
                st.lift = null; st.up = null;
                if (r) { run = r.l; st.run = r.l; st.h = r.h; st.s = r.s; st.mode = still ? 'stand' : 'run'; }
                else {
                    run = null; st.run = null; var g = R.height(f.lat, f.lon);
                    st.h = L[0] && L[0].d < 25 ? L[0].h : g !== null ? g : f.ele !== undefined ? f.ele : null; st.mode = still ? 'stand' : 'off';
                }
            }
            if (st.mode === 'stand') st.speed = 0;
            return st;
        }

        /* Where the network is entered from here: [[node, seconds]] */
        function entry() {
            if (st.x === null) return [];
            if (st.mode === 'lift') return [[st.up ? st.lift.n1 : st.lift.n0, st.left]];
            if (st.run) {                                   // the next points of the slope below, both as good as here
                var n = st.run.nodes.filter(function (q) { return q.s >= st.s - 5; }).slice(0, 2), a = st.run.nodes.filter(function (q) { return q.s < st.s - 5; }).slice(-1);
                return n.map(function (q) { return [q.i, Math.max(0, q.s - st.s) / 7]; }).concat(a.map(function (q) { return [q.i, (st.s - q.s) / 0.8]; })).concat(R.near(st.x, st.y, 30).map(function (q) { return [q.i, q.d / 1.1]; }));
            }
            var c = R.near(st.x, st.y, 120); if (!c.length) c = R.near(st.x, st.y, 500).slice(0, 6);
            return c.slice(0, 12).map(function (q) { return [q.i, q.d / 1.1 + Math.max(0, R.N[q.i].h - (st.h || R.N[q.i].h)) * 6]; });
        }
        return { feed: feed, state: function () { return st; }, entry: entry };
    }

    return { create: create, onLine: onLine };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Tracker;
