/* ============================================================
 * weather.js -- weather, snow and avalanche danger of a resort (#v-now)
 * ============================================================
 * Comes from our own server (api/now.js), which asks GeoSphere Austria and the avalanche services. The last answer stays
 * on the phone: without a network it is shown with its time, and not at all once it is too old to be of use.
 * Which lifts are open is not in it: the resorts do not allow their data to be used. Instead people of the group can
 * mark what is closed (app.js).
 * ============================================================ */

var Weather = (function () {
    'use strict';

    var data = {}, asked = {}, cfg = null, R = null, HOUR = 3600000;
    var BASE = Native.on ? Native.base().replace(/\/$/, '') : '';
    function $(id) { return document.getElementById(id); }
    function esc(s) { return UI.escapeHtml(s); }
    function old(k) { try { return JSON.parse(localStorage.getItem('ski:now:' + k)); } catch (e) { return null; } }

    /* What is known about a resort, as far as it still holds */
    function get(k) {
        var d = data[k] || (data[k] = old(k)); if (!d || !d.t) return null; var t = Date.now(), o = { t: d.t };
        if (d.top) o.top = d.top; if (d.hours && t - d.t < 8 * HOUR) { o.hours = d.hours.filter(function (h) { return h.t > t - HOUR; }); if (o.hours.length < 3) delete o.hours; }
        if (d.now && t - d.now.t < 3 * HOUR) o.now = d.now; if (d.snow && t - d.snow.t < 40 * HOUR) o.snow = d.snow; if (d.av && t < d.av.until) o.av = d.av; return o.hours || o.now || o.snow || o.av ? o : null;
    }
    /* Ask again, at most every ten minutes */
    function load(k) {
        if (Date.now() - (asked[k] || 0) < 600000) return; asked[k] = Date.now();
        fetch(BASE + '/api/now?r=' + encodeURIComponent(k)).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
            if (!d || !d.t) { asked[k] = Date.now() - 540000; return; } data[k] = d; try { localStorage.setItem('ski:now:' + k, JSON.stringify(d)); } catch (e) {} if (cfg) cfg.changed(k); if (R && R.key === k) draw();
        }).catch(function () { asked[k] = Date.now() - 540000; });
    }
    function deg(c) { var v = Math.round(c); return (v < 0 ? '−' + -v : v === 0 ? '0' : String(v)) + '°'; }
    function temp(d) { return d.now ? d.now.c : d.hours ? d.hours[0].c : null; }
    function icon(h) { return UI.icon(h.s >= .3 && h.s >= h.r ? 'snowing' : h.r >= .3 ? 'rain' : h.k < 30 ? 'sun' : h.k < 75 ? 'suncloud' : 'cloud'); }
    function word(h) { return h.s >= 2 ? T('starker Schneefall') : h.s >= .3 && h.s >= h.r ? T('Schneefall') : h.r >= .3 ? T('Regen') : h.k < 30 ? T('sonnig') : h.k < 75 ? T('teils sonnig') : T('bewölkt'); }
    /* One line for the home page and the resort */
    function line(k) { var d = get(k); if (!d) return ''; var c = temp(d), o = []; if (c !== null) o.push(deg(c)); if (d.snow && d.snow.h >= 1400) o.push(T('{n} cm Schnee', { n: d.snow.cm })); return o.join(', '); }
    var NAME = ['', 'gering', 'mäßig', 'erheblich', 'groß', 'sehr groß'];
    function level(n) { return T(NAME[n]); }
    function worst(a) { return Math.max(a.high, a.low); }

    /* Something to know before or during the day: { id, title, text } */
    function warning(k, hours) {
        var d = get(k), t = Date.now(); if (!d || !d.hours) return null; var l = d.hours.filter(function (h) { var o = new Date(h.t).getHours(); return h.t < t + (hours || 10) * HOUR && o >= 8 && o <= 16; });
        var g = l.filter(function (h) { return h.g >= 70; })[0]; if (g) return { id: 'g' + new Date(g.t).getDate(), title: T('Sturm ab {h} Uhr', { h: new Date(g.t).getHours() }), text: T('Böen bis {n} km/h. Lifte können stehen bleiben.', { n: l.reduce(function (m, h) { return Math.max(m, h.g || 0); }, 0) }) };
        var s = l.reduce(function (m, h) { return m + h.s; }, 0); if (s >= 15) return { id: 's' + new Date(t).getDate(), title: T('Viel Neuschnee'), text: T('Etwa {n} cm bis zum Abend. Die Sicht kann schlecht werden.', { n: Math.round(s) }) };
        return null;
    }

    function strip(l) {
        return '<div class="hours hscroll">' + l.map(function (h) { return '<div><small class="num">' + new Date(h.t).getHours() + '</small>' + icon(h) + '<b class="num">' + deg(h.c) + '</b><small class="num' + (h.g >= 50 ? ' windy' : '') + '">' + (h.g === null ? '–' : h.g) + '</small><small class="num fresh">' + (h.s >= .5 ? Math.round(h.s) + ' cm' : '') + '</small></div>'; }).join('') + '</div>';
    }
    function draw() {
        var d = get(R.key), h = ''; $('nowName').textContent = R.name; $('nowPlace').textContent = d && d.top ? T('Vorhersage für {n}, {h} m', { n: d.top.name, h: UI.thou(d.top.h) }) : '';
        if (!d) { $('nowBody').innerHTML = '<p class="lead">' + (Date.now() - (asked[R.key] || 0) < 9000 ? T('Wird geladen …') : T('Gerade keine Wetterdaten.')) + '</p>' + open(); return; }
        var c = temp(d), first = d.hours && d.hours[0], t = Date.now(), dayOf = function (x) { return new Date(x).toDateString(); }, day = function (x) { return d.hours ? d.hours.filter(function (q) { var o = new Date(q.t).getHours(); return dayOf(q.t) === dayOf(x) && o >= 7 && o <= 18; }) : []; };
        if (c !== null) h += '<div class="seabig"><b class="num">' + deg(c) + '</b><span>' + (first ? word(first) : '') + (d.now ? (first ? ', ' : '') + T('gemessen {h} Uhr', { h: UI.clock(d.now.t) }) : '') + '</span></div>';
        var soon = d.hours ? d.hours.filter(function (q) { return q.t < t + 24 * HOUR; }) : [], fresh = Math.round(soon.reduce(function (m, q) { return m + q.s; }, 0)), gust = soon.reduce(function (m, q) { return Math.max(m, q.g || 0); }, 0);
        function tile(v, u, l) { return '<div class="sumtile"><b class="num">' + v + '<em>' + u + '</em></b><span>' + l + '</span></div>'; }
        h += '<div class="sumgrid nowgrid">' + (d.snow ? tile(d.snow.cm, 'cm', T('Schnee, {n}', { n: esc(d.snow.at) + ' ' + UI.thou(d.snow.h) + ' m' })) : '') + (soon.length ? tile(fresh < 1 ? 0 : fresh, 'cm', T('Neuschnee in 24 Std.')) + tile(gust, 'km/h', T('stärkste Böe')) : '') + '</div>';
        var a = d.av; if (a) h += '<h2>' + T('Lawinengefahr') + '</h2><div class="avbox"><i class="av av' + a.high + '">' + a.high + '</i><div><b>' + level(a.high) + (a.split ? ' ' + (a.split === 'wald' ? T('ab der Waldgrenze') : T('ab {n} m', { n: UI.thou(a.split) })) : '') + '</b>' + (a.split && a.low !== a.high ? '<small>' + T('darunter {n}, {w}', { n: a.low, w: level(a.low) }) + '</small>' : '') + '</div></div><p class="note">' + T('Gilt abseits der gesicherten Pisten, bis {d}.', { d: UI.day(a.until) + ', ' + UI.clock(a.until) }) + ' <a href="' + esc(a.link) + '" target="_blank" rel="noopener">' + T('Lies den ganzen Bericht, bevor du eine Piste verlässt.') + '</a></p>';
        var td = day(t), tm = day(t + 24 * HOUR); if (td.length) h += '<h2>' + T('Heute') + '</h2>' + strip(td); if (tm.length) h += '<h2>' + T('Morgen') + '</h2>' + strip(tm);
        if (td.length || tm.length) h += '<p class="note">' + T('Unter den Grad stehen die Böen in km/h, darunter der Neuschnee pro Stunde.') + '</p>';
        $('nowBody').innerHTML = h + open() + '<p class="note src">' + T('Stand {t}. Wetter und Schneehöhe: GeoSphere Austria. Lawinen: {w}. Beide CC BY 4.0, gekürzt und gerundet.', { t: UI.day(d.t) + ', ' + UI.clock(d.t), w: a ? esc(a.who) : T('Lawinenwarndienste') }) + '</p>';
    }
    function open() {
        var l = cfg.shut(R); return '<h2>' + T('Was ist offen?') + '</h2>' + (l.length ? '<div class="shutlist">' + l.map(function (q) { return '<div class="srow">' + UI.badge(q.what) + '<span><b>' + esc(q.name) + '</b><small>' + T('zu, sagt {n} um {t}', { n: esc(q.by), t: UI.clock(q.t) }) + '</small></span><button class="btn line small" data-reopen="' + esc(q.key) + '">' + T('Wieder offen') + '</button></div>'; }).join('') + '</div>' : '<p class="note">' + T('Steht ein Lift oder ist eine Piste gesperrt? Tippe sie auf der Karte an und dann auf „Ist zu“. Deine Gruppe sieht es, und Routen machen einen Bogen darum.') + '</p>') +
            '<a class="row" href="' + R.web + '" target="_blank" rel="noopener"><span>' + T('Meldung des Skigebiets') + '</span><b class="mut">' + esc(R.web.replace(/^https?:\/\/(www\.)?/, '')) + '</b></a>';
    }
    function show(r) { R = r; load(r.key); draw(); setTimeout(function () { if (R === r && !get(r.key)) draw(); }, 9500); }
    /* c: { changed(key), shut(R) -> [{ key, what, name, by, t }] } */
    function init(c) { cfg = c; }
    return { init: init, load: load, get: get, line: line, warning: warning, show: show, redraw: function () { if (R) draw(); }, worst: worst };
})();
