/* Only in test builds (bundle.mjs --check-video): makes a day with friends, exports its video and opens the share sheet. */
(function () {
    var T0 = Date.now(); function say(k, v) { console.log('CHECK ' + Math.round((Date.now() - T0) / 1000) + ' ' + k + ' ' + (typeof v === 'string' ? v : JSON.stringify(v))); }
    window.addEventListener('error', function (e) { say('ERROR', e.message + ' ' + e.filename + ':' + e.lineno); });
    window.addEventListener('unhandledrejection', function (e) { say('ERROR', String(e.reason && e.reason.message || e.reason)); });
    window.addEventListener('load', function () { setTimeout(async function () {
        localStorage.setItem('lang', 'de'); var R = Resorts.get('kitzbuehel'), s = Sim.create({ resort: R, meId: 'x', meName: 'x', lead: 0, end: 5000 }), pts = [], o = {};
        while (!s.done) s.step().forEach(function (m) { var l = m.id === 'x' ? pts : (o[m.name] = o[m.name] || []); if (s.t % 4 === 0) l.push({ lat: m.lat, lon: m.lon, t: m.t - 864e5 }); });
        var d = Days.make({ resort: R.key, pts: pts, c: Days.analyse(R, pts), others: Object.keys(o).map(function (n) { return Days.other(n, Days.analyse(R, o[n])); }) }); Days.save(d); Days.saveTracks(d.id, Object.keys(o).map(function (n) { return { name: n, pts: o[n] }; }));
        say('ua', navigator.userAgent); say('can', { enc: !!window.VideoEncoder, rec: !!window.MediaRecorder });
        if (window.VideoEncoder) for (var c of ['avc1.640028', 'avc1.42e028', 'avc1.42001f']) say('codec ' + c, (await VideoEncoder.isConfigSupported({ codec: c, width: 720, height: 1280, bitrate: 6e6, framerate: 30 })).supported);
        document.querySelector('[data-go="days"]').click(); setTimeout(function () { document.querySelector('.dayrow').click(); setTimeout(function () { document.querySelector('[data-act="replay"]').click(); setTimeout(function () {
            document.getElementById('repShare').click(); var was = '', t = Date.now(); setInterval(function () { var x = document.getElementById('repState').innerText.replace(/\s+/g, ' '); if (x !== was && !/\d %/.test(x)) say('state', x); if (/\d %/.test(x) && Date.now() - t > 15000) { t = Date.now(); say('state', x); } was = x; if (Replay._last && !window.said) { window.said = 1; say('VIDEO', { type: Replay._last.type, size: Replay._last.size }); } }, 300);
        }, 5000); }, 1500); }, 1500);
    }, 2500); });
})();
