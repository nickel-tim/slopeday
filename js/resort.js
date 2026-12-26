/* ============================================================
 * resort.js -- a ski resort: slopes, lifts, huts and the way between them
 * ============================================================
 * The map files (maps/<key>.js) call Resorts.add(). Resorts.get(key) unpacks one:
 *
 *   lifts [{ id, kind, name, ref, min, area, both, pts, len, h0, h1 }]     pts run uphill
 *   runs  [{ id, d, name, ref, area, pts, len, grp }]                      pts run downhill
 *   groups[{ id, d, name, ref, area, runs, len, top, low }]                pieces of the same slope
 *   huts, peaks, places, plus relief, contour lines and roads for the drawing
 *
 * d: b blue, r red, s black, f ski route, c connection. A point has x, y (metres, east and north),
 * lat, lon, h (metres above sea level) and s (metres from the start of its line).
 *
 * All slopes and lifts together form a network (graph). reach() computes how long somebody needs
 * from where he is to every place on the mountain, way() turns the result into "33, Walde, 37".
 * The times are estimates: relaxed skiing, a short queue at every lift.
 * ============================================================ */

var Resorts = (function () {
    'use strict';

    var raw = {}, cache = {}, order = [];
    var SPEED = { b: 6.5, r: 7.5, s: 5.5, f: 4, c: 3.5 };        // m/s on average, short breaks included
    var QUEUE_S = 80, STEP = 40, LINK = 45, WALK = 1.1;

    function add(key, d) { raw[key] = d; order.push(key); }
    function list() { return order.map(function (k) { return { key: k, name: raw[k].name, sub: raw[k].sub }; }); }
    function has(key) { return !!raw[key]; }
    /* The resort a position lies in */
    function at(lat, lon) { return order.filter(function (k) { var v = raw[k].view; return lat > v[0] && lat < v[2] && lon > v[1] && lon < v[3]; })[0] || null; }

    function unzip(a, high) {
        var out = [], la = 0, lo = 0, h = 0, st = high ? 3 : 2;
        for (var i = 0; i < a.length; i += st) { la += a[i]; lo += a[i + 1]; if (high) h += a[i + 2]; out.push({ lat: la / 1e5, lon: lo / 1e5, h: high ? h : null }); }
        return out;
    }

    function get(key) {
        if (cache[key]) return cache[key];
        var d = raw[key]; if (!d) return null;
        var v = d.view, fr = Geo.frame((v[0] + v[2]) / 2, (v[1] + v[3]) / 2), R = { key: key, name: d.name, sub: d.sub, web: d.web, view: v, areas: d.areas, frame: fr };
        function xy(p) { var q = fr.toXY(p.lat, p.lon); p.x = q.x; p.y = q.y; return p; }
        function line(a, high) {
            var p = unzip(a, high).map(xy), s = 0;
            p.forEach(function (q, i) { if (i) s += Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y); q.s = s; });
            return p;
        }
        R.lifts = d.lifts.map(function (l, i) {
            var p = line(l[6], true);
            return { id: 'l' + i, lift: true, kind: l[0], name: l[1], ref: l[2], min: l[3], area: l[4], both: !!l[5], pts: p, len: p[p.length - 1].s, h0: p[0].h, h1: p[p.length - 1].h };
        });
        var groups = {}; R.groups = [];
        R.runs = d.runs.map(function (r, i) {
            var p = line(r[4], true), k = r[2] ? r[3] + '|' + r[2] : r[1] ? r[3] + '|' + r[1] : 'x' + i, g = groups[k];
            var o = { id: 'r' + i, d: r[0], name: r[1], ref: r[2], area: r[3], pts: p, len: p[p.length - 1].s };
            if (!g) { g = groups[k] = { id: 'g' + R.groups.length, d: r[0], name: r[1], ref: r[2], area: r[3], runs: [], len: 0, top: -1e9, low: 1e9, by: {} }; R.groups.push(g); }
            g.runs.push(o); g.len += o.len; g.by[o.d] = (g.by[o.d] || 0) + o.len; if (!g.name) g.name = o.name;
            p.forEach(function (q) { g.top = Math.max(g.top, q.h); g.low = Math.min(g.low, q.h); });
            o.grp = g; return o;
        });
        /* A number often has several variants side by side: the length is that of the longest way down, not the sum */
        R.groups.forEach(function (g) {
            var memo = {};
            function from(r, s0, depth) {
                var k = r.id + '|' + Math.round(s0 / 20); if (memo[k] !== undefined) return memo[k];
                memo[k] = 0; var best = r.len - s0;                                   // 0 while it is being worked on: no going round in circles
                if (depth < 14) g.runs.forEach(function (q) { if (q === r) return; var a = q.pts[0], hit = null; r.pts.forEach(function (p) { if (p.s >= s0 && Math.hypot(p.x - a.x, p.y - a.y) < 30) hit = p.s; }); if (hit !== null) best = Math.max(best, hit - s0 + from(q, 0, depth + 1)); });
                return (memo[k] = best);
            }
            g.len = Math.max.apply(null, g.runs.map(function (r) { memo = {}; return from(r, 0, 0); }));
        });
        R.groups.forEach(function (g) { g.d = Object.keys(g.by).sort(function (a, b) { return g.by[b] - g.by[a]; })[0]; });       // colour of the longest part
        R.huts = d.huts.map(function (h, i) { var p = line(h[2], true)[0]; p.id = 'h' + i; p.name = h[0]; p.bar = !!h[1]; return p; });
        R.peaks = d.peaks.map(function (q) { var p = line(q[1], true)[0]; p.name = q[0]; return p; });
        R.places = d.places.map(function (q) { var p = line(q[2], false)[0]; p.name = q[0]; p.big = !!q[1]; return p; });
        R.base = d.base.map(function (b) { return { k: b[0], pts: line(b[1], false) }; });
        R.cont = d.cont.map(function (c) { return { h: c[0], pts: line(c[1], false) }; });
        var b = d.relief[1]; R.relief = { src: d.relief[0], a: xy({ lat: b[0], lon: b[1] }), b: xy({ lat: b[2], lon: b[3] }) };
        /* Terrain: heights on a grid of about 80 m. Between the points as the 3D view draws it: two triangles per cell */
        var g = d.grid, gw = g[0], gh = g[1], bytes = atob(g[3]), Z = new Float32Array(gw * gh);
        for (var y = 0, i = 0; y < gh; y++) for (var x = 0, h = g[4][y]; x < gw; x++, i++) { if (x) h += (bytes.charCodeAt(i) << 24) >> 24; Z[i] = h; }
        var A = xy({ lat: g[2][0], lon: g[2][1] }), B = xy({ lat: g[2][2], lon: g[2][3] });
        R.grid = { w: gw, h: gh, z: Z, x0: A.x, y0: A.y, dx: (B.x - A.x) / (gw - 1), dy: (B.y - A.y) / (gh - 1) };       // dy is negative: rows run south
        R.ground = function (x, y) {
            var fx = Math.max(0, Math.min(gw - 1.001, (x - A.x) / R.grid.dx)), fy = Math.max(0, Math.min(gh - 1.001, (y - A.y) / R.grid.dy)), ix = fx | 0, iy = fy | 0, u = fx - ix, w = fy - iy, k = iy * gw + ix;
            return u + w <= 1 ? Z[k] + u * (Z[k + 1] - Z[k]) + w * (Z[k + gw] - Z[k]) : Z[k + gw + 1] + (1 - u) * (Z[k + gw] - Z[k + gw + 1]) + (1 - w) * (Z[k + 1] - Z[k + gw + 1]);
        };
        R.height = function (lat, lon) { var q = fr.toXY(lat, lon); return q.x < A.x || q.x > B.x || q.y > A.y || q.y < B.y ? null : R.ground(q.x, q.y); };
        /* extent of slopes and lifts, metres; without area: the whole resort */
        R.box = function (area) {
            var o = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
            R.lifts.concat(R.runs).forEach(function (l) { if (area && area.indexOf(l.area) < 0) return; l.pts.forEach(function (p) { o.x0 = Math.min(o.x0, p.x); o.x1 = Math.max(o.x1, p.x); o.y0 = Math.min(o.y0, p.y); o.y1 = Math.max(o.y1, p.y); }); });
            return o;
        };
        R.km = R.runs.reduce(function (a, r) { return a + (r.d === 'c' ? 0 : r.len); }, 0) / 1000;
        R.top = Math.max.apply(null, R.lifts.map(function (l) { return l.h1; })); R.low = Math.min.apply(null, R.lifts.map(function (l) { return l.h0; }));
        network(R);
        return (cache[key] = R);
    }

    /* ---------------- Network ----------------
       Nodes: points of the slopes (every 40 m), lift stations, huts. Edges: skiing down, riding up,
       a few steps on foot where two lines end next to each other. */
    function network(R) {
        var N = [], E = [], same = {}, cell = {}, C = 60;
        function node(p, own) {
            var i = N.length; N.push({ x: p.x, y: p.y, h: p.h, own: own }); E.push([]);
            var k = Math.floor(p.x / C) + ',' + Math.floor(p.y / C); (cell[k] = cell[k] || []).push(i);
            return i;
        }
        function edge(a, b, t, by) { E[a].push({ to: b, t: t, by: by }); }
        R.near = function (x, y, r) {
            var out = [], n = Math.ceil(r / C), cx = Math.floor(x / C), cy = Math.floor(y / C);
            for (var i = -n; i <= n; i++) for (var j = -n; j <= n; j++) (cell[(cx + i) + ',' + (cy + j)] || []).forEach(function (k) {
                var d = Math.hypot(N[k].x - x, N[k].y - y); if (d <= r) out.push({ i: k, d: d }); });
            return out.sort(function (a, b) { return a.d - b.d; });
        };
        R.runs.forEach(function (r) {
            r.nodes = []; var v = SPEED[r.d];
            for (var i = 0; i < r.pts.length; i++) {
                var p = r.pts[i], key = Math.round(p.lat * 1e5) + '|' + Math.round(p.lon * 1e5), parts = 1, q = r.pts[i - 1];
                if (i) { parts = Math.max(1, Math.ceil((p.s - q.s) / STEP)); for (var j = 1; j < parts; j++) { var f = j / parts, m = { x: q.x + f * (p.x - q.x), y: q.y + f * (p.y - q.y), h: q.h + f * (p.h - q.h), s: q.s + f * (p.s - q.s) }; r.nodes.push({ i: node(m, r), s: m.s }); } }
                if (same[key] === undefined) same[key] = node(p, r);
                r.nodes.push({ i: same[key], s: p.s });
            }
            for (var k = 1; k < r.nodes.length; k++) {
                var a = r.nodes[k - 1], b = r.nodes[k], d = b.s - a.s, up = N[b.i].h - N[a.i].h;
                edge(a.i, b.i, up > d * 0.02 ? d / WALK + up * 5 : d / (up > -d * 0.03 ? Math.min(v, 4) : v), r);
                if (Math.abs(up) < Math.max(3, d * 0.09)) edge(b.i, a.i, d / WALK * 1.3 + Math.max(0, -up) * 8, r);             // flat pieces also work backwards, on foot
            }
        });
        function link(i, r, own) {
            var n = 0, seen = {};
            R.near(N[i].x, N[i].y, r).forEach(function (q) {
                var o = N[q.i].own; if (q.i === i || o === own) return;
                if (seen[o.id] >= 2) return; seen[o.id] = (seen[o.id] || 0) + 1;
                var dh = N[q.i].h - N[i].h; n++;
                edge(i, q.i, q.d / WALK + Math.max(0, dh) * 6 + 4, null); edge(q.i, i, q.d / WALK + Math.max(0, -dh) * 6 + 4, null);
            });
            return n;
        }
        R.runs.forEach(function (r) { [r.nodes[0], r.nodes[r.nodes.length - 1]].forEach(function (q) { link(q.i, LINK, r); }); });
        R.lifts.forEach(function (l) { l.n0 = node(l.pts[0], l); l.n1 = node(l.pts[l.pts.length - 1], l); });
        R.lifts.forEach(function (l) {
            var q = l.kind === 'carpet' ? 20 : QUEUE_S;
            edge(l.n0, l.n1, l.min * 60 + q, l); if (l.both) edge(l.n1, l.n0, l.min * 60 + q, l);
            [l.n0, l.n1].forEach(function (i) { [70, 130, 230, 330].some(function (r) { return link(i, r, l) > 0; }); });
        });
        R.huts.forEach(function (h) { h.node = node(h, h); [60, 130, 230].some(function (r) { return link(h.node, r, h) > 0; }); });
        R.N = N; R.E = E;
    }

    /* from: [[node, seconds until there]] -> { t: seconds per node, by: edge that led there }
       weight(line): personal taste, makes slopes longer or shorter (demo) */
    function reach(R, from, weight) {
        var n = R.N.length, t = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), by = new Array(n), H = [];
        function push(i, c) { var k = H.length; H.push([c, i]); while (k) { var p = (k - 1) >> 1; if (H[p][0] <= H[k][0]) break; var z = H[p]; H[p] = H[k]; H[k] = z; k = p; } }
        function pop() {
            var top = H[0], last = H.pop();
            if (H.length) { H[0] = last; var k = 0; for (;;) { var a = 2 * k + 1, m = k; if (a < H.length && H[a][0] < H[m][0]) m = a; if (a + 1 < H.length && H[a + 1][0] < H[m][0]) m = a + 1; if (m === k) break; var z = H[m]; H[m] = H[k]; H[k] = z; k = m; } }
            return top;
        }
        from.forEach(function (f) { if (f[1] < t[f[0]]) { t[f[0]] = f[1]; push(f[0], f[1]); } });
        while (H.length) {
            var q = pop(), i = q[1]; if (q[0] > t[i]) continue;
            R.E[i].forEach(function (e) { var c = q[0] + e.t * (weight && e.by ? weight(e.by) : 1); if (c < t[e.to]) { t[e.to] = c; prev[e.to] = i; by[e.to] = e; push(e.to, c); } });
        }
        return { t: t, prev: prev, by: by };
    }

    /* Nodes on the way to a target, in order */
    function trail(res, to) {
        if (!isFinite(res.t[to])) return null;
        var out = [to]; while (res.prev[out[0]] >= 0) out.unshift(res.prev[out[0]]);
        return out;
    }
    /* The way in steps: [{ lift | group, len, min }], short bits left out */
    function legs(R, res, nodes) {
        var out = [];
        for (var k = 1; k < nodes.length; k++) {
            var e = res.by[nodes[k]], l = e.by; if (!l) continue;
            var g = l.lift ? l : l.grp, a = R.N[nodes[k - 1]], b = R.N[nodes[k]], d = Math.hypot(a.x - b.x, a.y - b.y), last = out[out.length - 1];
            if (last && last.what === g) last.len += d; else out.push({ what: g, lift: !!l.lift, len: d });
        }
        out = out.filter(function (x) { return x.lift || x.len > 140; });
        return out.filter(function (x, i) { return !i || out[i - 1].what !== x.what; });
    }

    /* Places where a group can meet: huts and lift stations */
    function spots(R) {
        if (R.spots) return R.spots;
        R.spots = R.huts.map(function (h) { return { id: h.id, name: h.name, kind: h.bar ? 'bar' : 'hut', node: h.node, x: h.x, y: h.y, lat: h.lat, lon: h.lon, h: h.h }; });
        R.lifts.forEach(function (l) {
            if (l.kind === 'carpet') return;
            [[l.n0, l.pts[0], 'low'], [l.n1, l.pts[l.pts.length - 1], 'top']].forEach(function (q) { R.spots.push({ id: l.id + q[2], name: l.name, kind: q[2], node: q[0], x: q[1].x, y: q[1].y, lat: q[1].lat, lon: q[1].lon, h: q[1].h, lift: l }); });
        });
        return R.spots;
    }

    return { add: add, list: list, get: get, has: has, at: at, reach: reach, trail: trail, legs: legs, spots: spots };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Resorts;
