/* ============================================================
 * skimap.js -- the slope map, drawn by the app itself
 * ============================================================
 * Everything on it comes from the map file of the resort: relief, contour lines, slopes in their
 * colours, lifts, huts. Nothing is loaded while it is shown, so it also works without a network.
 *
 *   var m = SkiMap.mount(element, { still: true })      still: only a picture, no gestures
 *                                 { tilt: true }       with the 3D view (terrain.js) behind a button
 *   m.set({ resort, people, track, way, meet, pick })   then m.fit(box) / m.show(points) / m.draw()
 *
 * people [{ lat, lon, name, me, stale }], track [[lat, lon] ...] own line, way: node list of the
 * network, meet { lat, lon, name }, pick: the slope group or lift that is marked.
 * ============================================================ */

var SkiMap = (function () {
    'use strict';

    var FONT = "'Host Grotesk', system-ui, sans-serif";
    var RUN = { b: '#1f6fe0', r: '#e0262f', s: '#0b0d0f', f: '#e88a1a', c: '#7e868b' };

    /* Heat: how often a slope is skied, five steps, wider and stronger; what nobody skied stays grey */
    var HEAT = { light: ['#f0b13c', '#ec8021', '#d9471d', '#ab1e2d', '#6b0e38'], dark: ['#7d3d1d', '#b8521f', '#ea782b', '#faac43', '#ffe37d'], none: ['#8c9aa2', '#566269'] };
    /* val: { group id: 0..1 } */
    function heat(R, val) { var h = { v: val, b: [[], [], [], [], []], rest: [] }; R.runs.forEach(function (r) { var v = val[r.grp.id]; if (v > 0) h.b[Math.max(0, Math.min(4, Math.ceil(v * 5) - 1))].push(r); else h.rest.push(r); }); return h; }

    function css(el, n) { return getComputedStyle(el).getPropertyValue(n).trim(); }

    function mount(root, o) {
        o = o || {};
        root.classList.add('skimap');
        var cv = document.createElement('canvas'), at = document.createElement('a'), g = cv.getContext('2d');
        cv.setAttribute('aria-hidden', 'true');
        at.className = 'mapattr'; at.href = 'https://www.openstreetmap.org/copyright'; at.target = '_blank'; at.rel = 'noopener'; at.textContent = '© OpenStreetMap';
        at.addEventListener('click', function (e) { e.stopPropagation(); });
        root.appendChild(cv); root.appendChild(at);
        var d = { resort: null, people: [], track: null, way: null, meet: null, pick: null }, W = 0, H = 0, cx = 0, cy = 0, k = 0.03, img = {}, raf = 0, hits = [], user = 0, last = null, D = 1;

        var goal = null, fitted = 0, gc = null, ter = null, cam = null, pitch = 0, bearing = 0, h0 = null, anim = 0, btn = null;       // 3D: pitch 0 is the flat map
        function state(q) { return { cx: cx, cy: cy, k: k, pitch: q === undefined ? pitch : q, bearing: bearing, W: W, H: H, h0: h0 }; }
        function X(x) { return W / 2 + (x - cx) * k; }
        function Y(y) { return H / 2 - (y - cy) * k; }
        function size() {
            var w = root.clientWidth, h = root.clientHeight; if (!w || !h) return false;
            D = o.ratio || Math.min(3, window.devicePixelRatio || 1);
            if (w !== W || h !== H || cv.width !== Math.round(w * D)) { W = w; H = h; cv.width = Math.round(w * D); cv.height = Math.round(h * D); if (last && Date.now() - user > 4000) fit(last.b, last.p, true); }
            return true;
        }
        function level() { var g = d.resort.ground(cx, cy); if (h0 === null) h0 = g; else if (Math.abs(g - h0) > 1.5) { h0 += (g - h0) * .22; draw(); } }
        function limit() { var v = d.resort && d.resort.box(); if (!v) return; k = Math.max((pitch ? 0.3 : 0.55) * Math.min(W / (v.x1 - v.x0), H / (v.y1 - v.y0)), Math.min(0.9, k)); var mg = pitch ? Math.max(1500, .4 * H / k) : 1500; cx = Math.max(v.x0 - mg, Math.min(v.x1 + mg, cx)); cy = Math.max(v.y0 - mg, Math.min(v.y1 + mg, cy)); }
        function draw() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; paint(); }); }

        /* b: { x0, x1, y0, y1 } in metres, p: [top, side, bottom] free space in pixels */
        function fit(b, p, quiet) {
            last = { b: b, p: p }; if (!quiet) fitted = Date.now(); if (!quiet && !size()) return;
            p = p || [24, 24, 24]; if (!W || !b) return;
            if (goal) { goal.to = aim(b, p, goal.p, goal.b); return; }       // on the way to another view: only change where it leads
            var t = aim(b, p, pitch, bearing); k = t.k; cx = t.cx; cy = t.cy; if (pitch) h0 = d.resort.ground(cx, cy); draw();
        }
        /* Centre and scale that show the box b under this tilt and direction */
        function aim(b, p, pt, br) {
            p = p || [24, 24, 24];
            var w = Math.max(400, b.x1 - b.x0), h = Math.max(400, b.y1 - b.y0), pw = W - 2 * p[1], ph = H - p[0] - p[2], t = { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, k: Math.min(pw / w, ph / h, .5) };
            if (!(pt > .05)) { t.cy += (p[0] - p[2]) / 2 / t.k; return t; }
            // tilted: look at what is in the box, then move and scale until it fits
            var R = d.resort, q = []; R.runs.concat(R.lifts).forEach(function (l) { l.pts.forEach(function (o, i) { if ((i % 3 === 0 || i === l.pts.length - 1) && o.x >= b.x0 && o.x <= b.x1 && o.y >= b.y0 && o.y <= b.y1) q.push([o.x, o.y, o.h]); }); });
            if (q.length < 4 || w < 1600) [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].forEach(function (c) { q.push([c[0], c[1], R.ground(c[0], c[1])]); });
            t.k *= .6;
            for (var n = 0; n < 18; n++) {
                var c = { cx: t.cx, cy: t.cy, k: t.k, pitch: pt, bearing: br, W: W, H: H, h0: R.ground(t.cx, t.cy) }, m = Terrain.camera(R, Object.assign({}, c, { pitch: Terrain.safePitch(R, c, pt) })), x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, out = false;
                q.forEach(function (o) { var z = m.to(o[0], o[1], o[2]); if (!z) { out = true; return; } x0 = Math.min(x0, z.x); x1 = Math.max(x1, z.x); y0 = Math.min(y0, z.y); y1 = Math.max(y1, z.y); });
                if (out) { t.k *= .6; continue; }
                var mx = (x0 + x1) / 2 - (p[1] + pw / 2), my = (y0 + y1) / 2 - (p[0] + ph / 2), a = m.plane(W / 2 + mx * .8, H / 2 + my * .8), z = m.plane(W / 2, H / 2); t.cx += a.x - z.x; t.cy += a.y - z.y;
                t.k = Math.min(.5, t.k * Math.pow(Math.max(.3, Math.min(3, Math.min(pw / Math.max(1, x1 - x0), ph / Math.max(1, y1 - y0)))), .85));
            }
            return t;
        }
        function show(pts, p, min) {
            var b = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 }; min = min || 900;
            pts.forEach(function (q) { if (q.x === undefined || q.x === null) q = d.resort.frame.toXY(q.lat, q.lon); b.x0 = Math.min(b.x0, q.x); b.x1 = Math.max(b.x1, q.x); b.y0 = Math.min(b.y0, q.y); b.y1 = Math.max(b.y1, q.y); });
            if (b.x0 > b.x1) return;
            var wx = Math.max(0, min - (b.x1 - b.x0)) / 2, wy = Math.max(0, min - (b.y1 - b.y0)) / 2; b.x0 -= wx; b.x1 += wx; b.y0 -= wy; b.y1 += wy; fit(b, p);
        }

        function path(pts) {
            var lx = -1e9, ly = -1e9, n = pts.length;
            for (var i = 0; i < n; i++) { var x = X(pts[i].x), y = Y(pts[i].y); if (!i) g.moveTo(x, y); else if (i === n - 1 || Math.abs(x - lx) + Math.abs(y - ly) > 1.4) g.lineTo(x, y); else continue; lx = x; ly = y; }
        }
        function seen(b) { return X(b.x1) > -20 && X(b.x0) < W + 20 && Y(b.y0) > -20 && Y(b.y1) < H + 20; }
        function box(l) { if (!l.bx) { var b = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 }; l.pts.forEach(function (p) { b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x); b.y0 = Math.min(b.y0, p.y); b.y1 = Math.max(b.y1, p.y); }); l.bx = b; } return l.bx; }
        function group(list, color, width, dash) { g.beginPath(); list.forEach(function (l) { if (seen(box(l))) path(l.pts); }); g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); }

        function paint() {
            var R = d.resort; if (!R || !size()) return;
            limit(); cam = null;
            var land = css(root, '--land'), ink = css(root, '--ink'), mut = css(root, '--mut'), me = css(root, '--me'), card = css(root, '--card'), dark = !o.light && document.documentElement.getAttribute('data-theme') === 'dark';
            hits = []; g.setTransform(D, 0, 0, D, 0, 0); g.lineJoin = g.lineCap = 'round'; g.fillStyle = land; g.fillRect(0, 0, W, H);
            if (!img[R.key]) { img[R.key] = new Image(); img[R.key].onload = draw; img[R.key].src = R.relief.src; }
            var w = Math.max(1.8, Math.min(9, 1.2 + k * 26)) * (d.heat ? 1.35 : 1), faint = d.way || d.track || d.heat, warm = dark ? HEAT.dark : HEAT.light, cold = HEAT.none[dark ? 1 : 0];
            if (pitch > 0 && ter && !ter.lost()) {
                level(); cam = Terrain.camera(R, state(Terrain.safePitch(R, state(), pitch)));
                g.clearRect(0, 0, W, H);
                ter.draw(state(Math.atan2(cam.sp, cam.cp)), { R: R, img: img[R.key], land: land, ink: ink, me: me, dark: dark, colors: RUN, faint: faint, way: d.way, track: d.track, pick: d.pick, heat: d.heat, warm: warm, cold: cold, D: Math.min(D, 2) });
                gc.style.visibility = 'visible'; cv.style.background = 'none';
            } else { if (gc) gc.style.visibility = 'hidden'; flat(); }
            function flat() {
            // relief
            if (img[R.key].complete && img[R.key].naturalWidth) { var a = R.relief.a, b = R.relief.b; g.globalAlpha = dark ? 1 : .8; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(img[R.key], X(a.x), Y(a.y), (b.x - a.x) * k, (a.y - b.y) * k); g.globalAlpha = 1; }
            group(R.cont.filter(function (c) { return c.h % 500; }), dark ? 'rgba(255,255,255,.07)' : 'rgba(40,60,70,.13)', 1);
            group(R.cont.filter(function (c) { return !(c.h % 500); }), dark ? 'rgba(255,255,255,.15)' : 'rgba(40,60,70,.3)', 1);
            [['w', dark ? '#34556a' : '#a9c6d8', 2.5], ['s', dark ? '#3a4247' : '#ffffff', 3], ['x', dark ? '#4a5257' : '#aeb7bb', 1.5]].forEach(function (t) { group(R.base.filter(function (q) { return q.k === t[0]; }), t[1], t[2]); });

            // the map file ends somewhere: let it fade out instead of cutting it off
            (function () {
                var x0 = X(R.relief.a.x), x1 = X(R.relief.b.x), y0 = Y(R.relief.a.y), y1 = Y(R.relief.b.y), f = Math.max(30, 1500 * k), z = land + '00';
                function edge(ax, ay, bx, by, rx, ry, rw, rh) { if (rw <= 0 || rh <= 0) return; var q = g.createLinearGradient(ax, ay, bx, by); q.addColorStop(0, land); q.addColorStop(1, z); g.fillStyle = q; g.fillRect(rx, ry, rw, rh); }
                if (!/^#[0-9a-f]{6}$/i.test(land)) return;
                if (x0 + f > 0) edge(x0, 0, x0 + f, 0, 0, 0, x0 + f, H); if (x1 - f < W) edge(x1, 0, x1 - f, 0, x1 - f, 0, W - x1 + f, H);
                if (y0 + f > 0) edge(0, y0, 0, y0 + f, 0, 0, W, y0 + f); if (y1 - f < H) edge(0, y1, 0, y1 - f, 0, y1 - f, W, H - y1 + f);
            })();

            // slopes, wider the closer you look
            group(R.runs, dark ? 'rgba(200,210,215,.55)' : 'rgba(255,255,255,.9)', w + Math.min(4, 1.2 + k * 10));
            if (d.heat) { group(d.heat.rest, cold, w * .7); d.heat.b.forEach(function (l, i) { group(l, warm[i], w * (1 + i * .22)); }); }
            g.globalAlpha = faint ? .5 : 1;
            if (!d.heat) ['f', 'c', 'b', 'r', 's'].forEach(function (c) { group(R.runs.filter(function (r) { return r.d === c; }), RUN[c], c === 'c' ? w * .6 : w, c === 'f' || c === 'c' ? [w * 1.6, w * 1.8] : null); });
            // lifts: a thin line with cross ticks and open ends
            var lifts = R.lifts.filter(function (l) { return (l.kind !== 'carpet' || k > .09) && seen(box(l)); });
            if (k < .03) g.globalAlpha = faint ? .3 : .5;
            group(lifts, ink, k > .05 ? 2 : k > .03 ? 1.4 : 1);
            if (k > .035) {
                g.beginPath();
                lifts.forEach(function (l) {
                    var p = l.pts, n = Math.floor(l.len * k / 26); if (l.kind === 'carpet') return;
                    for (var i = 1, s = 1; s < n; s++) { var at2 = s / n * l.len; while (i < p.length - 1 && p[i].s < at2) i++; var A = p[i - 1], B = p[i], f = (at2 - A.s) / ((B.s - A.s) || 1), x = X(A.x + f * (B.x - A.x)), y = Y(A.y + f * (B.y - A.y)), L = Math.hypot(B.x - A.x, B.y - A.y) || 1, nx = (B.y - A.y) / L * 4, ny = (B.x - A.x) / L * 4; g.moveTo(x - nx, y - ny); g.lineTo(x + nx, y + ny); }
                });
                g.lineWidth = 1.6; g.strokeStyle = ink; g.stroke();
            }
            g.globalAlpha = 1;
            if (k > (d.heat ? .07 : .028)) lifts.forEach(function (l) { if (l.kind === 'carpet') return; [l.pts[0], l.pts[l.pts.length - 1]].forEach(function (p) { g.beginPath(); g.arc(X(p.x), Y(p.y), Math.min(5, 2 + k * 18), 0, 7); g.fillStyle = card; g.fill(); g.lineWidth = 2; g.strokeStyle = ink; g.stroke(); }); });

            // marked slope or lift, way to the meeting point, own line
            if (d.pick) { var pk = d.pick.runs || [d.pick]; group(pk, ink, w + 8); group(pk, me, w + 5); group(pk, d.pick.lift ? ink : RUN[d.pick.d], d.pick.lift ? 2.5 : w); }
            if (d.way && d.way.length > 1) { var L2 = { pts: d.way.map(function (i) { return R.N[i]; }) }; group([L2], ink, w + 6); group([L2], me, w + 2.5); }
            if (d.track && d.track.length > 1) { var L3 = { pts: d.track }; group([L3], ink, 5.5); group([L3], me, 3.2); }

            }
            /* Place on the screen; h: height, if not on the ground. off: outside or behind a mountain */
            function S(x, y, h) {
                if (!cam) return { x: X(x), y: Y(y), s: 1 };
                var z = h === undefined || h === null ? R.ground(x, y) : h, q = cam.to(x, y, z); if (!q) return { x: -999, y: -999, s: 0, off: true };
                q.off = q.x < -20 || q.y < -20 || q.x > W + 20 || q.y > H + 20 || q.s < .3 || cam.hidden(x, y, z); return q;
            }
            function lifts3() { return R.lifts.filter(function (l) { return l.kind !== 'carpet'; }); }
            var lifts = cam ? lifts3() : R.lifts.filter(function (l) { return (l.kind !== 'carpet' || k > .09) && seen(box(l)); });
            var taken = (typeof o.reserve === 'function' ? o.reserve(H) : o.reserve || []).map(function (q) { return { x: q[0] < 0 ? W + q[0] : q[0], y: q[1], w: q[2] || W, h: q[3] }; });
            function free(b2) { if (b2.x < 2 || b2.y < 2 || b2.x + b2.w > W - 2 || b2.y + b2.h > H - 2) return false; for (var i = 0; i < taken.length; i++) { var t = taken[i]; if (b2.x < t.x + t.w && b2.x + b2.w > t.x && b2.y < t.y + t.h && b2.y + b2.h > t.y) return false; } return true; }
            function take(b2) { taken.push(b2); }
            function text(s, x, y, px, col, wgt, align, halo) { g.font = (wgt || 500) + ' ' + px + 'px ' + FONT; g.textAlign = align || 'left'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeStyle = halo || land; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); }
            function width(s, px, wgt) { g.font = (wgt || 500) + ' ' + px + 'px ' + FONT; return g.measureText(s).width; }

            if (cam && k > (d.heat ? .07 : .028)) lifts3().forEach(function (l) { [l.pts[0], l.pts[l.pts.length - 1]].forEach(function (p) { var z = S(p.x, p.y, Math.max(p.h, R.ground(p.x, p.y)) + 9); if (z.off) return; g.beginPath(); g.arc(z.x, z.y, Math.min(5, 2 + k * 18) * Math.min(1.3, z.s), 0, 7); g.fillStyle = card; g.fill(); g.lineWidth = 2; g.strokeStyle = ink; g.stroke(); }); });
            // closed today, as the group says: a cross on the line
            if (R.shut) R.lifts.concat(R.runs).forEach(function (l) {
                if (!(R.shut[l.id] || l.grp && R.shut[l.grp.id]) || l.len * k < 14) return; var half = l.len / 2, m = l.pts[0]; l.pts.some(function (p) { m = p; return p.s >= half; }); if (l.lift && l.pts.length === 2) m = { x: (l.pts[0].x + l.pts[1].x) / 2, y: (l.pts[0].y + l.pts[1].y) / 2, h: (l.pts[0].h + l.pts[1].h) / 2 };
                var z = S(m.x, m.y, l.lift ? Math.max(m.h, R.ground(m.x, m.y)) + 9 : undefined); if (z.off) return; take({ x: z.x - 12, y: z.y - 12, w: 24, h: 24 });
                g.beginPath(); g.arc(z.x, z.y, 11, 0, 7); g.fillStyle = '#e0262f'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); g.beginPath(); g.moveTo(z.x - 4, z.y - 4); g.lineTo(z.x + 4, z.y + 4); g.moveTo(z.x + 4, z.y - 4); g.lineTo(z.x - 4, z.y + 4); g.lineWidth = 2.4; g.stroke();
            });
            // people last on the picture, but first in line for the space
            var ppl = d.people.map(function (p) { var q = R.frame.toXY(p.lat, p.lon), z = S(q.x, q.y, p.h); return { p: p, x: z.x, y: z.y, off: z.off, r: p.me ? 14 : 10 }; });
            ppl.forEach(function (q) { take({ x: q.x - q.r, y: q.y - q.r, w: 2 * q.r, h: 2 * q.r }); });
            var mt = null; if (d.meet) { var mq = R.frame.toXY(d.meet.lat, d.meet.lon); mt = S(mq.x, mq.y); take({ x: mt.x - 14, y: mt.y - 34, w: 28, h: 40 }); }
            var names = [], pins = [];
            if (mt && d.meet.name) { var tw2 = width(d.meet.name, 16, 600), mb = null; [[14, -30], [-18 - tw2, -30], [-tw2 / 2 - 3, -58], [-tw2 / 2 - 3, 9], [14, -52], [-18 - tw2, -52]].some(function (c) { mb = { x: mt.x + c[0], y: mt.y + c[1], w: tw2 + 6, h: 22 }; return free(mb); }) || (mb.x = mt.x + 14, mb.y = mt.y - 30); take(mb); names.push([d.meet.name, mb.x + 2, mb.y + 11, 16, 600, 'left']); }
            ppl.slice().sort(function (a, b) { return (b.p.me ? 1 : 0) - (a.p.me ? 1 : 0); }).forEach(function (q) {
                if (!q.p.name) return; var s = q.p.name, px = q.p.me ? 17 : 16, tw = width(s, px, q.p.me ? 650 : 550);
                [[q.x + q.r + 6, q.y, 'left', q.x + q.r + 4], [q.x - q.r - 6, q.y, 'right', q.x - q.r - 8 - tw], [q.x, q.y - q.r - 12, 'center', q.x - tw / 2], [q.x, q.y + q.r + 13, 'center', q.x - tw / 2]].some(function (c) {
                    var b2 = { x: c[3], y: c[1] - 10, w: tw + 4, h: 20 }; if (!free(b2)) return false; take(b2); names.push([s, c[0], c[1], px, q.p.me ? 650 : 550, c[2]]); return true; });
            });

            // stops of a planned route
            (d.stops || []).forEach(function (q) { var z = S(q.x, q.y); if (z.off) return; var b2 = { x: z.x - 13, y: z.y - 13, w: 26, h: 26 }; if (!free(b2)) { b2.y -= 20; b2.x += 14; } take(b2); pins.push([q.n, b2.x + 13, b2.y + 13]); });

            // numbers of the slopes
            if (!o.bare && k > .024) R.groups.slice().sort(function (a, b) { return b.len - a.len; }).forEach(function (q) {
                if (!q.ref || d.heat && !(d.heat.v[q.id] > 0)) return;
                var r = q.runs.reduce(function (a, b) { return b.len > a.len ? b : a; }), m = r.pts[0], half = r.len * .45; r.pts.some(function (p) { m = p; return p.s >= half; });
                if (r.len * k < 26) return;
                var z = S(m.x, m.y); if (z.off) return; var x = z.x, y = z.y, bw = Math.max(22, q.ref.length * 8 + 9), b2 = { x: x - bw / 2 - 2, y: y - 13, w: bw + 4, h: 26 }; if (!free(b2)) return; take(b2);
                g.beginPath(); g.roundRect(x - bw / 2, y - 11, bw, 22, 11); g.fillStyle = RUN[q.d]; g.fill(); g.lineWidth = 2; g.strokeStyle = q.d === 's' && dark ? '#9aa3a8' : '#fff'; g.stroke();
                g.font = '650 13px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(q.ref, x, y + .5);
            });
            // lifts, huts, peaks, places by name
            if (!o.bare && !o.calm && k > .05) lifts.forEach(function (l) {
                if (l.kind === 'carpet' || l.len * k < 60) return; var A = l.pts[0], B = l.pts[l.pts.length - 1], z = S((A.x + B.x) / 2, (A.y + B.y) / 2, Math.max((A.h + B.h) / 2, R.ground((A.x + B.x) / 2, (A.y + B.y) / 2)) + 9), x = z.x, y = z.y, px = 13, tw = width(l.name, px, 600), b2 = { x: x - tw / 2 - 7, y: y - 10, w: tw + 14, h: 20 };
                if (z.off || !free(b2)) return; take(b2); g.beginPath(); g.roundRect(b2.x, b2.y, b2.w, b2.h, 6); g.fillStyle = ink; g.fill(); g.font = '600 ' + px + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = land; g.fillText(l.name, x, y + .5);
            });
            if (!o.bare && !o.calm && k > .045) R.huts.forEach(function (h) {
                var z = S(h.x, h.y); if (z.off) return; var x = z.x, y = z.y, b2 = { x: x - 9, y: y - 9, w: 18, h: 18 }; if (!free(b2)) return; take(b2);
                g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x, y - 7); g.lineTo(x + 7, y); g.lineTo(x + 5, y); g.lineTo(x + 5, y + 6); g.lineTo(x - 5, y + 6); g.lineTo(x - 5, y); g.closePath(); g.fillStyle = ink; g.lineWidth = 3; g.strokeStyle = land; g.stroke(); g.fill();
                if (k < .085) return; var tw = width(h.name, 13, 500), b3 = { x: x + 10, y: y - 9, w: tw + 4, h: 18 }; if (!free(b3)) { b3.x = x - 14 - tw; if (!free(b3)) return; } take(b3); text(h.name, b3.x + 2, y, 13, ink, 500);
            });
            R.places.forEach(function (p) { if (o.bare && !p.big) return; var px = p.big ? 17 : 14, tw = width(p.name, px, p.big ? 600 : 500), z = S(p.x, p.y), x = z.x, y = z.y, b2 = { x: x - tw / 2, y: y - 10, w: tw, h: 20 }; if (z.off || !free(b2)) return; take(b2); text(p.name, x, y, px, p.big ? ink : mut, p.big ? 600 : 500, 'center'); });
            if (!o.bare && k > .03) R.peaks.forEach(function (p) { var s = p.name + ' ' + Math.round(p.h), tw = width(s, 13, 500), z = S(p.x, p.y), x = z.x, y = z.y, b2 = { x: x - 6, y: y - 8, w: tw + 20, h: 17 }; if (z.off || !free(b2)) return; take(b2); g.beginPath(); g.moveTo(x - 5, y + 4); g.lineTo(x, y - 5); g.lineTo(x + 5, y + 4); g.closePath(); g.fillStyle = mut; g.fill(); text(s, x + 9, y, 13, mut, 500); });

            if (mt) { g.beginPath(); g.moveTo(mt.x, mt.y); g.lineTo(mt.x, mt.y - 32); g.lineTo(mt.x + 1, mt.y - 32); g.lineWidth = 6; g.strokeStyle = land; g.stroke(); g.beginPath(); g.moveTo(mt.x, mt.y); g.lineTo(mt.x, mt.y - 32); g.lineWidth = 3; g.strokeStyle = ink; g.stroke(); g.beginPath(); g.moveTo(mt.x, mt.y - 33); g.lineTo(mt.x - 17, mt.y - 26); g.lineTo(mt.x, mt.y - 19); g.closePath(); g.fillStyle = ink; g.fill(); g.beginPath(); g.arc(mt.x, mt.y, 5, 0, 7); g.fill(); }
            pins.forEach(function (n) { g.beginPath(); g.arc(n[1], n[2], 13, 0, 7); g.fillStyle = me; g.fill(); g.lineWidth = 2.5; g.strokeStyle = ink; g.stroke(); g.font = '650 15px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0b0d0f'; g.fillText(n[0], n[1], n[2] + 1); });
            names.forEach(function (n) { text(n[0], n[1], n[2], n[3], ink, n[4], n[5]); });
            ppl.sort(function (a, b) { return (a.p.me ? 1 : 0) - (b.p.me ? 1 : 0); }).forEach(function (q) {
                g.globalAlpha = q.p.stale || q.off ? .45 : 1; g.beginPath(); g.arc(q.x, q.y, q.r + 3, 0, 7); g.fillStyle = q.p.me ? ink : land; g.fill(); g.beginPath(); g.arc(q.x, q.y, q.r, 0, 7); g.fillStyle = q.p.me ? me : ink; g.fill(); g.globalAlpha = 1;
            });
        }

        /* What was tapped: hut, lift or slope */
        function what(x, y) {
            var man = null; if (o.onPick) d.people.forEach(function (q) { if (!q.id) return; var f = d.resort.frame.toXY(q.lat, q.lon), z = cam ? cam.to(f.x, f.y, q.h === null || q.h === undefined ? d.resort.ground(f.x, f.y) : q.h) : { x: X(f.x), y: Y(f.y) }, a = z ? Math.hypot(z.x - x, z.y - y) : 99; if (a < 24 && (!man || a < man.a)) man = { a: a, person: q.id }; });
            if (man) return man;
            var R = d.resort, p = cam ? cam.hit(x, y) : { x: cx + (x - W / 2) / k, y: cy - (y - H / 2) / k }, best = null; if (!p) return null; var r = 26 / k * (cam ? Math.max(.6, Math.min(2.5, p.d / cam.D)) : 1);
            R.huts.forEach(function (h) { var q = Math.hypot(h.x - p.x, h.y - p.y); if (k > .045 && q < Math.min(r, 20 / k) && (!best || q < best.q)) best = { q: q * .6, hut: h }; });
            R.lifts.forEach(function (l) { var q = Tracker.onLine(l, p.x, p.y); if (q.d < r && (!best || q.d * .9 < best.q)) best = { q: q.d * .9, lift: l, end: q.s < l.len / 2 ? 'low' : 'top' }; });
            R.runs.forEach(function (l) { var q = Tracker.onLine(l, p.x, p.y); if (q.d < r && (!best || q.d < best.q)) best = { q: q.d, group: l.grp }; });
            return best;
        }

        if (!o.still) {
            cv.style.touchAction = 'none';
            var sx = 0, sy = 0, st = 0, n = 0, timer = null;
            var moved = function () { user = Date.now(); if (o.onMove) o.onMove(); };
            MapTouch.attach(cv, {
                pan: function (dx, dy, x, y) {
                    if (cam) { x = x === undefined ? W / 2 + dx : x; y = y === undefined ? H * .6 + dy : y; var a = cam.plane(x - dx, y - dy), b = cam.plane(x, y); cx -= b.x - a.x; cy -= b.y - a.y; cam = Terrain.camera(d.resort, state(Math.atan2(cam.sp, cam.cp))); }
                    else { cx -= dx / k; cy += dy / k; }
                    moved();
                },
                zoomAbout: function (x, y, f) {
                    var k0 = k, a = cam ? cam.plane(x, y) : null; k *= f; limit(); f = k / k0;
                    if (cam) { cam = Terrain.camera(d.resort, state(Math.atan2(cam.sp, cam.cp))); var b = cam.plane(x, y); cx += a.x - b.x; cy += a.y - b.y; cam = Terrain.camera(d.resort, state(Math.atan2(cam.sp, cam.cp))); }
                    else { cx += (x - W / 2) / k0 * (1 - 1 / f); cy -= (y - H / 2) / k0 * (1 - 1 / f); }
                    moved();
                },
                redraw: draw,
                tilt: o.tilt ? function (dy) { if (!start3d()) return; stopAnim(); pitch = Math.max(0, Math.min(TOP, pitch - dy * .0065)); if (pitch < .04 && dy > 0) flatten(); label(); moved(); } : null,
                turn: o.tilt ? function (a, x, y) { if (!cam) return; stopAnim(); var p = cam.plane(x, y); bearing -= a; cam = Terrain.camera(d.resort, state(Math.atan2(cam.sp, cam.cp))); var q = cam.plane(x, y); cx += p.x - q.x; cy += p.y - q.y; moved(); } : null
            });
            cv.addEventListener('pointerdown', function (e) { n++; var b = cv.getBoundingClientRect(); sx = e.clientX - b.left; sy = e.clientY - b.top; st = Date.now(); });
            cv.addEventListener('pointerup', function (e) {
                n = Math.max(0, n - 1); var b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
                if (Date.now() - st > 350 || Math.hypot(x - sx, y - sy) > 9 || !o.onPick) return;
                if (timer) { clearTimeout(timer); timer = null; return; }                    // second tap: that was a zoom
                timer = setTimeout(function () { timer = null; o.onPick(what(x, y)); }, 330);
            });
        }
        /* ---- 3D: started when it is wanted for the first time ---- */
        var TOP = 1.4;                                                        // 80 degrees: nearly from the side
        function start3d() {
            if (ter) return !ter.lost(); if (!window.Terrain) return false;
            gc = document.createElement('canvas'); gc.setAttribute('aria-hidden', 'true'); gc.className = 'gl'; root.insertBefore(gc, cv);
            try { ter = Terrain.create(gc); } catch (e) { ter = null; if (window.console) console.warn(e); }
            if (!ter) { gc.remove(); gc = null; if (btn && !btn.hidden) { btn.hidden = true; tip(T('3D geht in diesem Browser nicht')); } return false; }
            return true;
        }
        function flatten() { pitch = 0; bearing = 0; cam = null; h0 = null; }
        function label() { if (!btn) return; var on = pitch > 0 || anim; btn.textContent = on ? '2D' : '3D'; btn.setAttribute('aria-label', on ? T('Flache Karte') : T('Karte kippen')); }
        function stopAnim() { if (anim) { cancelAnimationFrame(anim); anim = 0; goal = null; } }
        /* Glide to a view; the short way round */
        function glide(p1, b1, done) {
            stopAnim(); var p0 = pitch, b0 = bearing, db = Math.atan2(Math.sin(b1 - b0), Math.cos(b1 - b0)), t0 = performance.now(), ms = still() ? 1 : 1100, c0 = { cx: cx, cy: cy, k: k }, keep = last && user < fitted;
            goal = { p: p1, b: b1, to: keep ? aim(last.b, last.p, p1, b1) : null };      // still showing what the app chose: make it fit the new view as well
            (function step(t) {
                var f = Math.min(1, Math.max(0, (t - t0) / ms)), e = f < .5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2, q = goal.to; pitch = Math.max(.0001, p0 + (p1 - p0) * e); bearing = b0 + db * e;
                if (q) { cx = c0.cx + (q.cx - c0.cx) * e; cy = c0.cy + (q.cy - c0.cy) * e; k = c0.k * Math.pow(q.k / c0.k, e); }
                anim = f < 1 ? requestAnimationFrame(step) : 0; if (!anim) { goal = null; if (done) done(); } draw();
            })(t0);
        }
        function still() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
        function toggle(on) {
            if (on === undefined) on = !(pitch > 0);
            if (!on) { glide(0, 0, function () { flatten(); label(); }); if (btn) btn.textContent = '3D'; return true; }
            if (!start3d()) return false;
            var w = last && user < fitted ? last.b : { x0: cx - W / 2 / k, x1: cx + W / 2 / k, y0: cy - H / 2 / k, y1: cy + H / 2 / k };
            glide(1.02, Terrain.face(d.resort, w), label); label(); hint(); return true;
        }
        function hint() {
            var n = 0; try { n = +localStorage.getItem('ski:tip3d') || 0; localStorage.setItem('ski:tip3d', n + 1); } catch (e) {} if (n > 2) return;
            tip(T('Mit zwei Fingern kippen und drehen'));
        }
        function tip(s) {
            var h = document.createElement('div'); h.className = 'maptip'; h.textContent = s; root.appendChild(h); setTimeout(function () { h.remove(); }, 4500);
        }
        if (o.tilt) { btn = document.createElement('button'); btn.className = 'map3d'; btn.addEventListener('click', function (e) { e.stopPropagation(); toggle(goal ? !goal.p : undefined); }); root.appendChild(btn); label(); }
        if (window.ResizeObserver) new ResizeObserver(function () { draw(); }).observe(root);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
        return {
            /* For the replay (js/replay.js): set the camera and draw at once. c: { x, y, k, p: tilt, b: direction, h: height of the ground } */
            film: function (c) { if (!start3d()) c.p = 0; stopAnim(); cx = c.x; cy = c.y; k = c.k; pitch = c.p; bearing = c.b; h0 = c.h; if (raf) { cancelAnimationFrame(raf); raf = 0; } paint(); return { gl: pitch > 0 ? gc : null, top: cv }; },
            set: function (n) { var was = d.resort; for (var q in n) d[q] = n[q]; if (was && was !== d.resort && pitch) { stopAnim(); h0 = null; bearing = Terrain.face(d.resort); } draw(); }, data: d, fit: fit, show: show, draw: draw, moved: function () { return user; }, free: function () { user = 0; }, what: what, tilt: toggle, look: function (p, b) { if (start3d()) { stopAnim(); pitch = p; bearing = b; label(); draw(); } }, relabel: label, view: function () { return { k: k, cx: cx, cy: cy, W: W, H: H, pitch: pitch, bearing: bearing, gl: !!ter }; }, at: function (p, h) { var q = cam && cam.to(p.x, p.y, h === undefined ? d.resort.ground(p.x, p.y) : h); return q || { x: X(p.x), y: Y(p.y) }; } };
    }

    return { mount: mount, RUN: RUN, HEAT: HEAT, heat: heat };
})();
