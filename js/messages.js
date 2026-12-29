/* ============================================================
 * messages.js -- short messages by one tap, or typed
 * ============================================================
 * Nobody likes to type with gloves on: six large tiles, and what you typed before is there again with one tap (msgOwn).
 * A typed message is code "txt" with up to 60 characters in x; an ordinary message is a note, an urgent one takes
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
        ok:      { i: 'ok',     t: 'Alles klar' },
        txt:     { i: 'chat',   t: 'Nachricht' }
    };
    var GRID = ['wait', 'where', 'drink', 'last', 'danger', 'help'];

    var COOLDOWN_MS = 2500, ARM_MS = 3000, MAX_AGE_MS = 90000, SHOW_MS = 6000, TEXT_MS = 14000, FULL_MS = 25000, LEN = 60, OWN = 'ski:mymsg', OWN_MAX = 6;

    var cfg = null, seen = {}, lastFrom = {}, cooldownUntil = 0, armed = null, armTimer = null, fullTimer = null, fullFrom = null, log = [];

    function $(id) { return document.getElementById(id); }
    function esc(s) { return UI.escapeHtml(s); }
    function known(code) { return Object.prototype.hasOwnProperty.call(CODES, code); }
    function text(code) { return known(code) ? T(CODES[code].t) : code; }

    function clean(s) { return Array.from(String(s || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, LEN).join('').trim(); }

    /* ---------------- Note at the top ---------------- */
    function banner(who, what, ic, ms) {
        var box = $('msgBanner'), el = document.createElement('div');
        el.className = 'msgi'; el.setAttribute('role', 'alert');
        el.innerHTML = UI.icon(ic) + '<span><b>' + esc(who) + '</b><span>' + esc(what) + '</span></span>';
        function close() { if (el.parentNode) el.parentNode.removeChild(el); }
        el.addEventListener('click', close);
        box.appendChild(el);
        while (box.children.length > 2) box.removeChild(box.firstChild);
        setTimeout(close, ms || SHOW_MS);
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
        var own = m.q === 'txt' ? clean(typeof m.x === 'string' ? m.x : '') : ''; if (m.q === 'txt' && !own) return false;
        var now = Date.now();
        if (typeof m.t === 'number' && Math.abs(now - m.t) > MAX_AGE_MS) return false;    // old (repetition, clock wrong)
        if (m.mid) { if (seen[m.mid]) return false; seen[m.mid] = now; }                   // repetition of the same message
        // do not show the same message from the same sender continuously (wild tapping)
        var k = m.i + '|' + m.q + own;
        if (lastFrom[k] && now - lastFrom[k] < 4000) return false;
        lastFrom[k] = now;
        var keys = Object.keys(seen);
        if (keys.length > 200) keys.slice(0, 100).forEach(function (x) { delete seen[x]; });

        var c = CODES[m.q], name = UI.nick(typeof m.n === 'string' ? m.n : '') || T('Mitfahrer');
        if (c.urgent) {
            fullFrom = m.i;
            full(m.q, m.a ? T('Sturz?') : text(m.q), whereText(name, m.i) + (m.a ? '<br><small class="mywhere">' + T('Nach einem Sturz antwortet niemand auf dem Handy. Ruft an oder fahrt hin.') + '</small>' : ''),
                 '<button class="btn go mid" data-mf="map">' + T('Auf der Karte zeigen') + '</button><button class="btn line" data-mf="close">' + T('Verstanden') + '</button>' + (m.q === 'help' ? '<a class="btn line" href="tel:140">' + T('Bergrettung 140 anrufen') + '</a>' : ''), m.q === 'help' ? 0 : FULL_MS);
        } else banner(name, own || text(m.q), c.i, own ? TEXT_MS : 0);
        remember(name, m.q, own, false);
        if (window.Native && Native.on) { Native.buzz(c.urgent); var at = cfg && cfg.place ? cfg.place(m.i) : ''; Native.notify(name, (m.a ? T('Sturz? Antwortet nicht.') : own || text(m.q)) + (at ? '\n' + at : ''), c.urgent); }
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
        if (res !== 'offline') remember('', code, '', true);
    }

    /* Your own words. Without a connection they stay in the field, nothing typed is lost. */
    function mineList() { try { var l = JSON.parse(localStorage.getItem(OWN)); return Array.isArray(l) ? l.map(clean).filter(Boolean).slice(0, OWN_MAX) : []; } catch (e) { return []; } }
    function sendText(s) {
        s = clean(s); var now = Date.now(); if (!s || now < cooldownUntil) return; disarm(); cooldownUntil = now + COOLDOWN_MS;
        var res = cfg.send('txt', newMid(), false, s);
        if (res === 'offline') { $('msgText').value = s; banner(T('Nicht gesendet'), T('Kein Netz'), 'off'); return; }
        try { localStorage.setItem(OWN, JSON.stringify([s].concat(mineList().filter(function (x) { return x !== s; })).slice(0, OWN_MAX))); } catch (e) {}
        $('msgText').value = ''; $('msgText').blur(); $('msgPanel').hidden = true;
        banner(res === 'sim' ? T('In der Demo geht nichts raus') : T('An alle gesendet'), s, 'chat'); remember('', 'txt', s, true);
    }
    /* What was said today, newest first: a message is easily missed in the lift */
    function remember(who, code, own, me) { log.unshift({ who: who, code: code, own: own, me: me, t: Date.now() }); log.length = Math.min(log.length, 12); if (!$('msgPanel').hidden) renderLog(); }
    function renderLog() {
        $('msgLog').hidden = !log.length; $('msgLog').innerHTML = '<h2>' + T('Heute geschrieben') + '</h2>' + log.map(function (l) { return '<div class="mline' + (l.me ? ' me' : '') + '"><span><b>' + esc(l.me ? T('Du') : l.who) + '</b> ' + esc(l.own || text(l.code)) + '</span><small class="num">' + UI.clock(l.t) + '</small></div>'; }).join('');
        var o = mineList(); $('msgOwn').hidden = !o.length; $('msgOwn').innerHTML = o.map(function (s) { return '<button data-own="' + esc(s) + '">' + esc(s) + '</button>'; }).join('');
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
        $('btnMsg').addEventListener('click', function () { renderLog(); $('msgBanner').innerHTML = ''; $('msgPanel').hidden = false; $('msgPanel').scrollTop = 0; });
        $('msgForm').addEventListener('submit', function (e) { e.preventDefault(); sendText($('msgText').value); });
        $('msgOwn').addEventListener('click', function (e) { var b = e.target.closest('[data-own]'); if (b) sendText(b.dataset.own); });
        $('msgClose').addEventListener('click', function () { $('msgPanel').hidden = true; disarm(); });
        $('mfActs').addEventListener('click', function (e) {
            var b = e.target.closest('[data-mf]'); if (!b) return;
            var fullFrom2 = fullFrom; hideFull();
            if (b.dataset.mf === 'map' && cfg.showMap) cfg.showMap(fullFrom2);
        });
    }

    /* Take away what is still on screen (the ride is over) */
    function clear() { log = []; $('msgText').value = ''; $('msgBanner').innerHTML = ''; hideFull(); $('msgPanel').hidden = true; }

    return { note: banner, clear: clear, mine: helpSent, init: init, render: renderButtons, send: send, receive: receive, text: text, CODES: CODES,
             _reset: function () { log = []; seen = {}; lastFrom = {}; cooldownUntil = 0; disarm(); } };
})();
