/* ============================================================
 * native.js -- what the installed app can do beyond the web page
 * ============================================================
 * The same code runs as a web page and inside the Android and iPhone app (folder app/).
 * On the web Native.on is false and nothing here does anything.
 * In the app: position while the phone is locked, notifications, sharing, the back button,
 * invitation links that open the app.
 * ============================================================ */

var Native = (function () {
    'use strict';

    var C = window.Capacitor, on = !!(C && C.isNativePlatform && C.isNativePlatform() && C.registerPlugin);
    var HOME = 'https://slopeday.nickeltim.de/';                         // links go to people who may not have the app
    var P = {}, away = false, watch = null, want = false, nid = Date.now() % 1000000;
    if (on) ['App', 'BackgroundGeolocation', 'LocalNotifications', 'Share', 'Filesystem', 'Haptics', 'SystemBars', 'Phone', 'CapacitorUpdater'].forEach(function (n) { P[n] = C.registerPlugin(n); });
    if (on) document.documentElement.setAttribute('data-app', C.getPlatform());
    function quiet(p) { if (p && p.catch) p.catch(function () {}); return p; }

    /* ---- Position, also with the screen off ---- */
    function gps(cb, bad) {
        want = true; if (watch) return true;
        watch = P.BackgroundGeolocation.addWatcher({ backgroundTitle: 'Slopeday', backgroundMessage: T('Deine Gruppe sieht, wo du bist.'), requestPermissions: true, stale: false, distanceFilter: 0 }, function (l, e) {
            if (e) {
                if (e.code === 'NOT_AUTHORIZED') { stopGps(); if (bad) bad(T('Slopeday darf deinen Standort nicht sehen. Erlaube ihn in den Einstellungen deines Handys.'), true); }
                else if (bad) bad(T('Kein GPS-Empfang.'));
                return;
            }
            if (l) cb({ coords: { latitude: l.latitude, longitude: l.longitude, accuracy: l.accuracy, altitude: l.altitude, speed: l.speed, heading: l.bearing }, timestamp: l.time });
        });
        watch.catch(function () { watch = null; if (want && bad) bad(T('Kein GPS verfügbar')); });
        return true;
    }
    function stopGps() { want = false; var w = watch; watch = null; if (w) w.then(function (id) { return P.BackgroundGeolocation.removeWatcher({ id: id }); }).catch(function () {}); }

    var every = 1000;
    function pace(ms) { every = ms; if (watch) watch.then(function (id) { return P.BackgroundGeolocation.setPace({ id: id, interval: every }); }).catch(function () {}); }      // apps built before 27 December 2026 do not know it and stay at every second

    /* ---- Notifications: only while the app is not on the screen ---- */
    var asked = false;
    function ready() {                                                   // asked for when a day starts, not before
        if (!on || asked) return; asked = true;
        if (C.getPlatform() === 'android') {
            quiet(P.LocalNotifications.createChannel({ id: 'group', name: T('Nachrichten der Gruppe'), importance: 4, visibility: 1, vibration: true }));
            quiet(P.LocalNotifications.createChannel({ id: 'help', name: T('Hilferuf'), importance: 5, visibility: 1, vibration: true }));
        }
        quiet(P.LocalNotifications.requestPermissions());
    }
    function notify(title, body, urgent) { if (!on || !away) return; nid++; if (C.getPlatform() === 'android') { quiet(P.Phone.notify({ id: nid, title: title, body: body, channel: urgent ? 'help' : 'group' })); return; } quiet(P.LocalNotifications.schedule({ notifications: [{ id: nid, title: title, body: body, channelId: urgent ? 'help' : 'group' }] })); }
    function clearNotes() { quiet(C.getPlatform() === 'android' ? P.Phone.clear() : P.LocalNotifications.removeAllDeliveredNotifications()); }

    /* Voice of the phone, also with the screen off. false: not here, the page does it */
    function speak(t, lang) { if (C.getPlatform() !== 'android') return false; quiet(P.Phone.speak({ text: t, lang: lang })); return true; }
    function buzz(urgent) { quiet(urgent ? P.Haptics.vibrate({ duration: 900 }) : P.Haptics.notification({ type: 'WARNING' })); }

    /* ---- Sharing ---- */
    function gone(e) { if (!/cancel/i.test(e && e.message || '')) throw e; }
    function shareLink(u) { return P.Share.share({ title: 'Slopeday', url: u, dialogTitle: T('Link senden') }).catch(gone); }
    function sharePicture(blob) {
        return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = no; r.readAsDataURL(blob); })
            .then(function (b) { return P.Filesystem.writeFile({ path: 'slopeday.png', data: b, directory: 'CACHE' }); })
            .then(function (f) { return P.Share.share({ files: [f.uri] }); }).catch(gone);
    }

    /* Display on while a video is made. Apps built before 29 December 2026 do not know it */
    function awake(v) { if (P.Phone) quiet(P.Phone.awake({ on: !!v })); }
    /* Any file, in pieces: a video is too large for one message to the native side */
    async function shareFile(blob, name) {
        var STEP = 768 * 1024, f = null;                                   // a multiple of 3, so that the pieces can be joined
        for (var at = 0; at < blob.size; at += STEP) {
            var b = await new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = no; r.readAsDataURL(blob.slice(at, at + STEP)); });
            if (!at) f = await P.Filesystem.writeFile({ path: name, data: b, directory: 'CACHE' }); else await P.Filesystem.appendFile({ path: name, data: b, directory: 'CACHE' });
        }
        return P.Share.share({ files: [f.uri] }).catch(gone);
    }
    /* Blows and movement of the phone for js/fall.js. cb null: off. -> true if this app can do it (since 27 December 2026) */
    var feel = null;
    function motion(cb) {
        if (feel) { feel.then(function (h) { h.remove(); }).catch(function () {}); feel = null; } if (!cb) { quiet(P.Phone.motionStop()); return Promise.resolve(false); }
        return P.Phone.motionStart().then(function () { feel = Promise.resolve(P.Phone.addListener('motion', cb)); return true; }, function () { return false; });
    }

    /* Status bar: dark signs on a light page and the other way round */
    function bar(color) {
        var m = on && String(color || '').match(/^#(..)(..)(..)$/) || String(color || '').match(/^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/); if (!on || !m) return;
        var v = m.slice(1, 4).map(function (x) { return m[0][0] === '#' ? parseInt(x, 16) : +x; }); quiet(P.SystemBars.setStyle({ style: v[0] * .3 + v[1] * .59 + v[2] * .11 > 140 ? 'LIGHT' : 'DARK' }));
    }

    /* ---- The app updates itself ----
       With every deploy of the website the same code lies at /update/ as one file. The app fetches it when it is new and
       starts it the next time it is opened, or when it comes back after a while; never during a ski day or away from the
       home page. If the new code does not get as far as booted(), the phone goes back to the old one after 15 seconds
       and leaves that version alone. */
    var FROM = HOME + 'update/', build = window.APP_BUILD || '', checked = 0;
    function mem(k, v) { try { if (v === undefined) return localStorage.getItem('upd:' + k); if (v === null) localStorage.removeItem('upd:' + k); else localStorage.setItem('upd:' + k, v); } catch (e) { return null; } }
    function less(a, b) { a = String(a).split('.'); b = String(b).split('.'); for (var i = 0; i < 2; i++) { var d = (+a[i] || 0) - (+b[i] || 0); if (d) return d < 0; } return false; }
    if (on && mem('try') && mem('try') !== build) { mem('bad', mem('try')); mem('try', null); }      // we are the old one again: the new one did not make it to booted()
    /* Start what was fetched last time */
    function apply() {
        var w = null; try { w = JSON.parse(mem('ready')); } catch (e) {} mem('ready', null); if (!w || !w.id || w.version === build || w.version === mem('bad')) return false;
        mem('try', w.version); P.CapacitorUpdater.set({ id: w.id }).catch(function () { mem('try', null); }); return true;
    }
    async function freshen() {
        if (Date.now() - checked < 600000) return; checked = Date.now();
        try {
            var n = await (await fetch(FROM + 'app.json', { cache: 'no-store' })).json(), w = null; try { w = JSON.parse(mem('ready')); } catch (e) {}
            if (!n || !/^[\w.-]{2,40}$/.test(n.version) || n.version === build || n.version === mem('bad') || w && w.version === n.version) return;
            if (less((await P.App.getInfo()).version, n.native)) return;                                  // needs new native code: only the store can bring that
            var b = await P.CapacitorUpdater.download({ url: FROM + 'app.zip?v=' + n.version, version: n.version, checksum: n.sha256 }); mem('ready', JSON.stringify({ id: b.id, version: n.version }));
        } catch (e) { checked = 0; }                                                                      // no network: next time
    }
    function booted() { if (!on) return; mem('try', null); console.log('Slopeday ' + build); quiet(P.CapacitorUpdater.notifyAppReady()); setTimeout(freshen, 4000); }

    /* The part behind # of an invitation, from a link the app was opened with or that was pasted */
    function invite(u) { var m = String(u || '').match(/#(k=[^\s]{20,})/); return m ? m[1] : null; }

    function init(o) {                                                   // o: { invited(hash), back() -> true if there was something to close, awake() }
        if (!on) return; var left = 0; quiet(P.App.getInfo().then(function (i) { if (/\.test$/.test(i.id)) document.documentElement.setAttribute('data-testapp', '1'); }));
        P.App.addListener('backButton', function () { if (!o.back()) P.App.minimizeApp(); });
        P.App.addListener('appUrlOpen', function (e) { var h = invite(e && e.url); if (h) o.invited(h); });
        quiet(P.App.getLaunchUrl().then(function (e) { var h = invite(e && e.url); if (h) o.invited(h); }));
        P.App.addListener('appStateChange', function (s) { away = !s.isActive; if (away) { left = Date.now(); return; } clearNotes(); if (Date.now() - left > 120000 && o.idle() && apply()) return; o.awake(); freshen(); });
    }

    return { on: on, away: function () { return away; }, base: function () { return on ? HOME : location.origin + location.pathname; }, gps: gps, pace: pace, stopGps: stopGps, settings: function () { return P.BackgroundGeolocation.openSettings(); },
             apply: apply, booted: booted, build: function () { return build; }, ready: ready, notify: notify, buzz: buzz, speak: speak, shareLink: shareLink, sharePicture: sharePicture, shareFile: shareFile, awake: awake, motion: motion, bar: bar, invite: invite, init: init };
})();
