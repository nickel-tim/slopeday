/* ============================================================
 * ui.js -- small building blocks: icons, numbers, badges
 * ============================================================ */

var UI = (function () {
    'use strict';

    var ICON = {
        wait: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2', danger: 'M12 4L3 20h18zM12 10v4.5M12 17v.01',
        drink: 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10.5h2a2 2 0 0 1 0 4.5h-2M8.5 3v2.5M12.5 3v2.5',
        where: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5', last: 'M4 5l7 7-7 7M12 5l7 7-7 7', flag: 'M6 21V4h12l-3 4 3 4H6',
        ok: 'M5 12.5l4.5 4.5L19 7.5', off: 'M4 4l16 16M5 12.5a10 10 0 0 1 4-2.3M12 18v.01M8.5 15.5a5 5 0 0 1 5-1', arrow: 'M5 12h14M13 6l6 6-6 6', x: 'M6 6l12 12M18 6L6 18',
        up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', lift: 'M3 7L21 3M12 5v5M6 10h12v7a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3zM6 14h12', hut: 'M3 11l9-7 9 7M5.5 9.5V20h13V9.5M10 20v-6h4v6', me: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8M4 21c0-4 3.5-7 8-7s8 3 8 7'
    };
    function icon(k) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[k] + '"/></svg>'; }
    function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

    /* 1.655: with a point in German, a comma in English */
    function thou(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, I18n.lang() === 'de' ? '.' : ','); }
    function dist(m) { return m < 1000 ? Math.round(m / 10) * 10 + ' m' : I18n.num(m / 1000, m < 10000 ? 1 : 0) + ' km'; }
    function mins(s) { return Math.max(1, Math.round(s / 60)); }
    function hours(ms) { var m = Math.round(ms / 60000); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ' h'; }
    function clock(t) { var d = new Date(t); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); }
    function together(n) { return [T('allein'), T('zu zweit'), T('zu dritt'), T('zu viert'), T('zu fünft'), T('zu sechst'), T('zu siebt'), T('zu acht')][Math.max(1, n) - 1] || T('{n} Leute', { n: n }); }
    function day(t) {
        var d = new Date(t), now = new Date(), n = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
        return n === 0 ? T('Heute') : n === 1 ? T('Gestern') : d.toLocaleDateString(I18n.locale(), d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
    }

    var KIND = { cable: 'Seilbahn', gondola: 'Gondel', chair: 'Sessellift', drag: 'Schlepplift', carpet: 'Förderband' }, COLOR = { b: 'blau', r: 'rot', s: 'schwarz', f: 'Skiroute', c: 'Verbindung' };
    function kind(l) { return T(KIND[l.kind]); }
    function color(d) { return T(COLOR[d]); }
    /* A slope number in its colour, or the sign of a lift */
    function badge(w, sm) { return w.lift ? '<span class="badge lift' + (sm ? ' sm' : '') + '">' + icon('lift') + '</span>' : '<span class="badge ' + w.d + (sm ? ' sm' : '') + '">' + (w.ref ? esc(w.ref) : icon('down')) + '</span>'; }
    function label(g) { return g.name || (g.ref ? T('Piste {n}', { n: g.ref }) : T('Piste')); }
    function net(state, txt) { var el = document.getElementById('net'); el.hidden = state === 'online' || state === 'off'; el.className = state === 'err' ? 'err' : ''; document.getElementById('netTxt').textContent = txt; }

    return { icon: icon, escapeHtml: esc, thou: thou, dist: dist, mins: mins, hours: hours, clock: clock, together: together, day: day, kind: kind, color: color, badge: badge, label: label, net: net };
})();
