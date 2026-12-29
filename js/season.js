/* ============================================================
 * season.js -- all ski days together: the season, the collected slopes, the heatmap
 * ============================================================
 *   #v-days    your statistics: one season or all of them, sums, day by day, records, favourite slopes, collected slopes
 *   #v-slopes  one resort: the slopes you, your group or everybody ski, as a heatmap
 *
 * "You" and "group" are worked out on this phone. "Everybody" comes from the server (js/account.js) and holds
 * only people who switched it on, and only slopes that at least 5 of them skied.
 * A season runs from July to June.
 * ============================================================ */

var Season = (function () {
    'use strict';

    var cfg = null, pick = null, tab = 'me', map = null, sheet = null, res = null, crewOf = null, all = {}, tapped = null, cards = [];
    function $(id) { return document.getElementById(id); }
    function esc(s) { return UI.escapeHtml(s); }
    function year(t) { var d = new Date(t); return d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; }
    function name(y) { return T('Saison {a}', { a: String(y).slice(2) + '/' + String(y + 1).slice(2) }); }
    function sum(l, k) { return l.reduce(function (a, d) { return a + (d[k] || 0); }, 0); }
    function most(l, k) { return l.reduce(function (a, d) { return !a || (d[k] || 0) > (a[k] || 0) ? d : a; }, null); }
    function resName(k) { var r = Resorts.list().filter(function (q) { return q.key === k; })[0]; return r ? r.name : k; }

    /* Slopes of a resort -> how often, over all days */
    function mine(key, days) { var o = {}; (days || Days.known()).forEach(function (d) { if (d.resort === key) Object.keys(d.sl || {}).forEach(function (k) { o[k] = (o[k] || 0) + d.sl[k]; }); }); return o; }
    function group(key) {
        var o = {}, n = 0;
        Days.known().forEach(function (d) {
            if (d.resort !== key || d.who < 2) return; var x = Days.get(d.id), l = x ? x.others.filter(function (q) { return q.sl; }) : []; if (!l.length) return; n++;
            l.concat([{ sl: d.sl || {} }]).forEach(function (q) { Object.keys(q.sl).forEach(function (k) { o[k] = (o[k] || 0) + q.sl[k]; }); });
        });
        return { n: n, sl: o };
    }
    function whole(R) { return R._named || (R._named = R.groups.filter(Days.named)); }
    function got(R, sl) { return whole(R).filter(function (g) { return sl[g.key]; }); }
    /* counts per slope -> colours for the map */
    function warmth(R, sl) { var l = got(R, sl), mx = l.reduce(function (a, g) { return Math.max(a, sl[g.key]); }, 1), v = {}; l.forEach(function (g) { v[g.id] = sl[g.key] / mx; }); return SkiMap.heat(R, v); }
    /* Slopes of this day that you had never skied before it */
    function first(d) { var R = Resorts.get(d.resort), had = mine(d.resort, Days.known().filter(function (q) { return q.start < d.start && q.id !== d.id; })), sl = d.sl || {}; return got(R, sl).filter(function (g) { return !had[g.key]; }); }

    /* ---------------- The season ---------------- */
    function fast(s) { var d = most(s, 'top'); return d && d.top ? Math.round(d.top * 3.6) : 0; }
    /* Slopes you ski most, and how much of it is blue, red, black (length of the slope times how often) */
    function loved(s) {
        var l = [], by = { b: 0, r: 0, s: 0 }; s.map(function (d) { return d.resort; }).filter(function (k, i, a) { return a.indexOf(k) === i && Resorts.has(k); }).forEach(function (k) { var R = Resorts.get(k), sl = mine(k, s); got(R, sl).forEach(function (g) { l.push({ g: g, n: sl[g.key], k: k }); if (by[g.d] !== undefined) by[g.d] += g.len * sl[g.key]; }); });
        if (!l.length) return ''; l.sort(function (a, b) { return b.n - a.n || b.g.len - a.g.len; }); var mix = by.b + by.r + by.s, c = ['b', 'r', 's'].filter(function (k) { return by[k] > 0; });
        return '<h2>' + T('Lieblingspisten') + '</h2>' + l.slice(0, 5).map(function (q) { return '<button class="lrun" data-slopes="' + q.k + '">' + UI.badge(q.g) + '<span><b>' + esc(UI.label(q.g)) + '</b><small>' + esc(resName(q.k)) + '</small></span><span class="lv num">' + q.n + '×</span></button>'; }).join('') +
            (mix ? '<h2>' + T('Deine Farben') + '</h2><div class="mix">' + c.map(function (k) { return '<i style="width:' + (100 * by[k] / mix).toFixed(1) + '%;background:' + SkiMap.RUN[k] + (k === 's' ? ';box-shadow:inset 0 0 0 1px var(--field)' : '') + '"></i>'; }).join('') + '</div><div class="note num">' + c.map(function (k) { return Math.round(100 * by[k] / mix) + ' % ' + UI.color(k); }).join(', ') + '</div>' : '');
    }
    /* The three numbers on the profile page */
    function card(el) {
        var l = Days.list(); function n(v, t) { return '<span><b class="num">' + v + '</b><small>' + t + '</small></span>'; }
        el.innerHTML = '<em>' + T('Deine Statistik') + UI.icon('arrow') + '</em>' + (l.length ? '<div>' + n(l.length, l.length === 1 ? T('Skitag') : T('Skitage')) + n(UI.thou(sum(l, 'drop')), T('Höhenmeter')) + n(fast(l) || '–', T('km/h Spitze')) + '</div>' : '<small>' + T('Nach deinem ersten Skitag stehen hier deine Zahlen.') + '</small>');
    }
    function line() { var l = Days.list(); if (!l.length) return null; var y = year(l[0].start), s = l.filter(function (d) { return year(d.start) === y; }); return { t: name(y), v: (s.length === 1 ? T('1 Tag') : T('{n} Tage', { n: s.length })) + ', ' + UI.thou(sum(s, 'drop')) + ' m' }; }
    function draw() {
        var l = Days.known(), ys = l.map(function (d) { return year(d.start); }).filter(function (y, i, a) { return a.indexOf(y) === i; }); if (ys.indexOf(pick) < 0 && !(pick === 'all' && ys.length > 1)) pick = ys.length ? ys[0] : null;
        var s = l.filter(function (d) { return pick === 'all' || year(d.start) === pick; });
        $('daysTitle').textContent = pick === null ? T('Deine Statistik') : pick === 'all' ? T('Alle Saisons') : name(pick);
        if (!l.length) { cards = []; $('season').innerHTML = ''; $('dayList').innerHTML = '<div class="empty">' + T('Noch kein Skitag. Nach dem ersten stehen hier deine Höhenmeter, Rekorde und Lieblingspisten.') + '</div>'; return; }
        function tile(v, t) { return '<div class="sumtile"><b class="num">' + v + '</b><span>' + t + '</span></div>'; }
        function rec(t, d, v) { return '<button class="srow rec" data-day="' + d.id + '"><span><b>' + t + '</b><small>' + esc(resName(d.resort)) + ', ' + UI.day(d.start) + '</small></span><div><b class="num">' + v + '</b></div></button>'; }
        var drop = sum(s, 'drop'), h = ys.length > 1 ? '<div class="chips hscroll">' + ys.map(function (y) { return '<button data-season="' + y + '"' + (y === pick ? ' class="on"' : '') + '>' + name(y) + '</button>'; }).join('') + '<button data-season="all"' + (pick === 'all' ? ' class="on"' : '') + '>' + T('Gesamt') + '</button></div>' : '';
        h += '<div class="seabig"><b class="num">' + UI.thou(drop) + '</b><span>' + (s.length === 1 ? T('Höhenmeter an einem Tag') : T('Höhenmeter an {n} Tagen', { n: s.length })) + '</span></div>';
        h += '<div class="sumgrid">' + tile(I18n.num(sum(s, 'km'), sum(s, 'km') < 100 ? 1 : 0), T('Pisten-km')) + tile(sum(s, 'runs'), T('Abfahrten')) + tile(I18n.num(drop / 8849, 1) + '×', T('Mount Everest')) + tile(fast(s) || '–', T('km/h Spitze')) + tile(UI.thou(drop / s.length), T('Höhenmeter pro Tag')) + tile(I18n.num(sum(s, 'dur') / 3600000, 0), T('Stunden am Berg')) + '</div>';
        if (s.length > 1) { var bars = s.slice(0, 24).reverse(), mxd = Math.max(1, most(bars, 'drop').drop); h += '<h2>' + T('Tag für Tag') + '</h2><div class="daybars">' + bars.map(function (d) { return '<button data-day="' + d.id + '"' + (d.drop === mxd ? ' class="top"' : '') + ' aria-label="' + esc(UI.day(d.start) + ', ' + UI.thou(d.drop) + ' m') + '"><i style="height:' + Math.max(3, Math.round(100 * d.drop / mxd)) + '%"></i></button>'; }).join('') + '</div><div class="barends"><span>' + UI.day(bars[0].start) + '</span><span>' + UI.day(bars[bars.length - 1].start) + '</span></div>'; }
        var keys = l.map(function (d) { return d.resort; }).filter(function (k, i, a) { return a.indexOf(k) === i && Resorts.has(k); });
        h += '<h2>' + T('Gesammelte Pisten') + '</h2>' + keys.map(function (k) { var R = Resorts.get(k), n = got(R, mine(k, l)).length, m = whole(R).length; return '<button class="colcard" data-slopes="' + k + '"><i class="colmap"></i><span><b>' + esc(R.name) + '</b><small class="num">' + T('{a} von {b}', { a: n, b: m }) + '</small></span><i class="colbar"><i style="width:' + (100 * n / m).toFixed(1) + '%"></i></i></button>'; }).join('');
        if (s.length > 1) { var a = most(s, 'drop'), b = most(s, 'best'), c = most(s, 'runs'); h += '<h2>' + T('Rekorde') + '</h2>' + rec(T('Bester Tag'), a, UI.thou(a.drop) + ' m') + (b.best ? rec(T('Längste Abfahrt'), b, UI.thou(b.best) + ' m') : '') + rec(T('Meiste Abfahrten'), c, c.runs) + (most(s, 'top').top ? rec(T('Schnellster Moment'), most(s, 'top'), fast(s) + ' km/h') : ''); }
        h += loved(s);
        var mt = {}; s.forEach(function (d) { Object.keys(d.mate || {}).forEach(function (n) { mt[n] = (mt[n] || 0) + d.mate[n]; }); }); var ml = Object.keys(mt).sort(function (a, b) { return mt[b] - mt[a]; }).slice(0, 5); if (ml.length) h += '<h2>' + T('Im Lift mit') + '</h2>' + ml.map(function (n) { return '<div class="wind"><span>' + esc(n) + '</span><i style="width:' + Math.round(100 * mt[n] / mt[ml[0]]) + '%"></i><span class="num">' + mt[n] + '×</span></div>'; }).join('');
        $('season').innerHTML = h + '<h2>' + T('Alle Tage') + '</h2>';
        cards = keys.map(function (k, i) { var R = Resorts.get(k), m = SkiMap.mount(document.querySelectorAll('#season .colmap')[i], { still: true, bare: true }); m.set({ resort: R, heat: warmth(R, mine(k, l)) }); m.fit(k === 'kitzbuehel' ? R.box('ABCD') : R.box(), [14, 14, 14]); return m; });
        $('dayList').innerHTML = s.map(function (x) { return '<button class="dayrow" data-day="' + x.id + '"><span><b>' + esc(resName(x.resort)) + '</b><small>' + UI.day(x.start) + ' ' + UI.together(x.who) + ', ' + (x.runs === 1 ? T('1 Abfahrt') : T('{n} Abfahrten', { n: x.runs })) + '</small></span><strong class="num">' + UI.thou(x.drop) + '<small> m</small></strong></button>'; }).join('');
    }

    /* ---------------- One resort: the heatmap ---------------- */
    function open(key) {
        res = Resorts.get(key); tapped = null;
        if (!map) {
            sheet = Sheet.make($('slopeSheet'), { changed: function () { if (map && !map.moved()) fit(); } });
            map = SkiMap.mount($('slopeMap'), { tilt: true, onMove: function () { sheet.close(); }, reserve: function (H) { return [[0, 0, 250, 122], [-90, 0, 90, 156], [0, H - sheet.height(), 0, 900]]; }, onPick: function (q) { tapped = q && q.group && Days.named(q.group) ? q.group : null; map.set({ pick: tapped }); show(); } });
        }
        map.free(); sheet.fresh(); sheet.open(); map.set({ resort: res, pick: null }); $('slopeName').textContent = res.name; show(); requestAnimationFrame(fit);
    }
    /* Where you have been, with some mountain around it; with next to nothing the whole resort */
    function fit() {
        var l = got(res, mine(res.key)); if (l.length > 2) { map.show([].concat.apply([], l.map(function (g) { return [].concat.apply([], g.runs.map(function (r) { return r.pts; })); })), [130, 24, sheet.height() + 24], 3600); return; }
        map.fit(res.key === 'kitzbuehel' ? res.box('ABCD') : res.box(), [120, 24, sheet.height() + 20]);
    }
    function show() {
        document.querySelectorAll('[data-heat]').forEach(function (b) { b.classList.toggle('on', b.dataset.heat === tab); });
        var R = res, me = mine(R.key), n = got(R, me).length, sl = me, h = '', unit = '×'; $('slopeSub').textContent = T('{a} von {b} Pisten gesammelt', { a: n, b: whole(R).length });
        if (tab === 'me') h = n ? '' : T('Jede Piste, die du fährst, bekommt hier Farbe. Je öfter, desto kräftiger.');
        else if (tab === 'group') { var g = group(R.key), tg = Crew.together(cfg.room(), R); crewOf = tg; sl = {}; Object.keys(tg.all).concat(Object.keys(g.sl)).forEach(function (k) { sl[k] = g.sl[k] || 1; }); if (tg.who.length > 1) h = T('Zusammen habt ihr {a} von {b} Pisten.', { a: got(R, tg.all).length, b: whole(R).length }); else h = g.n ? g.n === 1 ? T('Ihr alle zusammen, an einem Skitag.') : T('Ihr alle zusammen, an {n} Skitagen.', { n: g.n }) : T('Nach dem nächsten Skitag mit anderen siehst du hier, wo ihr am meisten fahrt.'); }
        else {
            var a = all[R.key]; sl = a && a.g || {}; unit = '';
            if (a === undefined) { all[R.key] = 'wait'; Account.heat(R.key).then(function (v) { all[R.key] = v; if (tab === 'all' && res === R) show(); if (!v) delete all[R.key]; }); }
            h = a === undefined || a === 'wait' ? T('Wird geladen …') : !a ? T('Keine Verbindung.') : a.people ? T('Aus den Skitagen von {n} Leuten.', { n: a.people }) : T('Noch machen zu wenige mit. Ab {n} Leuten erscheint hier, wo alle fahren.', { n: a.min });
        }
        var l = got(R, sl).sort(function (x, y) { return sl[y.key] - sl[x.key]; }), w = warmth(R, sl); map.set({ heat: w });
        var t = tapped, tv = t && sl[t.key];
        $('slopeText').innerHTML = t ? '<span class="tapped">' + UI.badge(t) + '<b>' + esc(UI.label(t)) + '</b><em>' + (tab === 'all' ? tv ? T('beliebt: {n} von 10', { n: tv }) : T('noch keine Daten') : tv ? T('{n}× gefahren', { n: tv }) : T('noch nie gefahren')) + '</em></span>' : (h ? '<p>' + h + '</p>' : '') + (l.length ? '<span class="heatkey"><em>' + T('selten') + '</em>' + [0, 1, 2, 3, 4].map(function (i) { return '<i class="h' + i + '"></i>'; }).join('') + '<em>' + T('oft') + '</em></span>' : '');
        var acc = Account.me(), ppl = tab === 'group' && crewOf && crewOf.who.length > 1 ? '<div class="withwho">' + crewOf.who.map(function (p) { return '<div class="wind' + (p.me ? ' me' : '') + '"><span>' + esc(p.name) + '</span><i style="width:' + Math.round(100 * p.n / Math.max(1, crewOf.who[0].n)) + '%"></i><span class="num">' + p.n + '</span></div>'; }).join('') + '</div>' : '';
        $('slopeList').innerHTML = ppl + (tab === 'all' && Account.ready() ? acc ? '<button class="switchrow" data-heatin aria-pressed="' + (acc.heat ? 'true' : 'false') + '"><span><b>' + T('Mitmachen') + '</b><small>' + T('Zählt mit, welche Pisten du fährst. Ohne Namen, ohne Uhrzeit, ohne Spur.') + '</small></span><i class="switch"></i></button>' : '<button class="row" data-go="account"><span>' + T('Mitmachen') + '</span><b class="mut">' + T('mit Konto') + '</b></button>' : '') +
            l.slice(0, 12).map(function (g, i) { return '<button class="lrun" data-slope="' + g.id + '"><span class="rank num">' + (i + 1) + '</span>' + UI.badge(g) + '<span class="grow"><b>' + esc(UI.label(g)) + '</b></span><span class="lv num">' + (unit ? sl[g.key] + unit : '<i class="heatbar"><i style="width:' + sl[g.key] * 10 + '%"></i></i>') + '</span></button>'; }).join('');
        sheet.fresh();
    }
    function init(c) {
        cfg = c;
        $('v-days').addEventListener('click', function (e) { var b = e.target.closest('[data-season],[data-slopes]'); if (!b) return; if (b.dataset.season) { pick = b.dataset.season === 'all' ? 'all' : +b.dataset.season; draw(); $('v-days').scrollTop = 0; } else { tab = 'me'; cfg.open(b.dataset.slopes); } });
        $('v-slopes').addEventListener('click', function (e) {
            var b = e.target.closest('[data-heat],[data-slope],[data-heatin]'); if (!b) return;
            if (b.dataset.heat) { tab = b.dataset.heat; tapped = null; map.set({ pick: null }); show(); }
            else if (b.dataset.slope) { tapped = res.groups.filter(function (g) { return g.id === b.dataset.slope; })[0]; map.set({ pick: tapped }); show(); map.show([].concat.apply([], tapped.runs.map(function (r) { return r.pts; })), [130, 50, sheet.height() + 30], 1100); }
            else { b.disabled = true; Account.setHeat(!Account.me().heat).then(function (r) { if (r.error) alert(r.error); delete all[res.key]; show(); }); }
        });
    }
    return { whole: whole, mine: mine, init: init, card: card, draw: draw, line: line, open: open, resort: function () { return res; }, first: first, progress: function (R) { return T('{a} von {b}', { a: got(R, mine(R.key)).length, b: whole(R).length }); }, redraw: function () { cards.forEach(function (m) { m.draw(); }); if (map) { map.relabel(); map.draw(); } } };
})();
