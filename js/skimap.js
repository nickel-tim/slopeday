/* ============================================================
 * skimap.js -- the slope map, drawn by the app itself
 * ============================================================
 * Everything on it comes from the map file of the resort: relief, contour lines, slopes in their
 * colours, lifts, huts. Nothing is loaded while it is shown, so it also works without a network.
 *
 *   var m = SkiMap.mount(element, { still: true })      still: only a picture, no gestures
 *   m.set({ resort, people, track, way, meet, pick })   then m.fit(box) / m.show(points) / m.draw()
 *
 * people [{ lat, lon, name, me, stale }], track [[lat, lon] ...] own line, way: node list of the
 * network, meet { lat, lon, name }, pick: the slope group or lift that is marked.
 * ============================================================ */

var SkiMap = (function () {
    'use strict';

    var FONT = "'Host Grotesk', system-ui, sans-serif";
    var RUN = { b: '#1f6fe0', r: '#e0262f', s: '#0b0d0f', f: '#e88a1a', c: '#7e868b' };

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

        function X(x) { return W / 2 + (x - cx) * k; }
        function Y(y) { return H / 2 - (y - cy) * k; }
        function size() {
            var w = root.clientWidth, h = root.clientHeight; if (!w || !h) return false;
            D = Math.min(3, window.devicePixelRatio || 1);
            if (w !== W || h !== H || cv.width !== Math.round(w * D)) { W = w; H = h; cv.width = Math.round(w * D); cv.height = Math.round(h * D); if (last && Date.now() - user > 4000) fit(last.b, last.p, true); }
            return true;
        }
        function limit() { var v = d.resort && d.resort.box(); if (!v) return; k = Math.max(0.55 * Math.min(W / (v.x1 - v.x0), H / (v.y1 - v.y0)), Math.min(0.9, k)); cx = Math.max(v.x0 - 1500, Math.min(v.x1 + 1500, cx)); cy = Math.max(v.y0 - 1500, Math.min(v.y1 + 1500, cy)); }
        function draw() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; paint(); }); }

        /* b: { x0, x1, y0, y1 } in metres, p: [top, side, bottom] free space in pixels */
        function fit(b, p, quiet) {
            last = { b: b, p: p }; if (!quiet && !size()) return;
            p = p || [24, 24, 24]; if (!W || !b) return;
            k = Math.min((W - 2 * p[1]) / Math.max(b.x1 - b.x0, 400), (H - p[0] - p[2]) / Math.max(b.y1 - b.y0, 400)); k = Math.min(k, 0.5);
            cx = (b.x0 + b.x1) / 2; cy = (b.y0 + b.y1) / 2 + ((p[0] - p[2]) / 2) / k; draw();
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
            limit();
            var land = css(root, '--land'), ink = css(root, '--ink'), mut = css(root, '--mut'), me = css(root, '--me'), card = css(root, '--card'), dark = document.documentElement.getAttribute('data-theme') === 'dark';
            hits = []; g.setTransform(D, 0, 0, D, 0, 0); g.lineJoin = g.lineCap = 'round'; g.fillStyle = land; g.fillRect(0, 0, W, H);
            // relief
            if (!img[R.key]) { img[R.key] = new Image(); img[R.key].onload = draw; img[R.key].src = R.relief.src; }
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
            var w = Math.max(1.8, Math.min(9, 1.2 + k * 26)), faint = d.way || d.track;
            group(R.runs, dark ? 'rgba(200,210,215,.55)' : 'rgba(255,255,255,.9)', w + Math.min(4, 1.2 + k * 10));
            g.globalAlpha = faint ? .5 : 1;
            ['f', 'c', 'b', 'r', 's'].forEach(function (c) { group(R.runs.filter(function (r) { return r.d === c; }), RUN[c], c === 'c' ? w * .6 : w, c === 'f' || c === 'c' ? [w * 1.6, w * 1.8] : null); });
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
            if (k > .028) lifts.forEach(function (l) { if (l.kind === 'carpet') return; [l.pts[0], l.pts[l.pts.length - 1]].forEach(function (p) { g.beginPath(); g.arc(X(p.x), Y(p.y), Math.min(5, 2 + k * 18), 0, 7); g.fillStyle = card; g.fill(); g.lineWidth = 2; g.strokeStyle = ink; g.stroke(); }); });

            // marked slope or lift, way to the meeting point, own line
            if (d.pick) { var pk = d.pick.runs || [d.pick]; group(pk, ink, w + 8); group(pk, me, w + 5); group(pk, d.pick.lift ? ink : RUN[d.pick.d], d.pick.lift ? 2.5 : w); }
            if (d.way && d.way.length > 1) { var L2 = { pts: d.way.map(function (i) { return R.N[i]; }) }; group([L2], ink, w + 6); group([L2], me, w + 2.5); }
            if (d.track && d.track.length > 1) { var L3 = { pts: d.track }; group([L3], ink, 5.5); group([L3], me, 3.2); }

            var taken = (o.reserve || []).map(function (q) { return { x: q[0] < 0 ? W + q[0] : q[0], y: q[1], w: q[2] || W, h: q[3] }; });
            function free(b2) { if (b2.x < 2 || b2.y < 2 || b2.x + b2.w > W - 2 || b2.y + b2.h > H - 2) return false; for (var i = 0; i < taken.length; i++) { var t = taken[i]; if (b2.x < t.x + t.w && b2.x + b2.w > t.x && b2.y < t.y + t.h && b2.y + b2.h > t.y) return false; } return true; }
            function take(b2) { taken.push(b2); }
            function text(s, x, y, px, col, wgt, align, halo) { g.font = (wgt || 500) + ' ' + px + 'px ' + FONT; g.textAlign = align || 'left'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeStyle = halo || land; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); }
            function width(s, px, wgt) { g.font = (wgt || 500) + ' ' + px + 'px ' + FONT; return g.measureText(s).width; }

            // people last on the picture, but first in line for the space
            var ppl = d.people.map(function (p) { var q = R.frame.toXY(p.lat, p.lon); return { p: p, x: X(q.x), y: Y(q.y), r: p.me ? 14 : 10 }; });
            ppl.forEach(function (q) { take({ x: q.x - q.r, y: q.y - q.r, w: 2 * q.r, h: 2 * q.r }); });
            var mt = null; if (d.meet) { var mq = R.frame.toXY(d.meet.lat, d.meet.lon); mt = { x: X(mq.x), y: Y(mq.y) }; take({ x: mt.x - 14, y: mt.y - 34, w: 28, h: 40 }); }
            var names = [];
            ppl.slice().sort(function (a, b) { return (b.p.me ? 1 : 0) - (a.p.me ? 1 : 0); }).forEach(function (q) {
                if (!q.p.name) return; var s = q.p.name, px = q.p.me ? 17 : 16, tw = width(s, px, q.p.me ? 650 : 550);
                [[q.x + q.r + 6, q.y, 'left', q.x + q.r + 4], [q.x - q.r - 6, q.y, 'right', q.x - q.r - 8 - tw], [q.x, q.y - q.r - 12, 'center', q.x - tw / 2], [q.x, q.y + q.r + 13, 'center', q.x - tw / 2]].some(function (c) {
                    var b2 = { x: c[3], y: c[1] - 10, w: tw + 4, h: 20 }; if (!free(b2)) return false; take(b2); names.push([s, c[0], c[1], px, q.p.me ? 650 : 550, c[2]]); return true; });
            });
            if (mt && d.meet.name) { var tw2 = width(d.meet.name, 16, 600), mb = { x: mt.x + 14, y: mt.y - 30, w: tw2 + 6, h: 22 }; if (!free(mb)) mb.x = mt.x - 18 - tw2; take(mb); names.push([d.meet.name, mb.x + 2, mt.y - 19, 16, 600, 'left']); }

            // numbers of the slopes
            if (!o.bare && k > .024) R.groups.slice().sort(function (a, b) { return b.len - a.len; }).forEach(function (q) {
                if (!q.ref) return;
                var r = q.runs.reduce(function (a, b) { return b.len > a.len ? b : a; }), m = r.pts[0], half = r.len * .45; r.pts.some(function (p) { m = p; return p.s >= half; });
                if (r.len * k < 26) return;
                var x = X(m.x), y = Y(m.y), bw = Math.max(22, q.ref.length * 8 + 9), b2 = { x: x - bw / 2 - 2, y: y - 13, w: bw + 4, h: 26 }; if (!free(b2)) return; take(b2);
                g.beginPath(); g.roundRect(x - bw / 2, y - 11, bw, 22, 11); g.fillStyle = RUN[q.d]; g.fill(); g.lineWidth = 2; g.strokeStyle = q.d === 's' && dark ? '#9aa3a8' : '#fff'; g.stroke();
                g.font = '650 13px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(q.ref, x, y + .5);
            });
            // lifts, huts, peaks, places by name
            if (!o.bare && k > .05) lifts.forEach(function (l) {
                if (l.kind === 'carpet' || l.len * k < 60) return; var A = l.pts[0], B = l.pts[l.pts.length - 1], x = X((A.x + B.x) / 2), y = Y((A.y + B.y) / 2), px = 13, tw = width(l.name, px, 600), b2 = { x: x - tw / 2 - 7, y: y - 10, w: tw + 14, h: 20 };
                if (!free(b2)) return; take(b2); g.beginPath(); g.roundRect(b2.x, b2.y, b2.w, b2.h, 6); g.fillStyle = ink; g.fill(); g.font = '600 ' + px + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = land; g.fillText(l.name, x, y + .5);
            });
            if (!o.bare && k > .045) R.huts.forEach(function (h) {
                var x = X(h.x), y = Y(h.y), b2 = { x: x - 9, y: y - 9, w: 18, h: 18 }; if (!free(b2)) return; take(b2);
                g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x, y - 7); g.lineTo(x + 7, y); g.lineTo(x + 5, y); g.lineTo(x + 5, y + 6); g.lineTo(x - 5, y + 6); g.lineTo(x - 5, y); g.closePath(); g.fillStyle = ink; g.lineWidth = 3; g.strokeStyle = land; g.stroke(); g.fill();
                if (k < .085) return; var tw = width(h.name, 13, 500), b3 = { x: x + 10, y: y - 9, w: tw + 4, h: 18 }; if (!free(b3)) { b3.x = x - 14 - tw; if (!free(b3)) return; } take(b3); text(h.name, b3.x + 2, y, 13, ink, 500);
            });
            R.places.forEach(function (p) { if (o.bare && !p.big) return; var px = p.big ? 17 : 14, tw = width(p.name, px, p.big ? 600 : 500), x = X(p.x), y = Y(p.y), b2 = { x: x - tw / 2, y: y - 10, w: tw, h: 20 }; if (!free(b2)) return; take(b2); text(p.name, x, y, px, p.big ? ink : mut, p.big ? 600 : 500, 'center'); });
            if (!o.bare && k > .03) R.peaks.forEach(function (p) { var s = p.name + ' ' + Math.round(p.h), tw = width(s, 13, 500), x = X(p.x), y = Y(p.y), b2 = { x: x - 6, y: y - 8, w: tw + 20, h: 17 }; if (!free(b2)) return; take(b2); g.beginPath(); g.moveTo(x - 5, y + 4); g.lineTo(x, y - 5); g.lineTo(x + 5, y + 4); g.closePath(); g.fillStyle = mut; g.fill(); text(s, x + 9, y, 13, mut, 500); });

            if (mt) { g.beginPath(); g.moveTo(mt.x, mt.y); g.lineTo(mt.x, mt.y - 32); g.lineTo(mt.x + 1, mt.y - 32); g.lineWidth = 6; g.strokeStyle = land; g.stroke(); g.beginPath(); g.moveTo(mt.x, mt.y); g.lineTo(mt.x, mt.y - 32); g.lineWidth = 3; g.strokeStyle = ink; g.stroke(); g.beginPath(); g.moveTo(mt.x, mt.y - 33); g.lineTo(mt.x - 17, mt.y - 26); g.lineTo(mt.x, mt.y - 19); g.closePath(); g.fillStyle = ink; g.fill(); g.beginPath(); g.arc(mt.x, mt.y, 5, 0, 7); g.fill(); }
            names.forEach(function (n) { text(n[0], n[1], n[2], n[3], ink, n[4], n[5]); });
            ppl.sort(function (a, b) { return (a.p.me ? 1 : 0) - (b.p.me ? 1 : 0); }).forEach(function (q) {
                g.globalAlpha = q.p.stale ? .45 : 1; g.beginPath(); g.arc(q.x, q.y, q.r + 3, 0, 7); g.fillStyle = q.p.me ? ink : land; g.fill(); g.beginPath(); g.arc(q.x, q.y, q.r, 0, 7); g.fillStyle = q.p.me ? me : ink; g.fill(); g.globalAlpha = 1;
            });
            if (o.after) o.after();
        }

        /* What was tapped: hut, lift or slope */
        function what(x, y) {
            var R = d.resort, p = { x: cx + (x - W / 2) / k, y: cy - (y - H / 2) / k }, r = 26 / k, best = null;
            R.huts.forEach(function (h) { var q = Math.hypot(h.x - p.x, h.y - p.y); if (k > .045 && q < Math.min(r, 20 / k) && (!best || q < best.q)) best = { q: q * .6, hut: h }; });
            R.lifts.forEach(function (l) { var q = Tracker.onLine(l, p.x, p.y); if (q.d < r && (!best || q.d * .9 < best.q)) best = { q: q.d * .9, lift: l, end: q.s < l.len / 2 ? 'low' : 'top' }; });
            R.runs.forEach(function (l) { var q = Tracker.onLine(l, p.x, p.y); if (q.d < r && (!best || q.d < best.q)) best = { q: q.d, group: l.grp }; });
            return best;
        }

        if (!o.still) {
            cv.style.touchAction = 'none';
            var sx = 0, sy = 0, st = 0, n = 0, timer = null;
            MapTouch.attach(cv, { pan: function (dx, dy) { cx -= dx / k; cy += dy / k; user = Date.now(); if (o.onMove) o.onMove(); }, zoomAbout: function (x, y, f) { var k0 = k; k *= f; limit(); f = k / k0; cx += (x - W / 2) / k0 * (1 - 1 / f); cy -= (y - H / 2) / k0 * (1 - 1 / f); user = Date.now(); if (o.onMove) o.onMove(); }, redraw: draw });
            cv.addEventListener('pointerdown', function (e) { n++; var b = cv.getBoundingClientRect(); sx = e.clientX - b.left; sy = e.clientY - b.top; st = Date.now(); });
            cv.addEventListener('pointerup', function (e) {
                n = Math.max(0, n - 1); var b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
                if (Date.now() - st > 350 || Math.hypot(x - sx, y - sy) > 9 || !o.onPick) return;
                if (timer) { clearTimeout(timer); timer = null; return; }                    // second tap: that was a zoom
                timer = setTimeout(function () { timer = null; o.onPick(what(x, y)); }, 330);
            });
        }
        if (window.ResizeObserver) new ResizeObserver(function () { draw(); }).observe(root);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
        return { set: function (n) { for (var q in n) d[q] = n[q]; draw(); }, data: d, fit: fit, show: show, draw: draw, moved: function () { return user; }, free: function () { user = 0; }, what: what, view: function () { return { k: k, cx: cx, cy: cy, W: W, H: H }; }, at: function (p) { return { x: X(p.x), y: Y(p.y) }; } };
    }

    return { mount: mount, RUN: RUN };
})();
