/* ============================================================
 * summary.js -- the page of a ski day, and its picture to share
 * ============================================================ */

var Summary = (function () {
    'use strict';

    var W = 342, H = 130, N = 240;
    function esc(s) { return UI.escapeHtml(s); }

    /* Height over the day: thick where you skied, dotted in the lift */
    function chart(p) {
        if (p.length < 4) return { svg: '', x: function () { return 0; }, y: function () { return 0; } };
        var t0 = p[0].t, t1 = p[p.length - 1].t, lo = Infinity, hi = -Infinity; p.forEach(function (q) { lo = Math.min(lo, q.h); hi = Math.max(hi, q.h); });
        var span = Math.max(200, hi - lo); function x(t) { return (t - t0) / (t1 - t0) * W; } function y(h) { return 8 + (hi - h) / span * (H - 16); }
        var dn = '', up = '', pen = null;
        p.forEach(function (q, i) { var s = x(q.t).toFixed(1) + ' ' + y(q.h).toFixed(1), k = q.up ? 'u' : 'd'; if (!i) { pen = k; if (k === 'u') up += 'M' + s; else dn += 'M' + s; return; } if (pen === 'u') up += 'L' + s; else dn += 'L' + s; if (k !== pen) { if (k === 'u') up += 'M' + s; else dn += 'M' + s; pen = k; } });
        return { x: x, y: y, svg: '<svg class="alt" viewBox="-8 0 ' + (W + 16) + ' ' + H + '" role="img" aria-label="' + esc(T('Höhe über den Tag')) + '"><path class="upl" d="' + up + '"/><path class="dn" d="' + dn + '"/><path class="cur" id="sumCur"/><circle id="sumDot" r="7"/></svg>' };
    }
    function tile(v, l) { return '<div class="sumtile"><b class="num">' + v + '</b><span>' + l + '</span></div>'; }

    /* The first n rows, the others behind a tap */
    function fold(rows, n, all) { return !rows.length || n && rows.length <= n + 1 ? rows.join('') : rows.slice(0, n).join('') + '<details class="fold restof"><summary>' + all + '</summary>' + rows.slice(n).join('') + '</details>'; }

    /* d: day (Days.make), c: counter over its track, R: resort, demo */
    function html(d, c, R, demo) {
        var o = [], ch = chart(c.prof), mix = c.by.b + c.by.r + c.by.s;
        o.push('<div class="sumbig"><b class="num' + (c.drop >= 9999.5 ? ' long' : '') + '">' + UI.thou(c.drop) + '</b><span>' + T('Höhenmeter') + '</span></div>');
        o.push('<div class="sumwhen">' + (demo ? 'Demo, ' : '') + esc(R.name) + ' <span>' + UI.day(d.start) + ' ' + UI.together(d.who) + '</span></div>');
        o.push('<div class="sumgrid">' + tile(I18n.num(c.dist / 1000, 1), T('Pisten-km')) + tile(c.count(), T('Abfahrten')) + tile(Math.round(c.top * 3.6), T('km/h Spitze')) + '</div>');
        var neu = demo ? [] : Season.first(d); if (neu.length) o.push('<button class="newrow" data-slopes="' + d.resort + '"><b>' + (neu.length === 1 ? T('1 neue Piste') : T('{n} neue Pisten', { n: neu.length })) + '</b><span>' + neu.slice(0, 7).map(function (g) { return UI.badge(g, true); }).join('') + (neu.length > 7 ? '<em>+' + (neu.length - 7) + '</em>' : '') + '</span></button>');
        o.push('<div class="summap" id="sumMap"></div>');
        if (d.aw && d.aw.length) o.push('<h2>' + T('Auszeichnungen') + '</h2><div class="awards">' + d.aw.map(function (w) { return '<div' + (w.me ? ' class="me"' : '') + '><b>' + esc(w.me ? T('Du') : w.who) + '</b><span>' + esc(Crew.title(w)) + '</span><em class="num">' + esc(Crew.value(w)) + '</em></div>'; }).join('') + '</div>');
        if (ch.svg) o.push('<div class="sumgap"><h2>' + T('Dein Tag') + '</h2>' + ch.svg + '<input type="range" id="sumPos" min="0" max="' + N + '" value="' + N + '" aria-label="' + esc(T('Durch den Tag schieben')) + '"><div class="gapinfo num"><span id="sumT"></span><span id="sumW"></span></div></div>');
        var runs = c.descents(), far = runs.reduce(function (m, q) { return Math.max(m, q.drop); }, 0);
        if (runs.length) o.push('<h2>' + T('Abfahrten') + '</h2>' + fold(runs.map(function (q) {
            return '<div class="srow run"><span><b>' + (q.g.slice(0, 5).map(function (g) { return g.ref ? UI.badge(g, true) : ''; }).join('') || T('Abseits der Pisten')) + '</b><small class="num">' + UI.clock(q.t) + ', ' + I18n.num(q.dist / 1000, 1) + ' km' + (q.ms > 20000 ? ', ' + T('{n} km/h im Schnitt', { n: Math.round(q.dist / q.ms * 3600) }) : '') + '</small></span><div><b class="num">' + UI.thou(q.drop) + ' m</b>' + (runs.length > 2 && q.drop === far ? '<small class="best">' + T('Längste') + '</small>' : '') + '</div></div>';
        }), 4, T('Alle {n} Abfahrten', { n: runs.length })));
        if (d.others.length) {
            var all = d.others.concat([{ me: true, name: T('Du'), drop: c.drop, km: c.dist / 1000 }]).sort(function (a, b) { return b.drop - a.drop; }), mx = Math.max(1, all[0].drop);
            o.push('<h2>' + T('Die Gruppe') + '</h2>' + all.map(function (q) { return '<div class="wind' + (q.me ? ' me' : '') + '"><span>' + esc(q.name) + '</span><i style="width:' + Math.round(100 * q.drop / mx) + '%"></i><span class="num">' + UI.thou(q.drop) + ' m' + (q.km !== undefined ? '<small>' + I18n.num(q.km, 1) + ' km</small>' : '') + '</span></div>'; }).join(''));
        }
        var sl = Object.keys(c.slopes).map(function (k) { return c.slopes[k]; }).filter(function (q) { return q.d > 250; }).sort(function (a, b) { return b.d - a.d; });
        if (sl.length) {
            o.push('<h2>' + T('Pisten') + '</h2>');
            if (mix > 200) o.push('<div class="mix">' + ['b', 'r', 's'].map(function (k) { return '<i style="width:' + (100 * c.by[k] / mix).toFixed(1) + '%;background:' + SkiMap.RUN[k] + (k === 's' ? ';box-shadow:inset 0 0 0 1px var(--field)' : '') + '"></i>'; }).join('') + '</div><div class="note">' + ['b', 'r', 's'].filter(function (k) { return c.by[k] > 100; }).map(function (k) { return I18n.num(c.by[k] / 1000, 1) + ' km ' + UI.color(k); }).join(', ') + '</div>');
            o.push(fold(sl.map(function (q) { return '<div class="srow">' + UI.badge(q.g) + '<span><b>' + esc(UI.label(q.g)) + '</b></span><div><b class="num">' + I18n.num(q.d / 1000, 1) + ' km</b></div></div>'; }), 4, T('Alle {n} Pisten', { n: sl.length })));
        }
        var n = {}; c.lifts.forEach(function (l) { (n[l.lift.id] = n[l.lift.id] || { l: l.lift, n: 0 }).n++; });
        var li = Object.keys(n).map(function (k) { return n[k]; }).sort(function (a, b) { return b.n - a.n; });
        if (li.length) { o.push('<h2>' + T('Lifte') + '</h2>'); o.push('<p class="liftline">' + li.map(function (q) { return '<span>' + esc(q.l.name) + (q.n > 1 ? ' <b class="num">' + q.n + '×</b>' : '') + '</span>'; }).join('') + '</p>'); }
        var lw = d.lw; if (lw && lw.pairs.length) {
            var own = lw.pairs.filter(function (q) { return q.me; }), rest = lw.pairs.filter(function (q) { return !q.me; }), row = function (q) { return '<div class="srow pair"><span><b>' + (q.me ? T('Du und {n}', { n: esc(q.b) }) : T('{a} und {b}', { a: esc(q.a), b: esc(q.b) })) + '</b><small class="num">' + T('{n} Min. zusammen', { n: UI.mins(q.ms / 1000) }) + '</small></span><div><b class="num">' + q.n + '×</b></div></div>'; };
            o.push('<h2>' + T('Zusammen im Lift') + '</h2>' + own.map(row).join('') + (lw.alone ? '<div class="srow pair"><span><b>' + T('Du allein') + '</b></span><div><b class="num">' + lw.alone + '×</b></div></div>' : '') + (own.length ? fold(rest.map(row), 0, T('Und die anderen')) : rest.map(row).join('')));
        }
        if (c.gapMs > 180000) o.push('<p class="note">' + T('Für {n} Min. fehlt der Standort. Dort zählt der kürzeste Weg über Pisten und Lifte.', { n: UI.mins(c.gapMs / 1000) }) + '</p>');
        o.push('<h2>' + T('Zeit') + '</h2><div class="srow"><span><b>' + T('Auf der Piste') + '</b></span><div><b class="num">' + UI.hours(c.skiMs) + '</b></div></div><div class="srow"><span><b>' + T('Im Lift') + '</b></span><div><b class="num">' + UI.hours(c.liftMs) + '</b></div></div><div class="srow"><span><b>' + T('Pause') + '</b></span><div><b class="num">' + UI.hours(c.restMs) + '</b></div></div>');
        return o.join('');
    }

    function mount(d, c, R, pts) {
        var box = document.getElementById('sumMap'), sl = document.getElementById('sumPos'), track = pts.filter(function (p, i) { return i % 2 === 0; }).map(function (p) { return R.frame.toXY(p.lat, p.lon); });
        var m = SkiMap.mount(box, { still: true }); m.set({ resort: R, track: track }); m.show(track, [26, 26, 26], 1500);
        if (!sl) return m;
        var ch = chart(c.prof);
        function show() {
            var t0 = c.prof[0].t, t = t0 + (c.prof[c.prof.length - 1].t - t0) * sl.value / N, q = c.prof[0]; c.prof.forEach(function (p) { if (p.t <= t) q = p; });
            document.getElementById('sumCur').setAttribute('d', 'M' + ch.x(q.t).toFixed(1) + ' 0V' + H); var dot = document.getElementById('sumDot'); dot.setAttribute('cx', ch.x(q.t).toFixed(1)); dot.setAttribute('cy', ch.y(q.h).toFixed(1));
            document.getElementById('sumT').textContent = UI.clock(q.t) + ', ' + UI.thou(q.h) + ' m'; document.getElementById('sumW').textContent = q.lift ? q.lift.name : q.run ? UI.label(q.run.grp) : '';
            m.set({ people: [{ lat: q.lat, lon: q.lon, me: true }] });
        }
        sl.oninput = show; show();
        return m;
    }

    /* Picture: ink on snow, the day as a mountain range */
    function picture(d, c, R) {
        var cw = 1080, chh = 1350, cv = document.createElement('canvas'), g = cv.getContext('2d'), F = "'Host Grotesk', system-ui, sans-serif"; cv.width = cw; cv.height = chh;
        function t(s, x, y, px, w, col, al) { g.font = w + ' ' + px + 'px ' + F; g.fillStyle = col; g.textAlign = al || 'left'; g.fillText(s, x, y); }
        g.fillStyle = '#c9f21d'; g.fillRect(0, 0, cw, chh);
        var s = UI.thou(c.drop), px = 420; g.font = '400 ' + px + 'px ' + F; while (g.measureText(s).width > 940) { px -= 10; g.font = '400 ' + px + 'px ' + F; }
        if ('letterSpacing' in g) g.letterSpacing = '-' + Math.round(px * .06) + 'px'; t(s, 54, 400, px, 400, '#0b0d0f'); if ('letterSpacing' in g) g.letterSpacing = '0px';
        t(T('Höhenmeter'), 66, 470, 44, 500, '#0b0d0f'); t(R.name + ', ' + UI.day(d.start), 1014, 470, 44, 500, '#0b0d0f', 'right');
        var p = c.prof; if (p.length > 3) { var lo = Math.min.apply(null, p.map(function (q) { return q.h; })), hi = Math.max.apply(null, p.map(function (q) { return q.h; })), t0 = p[0].t, t1 = p[p.length - 1].t; g.beginPath(); g.moveTo(0, 1080); p.forEach(function (q) { g.lineTo((q.t - t0) / (t1 - t0) * cw, 980 - (q.h - lo) / Math.max(200, hi - lo) * 380); }); g.lineTo(cw, chh); g.lineTo(0, chh); g.closePath(); g.fillStyle = '#0b0d0f'; g.fill(); }
        else { g.fillStyle = '#0b0d0f'; g.fillRect(0, 1000, cw, 350); }
        [[I18n.num(c.dist / 1000, 1), T('Pisten-km')], [c.count(), T('Abfahrten')], [Math.round(c.top * 3.6), T('km/h Spitze')]].forEach(function (q, i) { t(String(q[0]), 66 + i * 330, 1210, 92, 500, '#f3f4f4'); t(q[1], 66 + i * 330, 1264, 34, 400, '#a2aaaf'); });
        return new Promise(function (ok) { cv.toBlob(ok, 'image/png'); });
    }
    function share(d, c, R) {
        return picture(d, c, R).then(function (b) {
            if (window.Native && Native.on) return Native.sharePicture(b);
            var f = new File([b], 'slopeday.png', { type: 'image/png' });
            if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(function (e) { if (e.name !== 'AbortError') throw e; });
            var u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = 'slopeday.png'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 1500);
        });
    }
    return { html: html, mount: mount, share: share, picture: picture };
})();
