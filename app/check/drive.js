/* Only in test builds (www.py --check): taps through the app by itself and writes what it finds to the log. */
(function () {
    var SECRET = 'SLOPEDAY-CHECK-SECRET', T0 = Date.now();
    try { if (!localStorage.getItem('check')) { localStorage.clear(); localStorage.setItem('check', '1'); localStorage.setItem('ski:room', SECRET); localStorage.setItem('rname', 'Testhandy'); localStorage.setItem('lang', 'de'); localStorage.setItem('ski:tip3d', '9'); } } catch (e) { say('storage', String(e)); }
    function say(k, v) { console.log('CHECK ' + Math.round((Date.now() - T0) / 1000) + ' ' + k + ' ' + (typeof v === 'string' ? v : JSON.stringify(v))); }
    window.addEventListener('error', function (e) { say('ERROR', e.message + ' ' + e.filename + ':' + e.lineno); });
    window.addEventListener('unhandledrejection', function (e) { say('ERROR', String(e.reason && e.reason.message || e.reason)); });
    function q(s) { return document.querySelector(s); }
    function at(s, f) { setTimeout(function () { try { f(); } catch (e) { say('ERROR', String(e)); } }, s * 1000); }
    window.addEventListener('load', function () {
        at(2, function () {
            var gl = null; try { gl = document.createElement('canvas').getContext('webgl2'); } catch (e) {}
            say('env', { app: document.documentElement.dataset.app, native: Native.on, secure: isSecureContext, subtle: !!(window.crypto && crypto.subtle), webgl2: !!gl, top: getComputedStyle(document.documentElement).getPropertyValue('--top') , headTop: q('#v-home h1').getBoundingClientRect().top, size: [innerWidth, innerHeight, devicePixelRatio], origin: location.origin, ua: navigator.userAgent, paste: getComputedStyle(q('#btnPaste')).display });
        });
        at(12, function () { q('[data-res="kitzbuehel"]').click(); });
        at(14, function () { q('#resortMap .map3d').click(); });
        at(32, function () { q('#btnDay').click(); });
        at(37, function () { var b = q('#placeOverlay'); say('place', !!b && !b.hidden); if (b && !b.hidden) q('#placeYes').click(); });
        at(52, function () { q('#btnStart').click(); });
        document.addEventListener('visibilitychange', function () { say('hidden', document.hidden); });
        setInterval(function () { say('state', { view: document.body.dataset.view, hidden: document.hidden, away: Native.away(), online: Net.online(), txt: (q('#v-live').innerText || '').replace(/\s+/g, ' ').slice(0, 160) }); }, 10000);
    });
})();
