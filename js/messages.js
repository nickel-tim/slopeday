/* ============================================================
 * messages.js -- short messages by one tap, without typing
 * ============================================================
 * Nobody types with gloves on. Six large tiles; an ordinary message is a note, an urgent one takes
 * the whole screen. On the wire there is only a CODE ("drink"), encrypted like the positions, sent
 * twice because the channel gives no receipt. "Help" needs two taps and then shows what the rescue
 * service will ask: where you are, in words and as coordinates.
 * ============================================================ */

var Msg = (function () {
    'use strict';

    var CODES = {
        wait:    { i: 'wait',   t: 'Warten' },
        where:   { i: 'where',  t: 'Wo bleibt ihr?' },
        drink:   { i: 'drink',  t: 'Einkehren?' },
        last:    { i: 'last',   t: 'Letzte Abfahrt' },
        danger:  { i: 'danger', t: 'Vorsicht',  urgent: true },
        help:    { i: 'danger', t: 'Hilfe',     urgent: true, confirm: true },
        ok:      { i: 'ok',     t: 'Alles klar' }
    };
    var GRID = ['wait', 'where', 'drink', 'last', 'danger', 'help'];

    var COOLDOWN_MS = 2500, ARM_MS = 3000, MAX_AGE_MS = 90000, SHOW_MS = 6000, FULL_MS = 25000;

    var cfg = null, seen = {}, lastFrom = {}, cooldownUntil = 0, armed = null, armTimer = null, fullTimer = null, fullFrom = null;

    function $(id) { return document.getElementById(id); }
    function esc(s) { return UI.escapeHtml(s); }
    function known(code) { return Object.prototype.hasOwnProperty.call(CODES, code); }
    function text(code) { return known(code) ? T(CODES[code].t) : code; }

    /* ---------------- Note at the top ---------------- */
    function banner(who, what, ic) {
        var box = $('msgBanner'), el = document.createElement('div');
        el.className = 'msgi'; el.setAttribute('role', 'alert');
        el.innerHTML = UI.icon(ic) + '<span><b>' + esc(who) + '</b><span>' + esc(what) + '</span></span>';
        function close() { if (el.parentNode) el.parentNode.removeChild(el); }
        el.addEventListener('click', close);
        box.appendChild(el);
        while (box.children.length > 2) box.removeChild(box.firstChild);
        setTimeout(close, SHOW_MS);
    }

    /* ---------------- Whole screen ---------------- */
    function hideFull() { $('msgFull').hidden = true; clearTimeout(fullTimer); fullFrom = null; }
    function full(code, title, txt, acts, ms) {
        $('mfIcon').innerHTML = UI.icon(CODES[code].i); $('mfTitle').textContent = title; $('mfText').innerHTML = txt; $('mfActs').innerHTML = acts;
        $('msgPanel').hidden = true; $('msgFull').hidden = false; $('msgBanner').innerHTML = '';
        clearTimeout(fullTimer); if (ms) fullTimer = setTimeout(hideFull, ms);
    }
    function whereText(name, id) {
        var g = cfg.place ? cfg.place(id) : '';
        return esc(name) + (g ? '<br>' + esc(g) : '');
    }

    /* ---------------- Receiving ---------------- */
    /* m: { i, n, q, mid, t } from the decrypted channel */
    function receive(m) {
        if (!m || !known(m.q) || !m.i) return false;
        var now = Date.now();
        if (typeof m.t === 'number' && Math.abs(now - m.t) > MAX_AGE_MS) return false;    // old (repetition, clock wrong)
        if (m.mid) { if (seen[m.mid]) return false; seen[m.mid] = now; }                   // repetition of the same message
        // do not show the same message from the same sender continuously (wild tapping)
        var k = m.i + '|' + m.q;
        if (lastFrom[k] && now - lastFrom[k] < 4000) return false;
        lastFrom[k] = now;
        var keys = Object.keys(seen);
        if (keys.length > 200) keys.slice(0, 100).forEach(function (x) { delete seen[x]; });

        var c = CODES[m.q], name = (typeof m.n === 'string' && m.n) ? m.n.slice(0, 14) : T('Mitfahrer');
        if (c.urgent) {
            fullFrom = m.i;
            full(m.q, m.a ? T('Sturz?') : text(m.q), whereText(name, m.i) + (m.a ? '<br><small class="mywhere">' + T('Nach einem Sturz antwortet niemand auf dem Handy. Ruft an oder fahrt hin.') + '</small>' : ''),
                 '<button class="btn go mid" data-mf="map">' + T('Auf der Karte zeigen') + '</button><button class="btn line" data-mf="close">' + T('Verstanden') + '</button>' + (m.q === 'help' ? '<a class="btn line" href="tel:140">' + T('Bergrettung 140 anrufen') + '</a>' : ''), m.q === 'help' ? 0 : FULL_MS);
        } else banner(name, text(m.q), c.i);
        if (cfg && cfg.log) cfg.log(m.i, name, m.q, now);
        if (window.Native && Native.on) { Native.buzz(c.urgent); var at = cfg && cfg.place ? cfg.place(m.i) : ''; Native.notify(name, (m.a ? T('Sturz? Antwortet nicht.') : text(m.q)) + (at ? '\n' + at : ''), c.urgent); }
        else if (navigator.vibrate) { try { navigator.vibrate(c.urgent ? [200, 80, 200, 80, 200] : [90]); } catch (x) {} }
        return true;
    }

    /* ---------------- Sending ---------------- */
    function newMid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

    function disarm() { if (armed === null) return; armed = null; clearTimeout(armTimer); renderButtons(); }

    function send(code) {
        if (!known(code)) return;
        var c = CODES[code], now = Date.now();
        if (now < cooldownUntil) return;
        if (c.confirm && armed !== code) {                       // first tap: only arm it
            disarm(); armed = code; renderButtons();
            armTimer = setTimeout(disarm, ARM_MS);
            return;
        }
        disarm();
        cooldownUntil = now + COOLDOWN_MS;
        var res = cfg.send(code, newMid());                      // 'sent' | 'sim' | 'offline'
        $('msgPanel').hidden = true;
        if (code === 'help') {                                   // the group knows; an ambulance does not
            helpSent(res);
        } else if (res === 'offline') banner(T('Nicht gesendet'), T('Kein Netz'), 'off');
        else banner(res === 'sim' ? T('In der Demo geht nichts raus') : T('An alle gesendet'), text(code), c.i);
        if (res !== 'offline' && cfg.log) cfg.log(cfg.meId(), cfg.meName(), code, now);
    }

    /* What the one who calls for help sees. asked: he pressed it himself, otherwise it went out after a fall */
    function helpSent(res) {
        full('help', T('Hilfe'), (res === 'offline' ? T('Kein Netz: Die Gruppe hat nichts bekommen.') : T('Deine Gruppe weiß Bescheid. Die Bergrettung rufst du selbst.')) + '<br><small class="mywhere">' + esc(cfg.mine ? cfg.mine() : '') + '</small>',
                 (res === 'sim' ? '' : '<a class="btn go mid" href="tel:140">' + T('Bergrettung 140 anrufen') + '</a><a class="btn line" href="tel:112">' + T('112 anrufen') + '</a>') + '<button class="btn line" data-mf="close">' + T('Schließen') + '</button>', 0);
    }

    /* ---------------- Tiles ---------------- */
    function renderButtons() {
        $('msgGrid').innerHTML = GRID.map(function (k) {
            var c = CODES[k], on = armed === k;
            return '<button data-msg="' + k + '" class="' + (k === 'danger' ? 'urg' : '') + (on ? ' armed' : '') + '">' +
                   (k === 'help' ? '<span class="sos">SOS</span>' : UI.icon(c.i)) + '<span>' + esc(on ? T('Nochmal tippen') : k === 'help' ? T('Hilfe!') : T(c.t)) + '</span></button>';
        }).join('');
    }

    /* c: { send, meId, meName, place(id) -> where somebody is, mine() -> where you are, showMap(id) } */
    function init(c) {
        cfg = c;
        renderButtons();
        document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-msg]'); if (b) send(b.dataset.msg); });
        $('btnMsg').addEventListener('click', function () { $('msgPanel').hidden = false; });
        $('msgClose').addEventListener('click', function () { $('msgPanel').hidden = true; disarm(); });
        $('mfActs').addEventListener('click', function (e) {
            var b = e.target.closest('[data-mf]'); if (!b) return;
            var fullFrom2 = fullFrom; hideFull();
            if (b.dataset.mf === 'map' && cfg.showMap) cfg.showMap(fullFrom2);
        });
    }

    /* Take away what is still on screen (the ride is over) */
    function clear() { $('msgBanner').innerHTML = ''; hideFull(); $('msgPanel').hidden = true; }

    return { note: banner, clear: clear, mine: helpSent, init: init, render: renderButtons, send: send, receive: receive, text: text, CODES: CODES,
             _reset: function () { seen = {}; lastFrom = {}; cooldownUntil = 0; disarm(); } };
})();
