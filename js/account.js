/* ============================================================
 * account.js -- the optional account: ski days on every phone
 * ============================================================
 * Everything in Slopeday works without it. Whoever signs in (code by e-mail, no password) has the ski
 * days in the account: they are uploaded once, a new phone gets them back, deleting deletes there too.
 * Uploaded are the own track and the own numbers. Names and numbers of the others stay on the phone.
 *
 * As long as the server is not set up (/api/health: ready), nothing of this is shown.
 *
 *   acc:me    { email, name, since, news, admin }
 *   acc:up    { id: 1 }   days that are in the account
 *   acc:del   [id]        days still to be deleted there
 * The signing key is not readable and lives in IndexedDB (slopeday-account).
 * ============================================================ */

var Account = (function () {
    'use strict';

    function read(k, d) { try { var s = localStorage.getItem('acc:' + k); return s ? JSON.parse(s) : d; } catch (e) { return d; } }
    function write(k, v) { try { if (v === null) localStorage.removeItem('acc:' + k); else localStorage.setItem('acc:' + k, JSON.stringify(v)); } catch (e) {} }
    var me = read('me', null), ready = !!me, cfg = { busy: function () { return false; }, changed: function () {} }, busy = null, lastErr = '';
    var BASE = Native.on ? Native.base().replace(/\/$/, '') : '';

    /* ---- Key of this phone ---- */
    var key = null;
    function idb(mode, fn) { return new Promise(function (ok, no) { var r = indexedDB.open('slopeday-account', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); }; r.onerror = function () { no(r.error); }; r.onsuccess = function () { var db = r.result, tx = db.transaction('kv', mode), q = fn(tx.objectStore('kv')); tx.oncomplete = function () { db.close(); ok(q && q.result); }; tx.onerror = tx.onabort = function () { db.close(); no(tx.error); }; }; }); }
    async function ensure() {
        if (key) return key;
        try { key = await idb('readonly', function (s) { return s.get('device'); }) || null; } catch (e) {}
        if (key) return key;
        var kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
        key = { priv: kp.privateKey, pub: Crypt.b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))) };
        try { await idb('readwrite', function (s) { return s.put(key, 'device'); }); } catch (e) {}      // private window: only until the page closes
        return key;
    }

    /* -> { status, ...answer }, never throws. status 0: no network */
    async function call(method, path, body) {
        try {
            var enc = new TextEncoder(), text = body === undefined ? '' : JSON.stringify(body), k = await ensure(), ts = Date.now();
            var h = Array.prototype.map.call(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text))), function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
            var sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.priv, enc.encode(method + '\n' + path + '\n' + ts + '\n' + h));
            var hd = { 'x-key': k.pub, 'x-ts': String(ts), 'x-sig': Crypt.b64urlEncode(new Uint8Array(sig)) }; if (text) hd['content-type'] = 'application/json';
            var r = await fetch(BASE + path, { method: method, headers: hd, body: text || undefined }), out = null; try { out = await r.json(); } catch (e) {}
            out = out || { error: 'Interner Fehler.' }; out.status = r.status;
            if (r.status === 401 && out.code === 'unknown_key' && me) setMe(null);
            if (out.error) out.error = T(out.error);                      // the server answers in German
            return out;
        } catch (e) { return { status: 0, error: T('Keine Verbindung.') }; }
    }
    function setMe(m) { me = m; write('me', m); if (!m) { write('up', null); write('del', null); } cfg.changed(); }

    /* ---- Days: up, down, delete ---- */
    function sync() {
        if (busy || !me || cfg.busy()) return busy || Promise.resolve();
        busy = (async function () {
            var del = read('del', []);
            while (del.length) { var x = await call('DELETE', '/api/days/' + del[0]); if (x.status !== 200) return fail(x); del.shift(); write('del', del); }
            var r = await call('GET', '/api/days'); if (r.status !== 200) return fail(r); lastErr = '';
            var there = {}, up = read('up', {}); r.days.forEach(function (d) { there[d.id] = d.sl ? 2 : 1; });
            Days.list().forEach(function (d) { if (up[d.id] && !there[d.id]) Days.remove(d.id); });       // deleted on the other phone
            Days.merge(r.days); write('up', there); cfg.changed();
            var l = Days.known().filter(function (d) { return !there[d.id] || there[d.id] === 1 && d.sl; });      // new days, and old ones whose slopes the account does not know yet
            for (var i = 0; i < l.length; i++) {
                if (cfg.busy() || !me) return; var d = Days.get(l[i].id); if (!d) continue;
                var q = await call('POST', '/api/days', { id: d.id, resort: d.resort, start: d.start, dur: d.dur, drop: d.drop, km: d.km, runs: d.runs, top: d.top || 0, who: d.who, sl: d.sl || {}, best: d.best || 0, p: d.p });
                if (q.status === 200) { up = read('up', {}); up[d.id] = 2; write('up', up); cfg.changed(); } else if (q.status === 0 || q.status === 401 || q.status >= 429) return fail(q);
            }
        })().catch(function () {}).then(function () { busy = null; cfg.changed(); });
        return busy;
    }
    function fail(r) { lastErr = r.error || ''; }
    /* A day that is only in the account -> with its track */
    async function fetchDay(id) { var r = await call('GET', '/api/days/' + id); if (r.status !== 200) throw new Error(r.error); Days.body(id, r.p); return Object.assign({}, Days.list().filter(function (d) { return d.id === id; })[0], { p: r.p, others: [] }); }
    function removed(id) { if (!me) return; var up = read('up', {}); if (up[id]) { delete up[id]; write('up', up); var d = read('del', []); d.push(id); write('del', d); } sync(); }
    function safe(id) { return !!(me && read('up', {})[id]); }

    /* ---- Page ---- */
    var root, st = { step: 1, email: '', news: false, dev: '', msg: '', err: false, wait: false };
    function esc(s) { return UI.escapeHtml(s); }
    function sw(act, on, title, text) { return '<button class="switchrow" data-acc="' + act + '" aria-pressed="' + (on ? 'true' : 'false') + '"><span><b>' + title + '</b><small>' + text + '</small></span><i class="switch"></i></button>'; }
    function newsText() { return T('Neue Skigebiete und Funktionen. Abbestellen geht jederzeit.'); }
    function draw() {
        if (!root) return; var h = st.msg ? '<p class="accmsg' + (st.err ? ' err' : '') + '" role="status">' + esc(st.msg) + '</p>' : '', a = document.activeElement, had = a && root.contains(a) && a.id;
        if (!me && st.step === 1) h = '<p class="lead">' + T('Deine Skitage auf jedem Handy. Ohne Konto liegen sie nur auf diesem. Zum Mitfahren brauchst du keins.') + '</p>' + h +
            '<label for="accMail">' + T('E-Mail-Adresse') + '</label><input type="email" id="accMail" autocomplete="email" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="du@beispiel.at">' +
            sw('news', st.news, T('Neuigkeiten per E-Mail'), newsText()) +
            '<button class="btn go" data-acc="start"' + (st.wait ? ' disabled' : '') + '>' + T('Code per E-Mail senden') + '</button><p class="note"><a href="' + UI.page('datenschutz') + '" target="_blank" rel="noopener">' + T('So gehen wir mit deinen Daten um') + '</a></p><details class="fold"><summary>' + T('Was gespeichert wird') + '</summary>' + what() + '</details>';
        else if (!me) h += '<p class="lead">' + T('Wir haben dir einen 6-stelligen Code an {e} geschickt.', { e: '<b>' + esc(st.email) + '</b>' }) + '</p><label for="accCode">' + T('Code') + '</label><input type="text" id="accCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="123456"><button class="btn go" data-acc="verify"' + (st.wait ? ' disabled' : '') + '>' + T('Anmelden') + '</button><button class="btn line" data-acc="back">' + T('Andere Adresse') + '</button>';
        else {
            var l = Days.list(), up = read('up', {}), n = l.filter(function (d) { return up[d.id]; }).length, left = l.length - n;
            h += '<p class="lead">' + esc(me.email) + '</p><div class="row plain"><span>' + T('Gesichert') + '</span><b>' + (n === 1 ? T('1 Skitag') : T('{n} Skitage', { n: n })) + '</b></div>' +
                (left ? '<p class="note">' + (busy ? T('{n} werden gerade gesichert …', { n: left }) : lastErr ? esc(lastErr) : T('{n} noch nicht gesichert', { n: left })) + '</p>' : '') +
                sw('heat', me.heat, T('Heatmap für alle'), T('Zählt mit, welche Pisten du fährst. Ohne Namen, ohne Uhrzeit, ohne Spur.')) + sw('news', me.news, T('Neuigkeiten per E-Mail'), newsText()) + (me.admin ? '<button class="row" data-acc="users"><span>' + T('Nutzer') + '</span></button>' : '') +
                '<details class="fold"><summary>' + T('Was gespeichert wird') + '</summary>' + what() + '</details><button class="row" data-acc="logout"><span>' + T('Abmelden') + '</span></button><button class="row del" data-acc="erase"><span>' + T('Konto löschen') + '</span></button>';
        }
        if (root._h === h) return;                                        // the keyboard opening redraws every page: hands off a field somebody is typing in
        root._h = h; root.innerHTML = h; var f = document.getElementById('accMail'), c = document.getElementById('accCode'); if (f) f.value = st.email; if (c) c.value = st.dev;
        if (had && document.getElementById(had)) document.getElementById(had).focus();
    }
    function what() { return '<div class="note"><p>' + T('Deine E-Mail-Adresse, dein Name und deine Skitage mit deiner Spur. Namen und Zahlen der anderen bleiben auf deinem Handy.') + '</p><p>' + T('Zur Heatmap für alle zählst du nur, wenn du sie einschaltest. Eine Piste erscheint dort erst, wenn mindestens 5 Leute sie gefahren sind.') + '</p><p>' + T('Die Daten liegen bei Cloudflare in der EU. Die Codes verschickt Resend. „Konto löschen“ löscht alles sofort.') + '</p></div>'; }
    function say(m, bad) { st.msg = m || ''; st.err = !!bad; st.wait = false; draw(); }
    async function act(e) {
        var b = e.target.closest('[data-acc]'); if (!b || st.wait) return; var f = document.getElementById('accMail'), c = document.getElementById('accCode'), r; if (f) st.email = f.value.trim();
        switch (b.dataset.acc) {
            case 'news': if (!me) { st.news = !st.news; draw(); return; } r = await call('PUT', '/api/me', { news: !me.news }); if (r.status === 200) setMe(r.account); say(r.error, true); return;
            case 'heat': r = await setHeat(!me.heat); say(r.error, true); return;
            case 'start': if (!st.email) { say(T('Gib deine E-Mail-Adresse ein.'), true); return; } st.wait = true; draw(); r = await call('POST', '/api/auth/start', { email: st.email, lang: I18n.lang() }); if (r.status !== 200) { say(r.error, true); return; } st.step = 2; st.dev = r.devCode || ''; say(''); document.getElementById('accCode').focus(); return;
            case 'back': st.step = 1; st.dev = ''; say(''); return;
            case 'verify':
                var ua = navigator.userAgent, code = c.value.replace(/\D/g, ''); st.dev = code; st.wait = true; draw();
                r = await call('POST', '/api/auth/verify', { email: st.email, code: code, name: cfg.name ? cfg.name() : '', news: st.news, lang: I18n.lang(), label: /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : 'Computer' });
                if (r.status !== 200) { if (r.code === 'expired') st.step = 1; st.dev = ''; say(r.error, true); return; }
                st = { step: 1, email: '', news: false, dev: '', msg: '', err: false, wait: false }; setMe(r.account); if (!r.created && cfg.adopt) cfg.adopt(r.account.name);
                say(r.created ? T('Dein Konto ist da. Deine Skitage werden jetzt gesichert.') : T('Willkommen zurück.')); await sync(); draw(); return;
            case 'logout': if (!confirm(T('Auf diesem Handy abmelden? Deine Skitage bleiben auf dem Handy und im Konto.'))) return; await call('POST', '/api/logout'); setMe(null); say(T('Abgemeldet.')); return;
            case 'erase': if (!confirm(T('Konto und alle Skitage darin endgültig löschen? Was auf diesem Handy liegt, bleibt.'))) return; r = await call('DELETE', '/api/me', { confirm: true }); if (r.status !== 200) { say(r.error, true); return; } setMe(null); say(T('Konto gelöscht.')); return;
            case 'users': cfg.open('users'); return;
        }
    }

    /* ---- Heatmap of everybody ---- */
    async function setHeat(on) { var r = await call('PUT', '/api/me', { heat: on }); if (r.status === 200) { setMe(r.account); sync(); } return r; }
    /* -> { min, people, g: { slope: 1..10 } } or null without a network */
    async function heat(resort) { try { var r = await fetch(BASE + '/api/heat?r=' + encodeURIComponent(resort)); return r.ok ? await r.json() : null; } catch (e) { return null; } }

    /* ---- The user list, for the owner of the app ---- */
    var data = null;
    async function drawUsers(el) {
        el.innerHTML = '<p class="note">…</p>'; var r = data = await call('GET', '/api/users'); if (r.status !== 200) { el.innerHTML = '<p class="accmsg err">' + esc(r.error) + '</p>'; return; }
        function row(t, v) { return '<div class="row"><span>' + t + '</span><b class="num">' + UI.thou(v) + '</b></div>'; }
        el.innerHTML = row(T('Konten'), r.total) + row(T('Neu in den letzten 7 Tagen'), r.week) + row(T('Aktiv in den letzten 30 Tagen'), r.active) + row(T('Gesicherte Skitage'), r.days) + row(T('Machen bei der Heatmap mit'), r.heat || 0) + row(T('Wollen Neuigkeiten'), r.news) +
            (r.news ? '<button class="btn go" id="usersCopy">' + T('Liste für E-Mails kopieren') + '</button><p class="note">' + T('Nur Leute, die zugestimmt haben, mit ihrem Link zum Abbestellen. Er gehört in jede E-Mail.') + '</p>' : '') + '<h2>' + T('Alle Konten') + '</h2>' +
            r.users.map(function (u) { return '<div class="urow"><b>' + esc(u.name) + '</b><span>' + esc(u.email) + '</span><small>' + T('seit {a}, zuletzt da {b}', { a: UI.day(u.created), b: UI.day(u.seen) }) + '</small><small>' + (u.days === 1 ? T('1 Skitag') : T('{n} Skitage', { n: u.days })) + (u.news ? ', ' + T('will Neuigkeiten') : '') + '</small></div>'; }).join('');
        var b = document.getElementById('usersCopy'); if (b) b.onclick = async function () {
            var q = function (s) { s = String(s); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
            var csv = 'email,name,language,agreed,unsubscribe\n' + data.users.filter(function (u) { return u.news; }).map(function (u) { return [u.email, u.name, u.lang, new Date(u.news).toISOString(), u.off].map(q).join(','); }).join('\n');
            try { await navigator.clipboard.writeText(csv); b.textContent = T('Kopiert'); } catch (e) { prompt(T('Liste für E-Mails kopieren'), csv); }
        };
    }

    async function init(c) {
        Object.assign(cfg, c); root = document.getElementById('accRoot'); root.addEventListener('click', act);
        root.addEventListener('input', function (e) { if (e.target.id === 'accMail') st.email = e.target.value; if (e.target.id === 'accCode') st.dev = e.target.value; });
        root.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); var b = root.querySelector('.btn.go'); if (b) b.click(); } });
        try { var h = await (await fetch(BASE + '/api/health')).json(); ready = !!(h && h.ready) || !!me; } catch (e) { ready = !!me; }
        cfg.changed(); if (me) { sync(); call('GET', '/api/me').then(function (r) { if (r.status === 200) setMe(r.account); }); }
        window.addEventListener('online', sync);
    }
    return { heat: heat, setHeat: setHeat, init: init, draw: draw, drawUsers: drawUsers, sync: sync, fetchDay: fetchDay, removed: removed, safe: safe, ready: function () { return ready; }, me: function () { return me; }, renamed: function (n) { if (me && n !== me.name) call('PUT', '/api/me', { name: n }).then(function (r) { if (r.status === 200) setMe(r.account); }); } };
})();
