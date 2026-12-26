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
    if (on) ['App', 'BackgroundGeolocation', 'LocalNotifications', 'Share', 'Filesystem', 'Haptics', 'SystemBars', 'Phone'].forEach(function (n) { P[n] = C.registerPlugin(n); });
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

    /* Status bar: dark signs on a light page and the other way round */
    function bar(color) {
        var m = on && String(color || '').match(/^#(..)(..)(..)$/) || String(color || '').match(/^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/); if (!on || !m) return;
        var v = m.slice(1, 4).map(function (x) { return m[0][0] === '#' ? parseInt(x, 16) : +x; }); quiet(P.SystemBars.setStyle({ style: v[0] * .3 + v[1] * .59 + v[2] * .11 > 140 ? 'LIGHT' : 'DARK' }));
    }

    /* The part behind # of an invitation, from a link the app was opened with or that was pasted */
    function invite(u) { var m = String(u || '').match(/#(k=[^\s]{20,})/); return m ? m[1] : null; }

    function init(o) {                                                   // o: { invited(hash), back() -> true if there was something to close, awake() }
        if (!on) return;
        P.App.addListener('backButton', function () { if (!o.back()) P.App.minimizeApp(); });
        P.App.addListener('appUrlOpen', function (e) { var h = invite(e && e.url); if (h) o.invited(h); });
        quiet(P.App.getLaunchUrl().then(function (e) { var h = invite(e && e.url); if (h) o.invited(h); }));
        P.App.addListener('appStateChange', function (s) { away = !s.isActive; if (!away) { clearNotes(); o.awake(); } });
    }

    return { on: on, away: function () { return away; }, base: function () { return on ? HOME : location.origin + location.pathname; }, gps: gps, stopGps: stopGps, settings: function () { return P.BackgroundGeolocation.openSettings(); },
             ready: ready, notify: notify, buzz: buzz, speak: speak, shareLink: shareLink, sharePicture: sharePicture, bar: bar, invite: invite, init: init };
})();
