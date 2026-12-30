/* ============================================================
 * ui.js -- small building blocks: icons, numbers, badges
 * ============================================================ */

var UI = (function () {
    'use strict';

    var ICON = {
        chat: 'M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 11v.01M12 11v.01M16 11v.01',
        wait: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2', danger: 'M12 4L3 20h18zM12 10v4.5M12 17v.01',
        drink: 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10.5h2a2 2 0 0 1 0 4.5h-2M8.5 3v2.5M12.5 3v2.5',
        where: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5', last: 'M4 5l7 7-7 7M12 5l7 7-7 7', flag: 'M6 21V4h12l-3 4 3 4H6',
        ok: 'M5 12.5l4.5 4.5L19 7.5', play: 'M7 4.5v15l12-7.5z', home: 'M4 20h16M6 20V9l6-5 6 5v11M12 9v6M9.5 12.5L12 15l2.5-2.5', pen: 'M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z', star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
        sun: 'M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8', cloud: 'M7 18.5a4.2 4.2 0 0 1-.4-8.4A5.6 5.6 0 0 1 17.3 9.6a4.5 4.5 0 0 1-.3 8.9z',
        suncloud: 'M9 20a3.6 3.6 0 0 1-.3-7.2a4.8 4.8 0 0 1 9.2-.4a3.8 3.8 0 0 1-.4 7.6zM5.6 11.6a4 4 0 0 1 6.6-4.3M9 2.5v1.4M2.6 8.6h1.4M4.4 4.2l1 1M13.6 4.2l-1 1', snowing: 'M7 14.5a4 4 0 0 1-.4-8A5.4 5.4 0 0 1 17 6a4.3 4.3 0 0 1-.2 8.5zM8 18v.01M12 18v.01M16 18v.01M10 21v.01M14 21v.01',
        rain: 'M7 14.5a4 4 0 0 1-.4-8A5.4 5.4 0 0 1 17 6a4.3 4.3 0 0 1-.2 8.5zM8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3', off: 'M4 4l16 16M5 12.5a10 10 0 0 1 4-2.3M12 18v.01M8.5 15.5a5 5 0 0 1 5-1', arrow: 'M5 12h14M13 6l6 6-6 6', x: 'M6 6l12 12M18 6L6 18',
        up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', lift: 'M3 7L21 3M12 5v5M6 10h12v7a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3zM6 14h12', hut: 'M3 11l9-7 9 7M5.5 9.5V20h13V9.5M10 20v-6h4v6', me: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8M4 21c0-4 3.5-7 8-7s8 3 8 7'
    };
    function icon(k) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[k] + '"/></svg>'; }
    function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

    /* What somebody calls himself: up to 24 characters (emojis stay whole). short(): for the map and the video, "Maximilian M." */
    function nick(s) { return Array.from(String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 24).join('').trim(); }
    function short(s) { var l = Array.from(s); if (l.length <= 15) return s; var w = s.split(' '), a = Array.from(w[0]); return w.length > 1 && a.length <= 13 ? w[0] + ' ' + Array.from(w[w.length - 1])[0] + '.' : l.slice(0, 13).join('') + '…'; }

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

    /* Pages outside the app (tools/pages.py): always the ones on the website, the installed app does not carry them */
    var PAGES = { hilfe: 'help', datenschutz: 'privacy', 'konto-loeschen': 'delete-account', impressum: 'imprint' };
    function page(k) { return (window.Native && Native.on ? 'https://slopeday.nickeltim.de' : '') + '/' + (I18n.lang() === 'en' ? PAGES[k] : k); }

    /* "Send me an Aperol": the PayPal.Me link goes in here, e.g. 'https://paypal.me/name/6EUR'. Empty: the button only says thanks.
       Google Play allows it because all of it goes to one person and nobody gets anything digital for it: never unlock a feature,
       a badge or a thank-you in the app with it. Apple wants tips as an in-app purchase, so the iPhone app hides the button (css: .aperol). */
    var APEROL = 'https://www.paypal.com/paypalme/NickelTim/7.50EUR';

    return { nick: nick, short: short, aperol: APEROL, page: page, icon: icon, escapeHtml: esc, thou: thou, dist: dist, mins: mins, hours: hours, clock: clock, together: together, day: day, kind: kind, color: color, badge: badge, label: label, net: net };
})();
