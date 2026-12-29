/* ============================================================
 * replay.js -- the day again, over the mountain in 3D, and as a video to share
 * ============================================================
 * Half a minute: the camera circles the mountain while the group skis its day. Hours in which nobody moves fly past.
 * Everything is drawn onto one canvas (720 x 1280): the map (js/skimap.js, js/terrain.js), then names of the resort, clock
 * and numbers. Sharing draws it once more into a video file; nothing leaves the phone before you share it.
 *
 *   Replay.open({ R, d: day, others: [{ name, pts }], awards, demo })
 * ============================================================ */

var Replay = (function () {
    'use strict';

    var W = 720, H = 1280, S = 2, SECS = 26, END = 4, F = "'Host Grotesk', system-ui, sans-serif", LAND = '#e9eef0', INK = '#0b0d0f', ME = '#c9f21d';
    var q = null, map = null, cv = null, g = null, raf = 0, rec = null, chunks = [], cancelled = false;
    function $(id) { return document.getElementById(id); }
    function cl(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
    function io(x) { x = cl(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

    /* Track -> samples every STEP seconds of the day: { x, y } or null while he was not there */
    var STEP = 5;
    function sample(R, pts, t0, n) {
        var o = new Array(n), i = 0, l = pts.map(function (p) { var z = R.frame.toXY(p.lat, p.lon); return { x: z.x, y: z.y, t: p.t }; });
        for (var k = 0; k < n; k++) { var t = t0 + k * STEP * 1000; while (i < l.length - 2 && l[i + 1].t < t) i++; var a = l[i], b = l[i + 1] || a; if (!a || t < l[0].t - 60000 || t > l[l.length - 1].t + 60000) { o[k] = null; continue; } var f = b.t > a.t ? cl((t - a.t) / (b.t - a.t)) : 0; o[k] = { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) }; }
        return o;
    }
    function smooth(a, r) { var o = [], s = 0, n = 0; for (var i = 0; i < a.length + r; i++) { if (i < a.length) { s += a[i]; n++; } if (i - 2 * r - 1 >= 0) { s -= a[i - 2 * r - 1]; n--; } if (i >= r) o.push(s / n); } return o; }

    function prepare(o) {
        var R = o.R, pts = Days.points(o.d), t0 = pts[0].t, t1 = pts[pts.length - 1].t, n = Math.max(20, Math.ceil((t1 - t0) / 1000 / STEP)), P = [{ me: true, name: T('Du'), s: sample(R, pts, t0, n) }].concat((o.others || []).filter(function (x) { return x.pts.length > 5; }).map(function (x) { return { name: UI.short(x.name), s: sample(R, x.pts, t0, n) }; }));
        // how much film every moment gets: pauses hardly any
        var w = [], cx = [], cy = [], ex = [], i;
        for (i = 0; i < n; i++) {
            var mv = 0, l = []; P.forEach(function (p) { var a = p.s[i], b = p.s[Math.max(0, i - 4)]; if (!a) return; l.push(a); if (b && Math.hypot(a.x - b.x, a.y - b.y) > 25) mv += p.me ? 2 : 1; }); w.push(mv ? 1 : .06);
            var x = 0, y = 0; l.forEach(function (a) { x += a.x; y += a.y; }); x /= l.length || 1; y /= l.length || 1; cx.push(l.length ? x : cx[i - 1] || 0); cy.push(l.length ? y : cy[i - 1] || 0); ex.push(l.reduce(function (m, a) { return Math.max(m, Math.hypot(a.x - x, a.y - y)); }, 500));
        }
        var sum = [0]; for (i = 0; i < n; i++) sum.push(sum[i] + w[i]); var r = Math.max(6, Math.round(n / 14));
        var c = Days.counter(R), drop = [], j = 0; for (i = 0; i < n; i++) { while (j < pts.length && pts[j].t <= t0 + i * STEP * 1000) c.feed(pts[j++]); drop.push(c.drop); } while (j < pts.length) c.feed(pts[j++]);
        return { R: R, d: o.d, P: P, n: n, t0: t0, sum: sum, cx: smooth(cx, r), cy: smooth(cy, r), ex: smooth(ex, r), drop: drop, c: c, aw: (o.awards || []).slice(0, 4), face: Terrain.face(R), demo: o.demo, from: 0, h: null };
    }
    /* Film time 0..1 -> moment of the day (sample, with a fraction) */
    function moment(f) { var v = cl(f) * q.sum[q.n], a = 0, b = q.n; while (b - a > 1) { var m = (a + b) >> 1; if (q.sum[m] <= v) a = m; else b = m; } return Math.min(q.n - 1.001, a + (v - q.sum[a]) / ((q.sum[a + 1] - q.sum[a]) || 1)); }
    function at(s, m) { var i = Math.floor(m), a = s[i], b = s[Math.min(s.length - 1, i + 1)]; if (!a) return null; if (!b) return a; var f = m - i; return { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) }; }
    function num(l, m) { var i = Math.floor(m), f = m - i; return l[i] + f * ((l[i + 1] === undefined ? l[i] : l[i + 1]) - l[i]); }

    function text(s, x, y, px, o) { o = o || {}; g.font = (o.w || 500) + ' ' + px + 'px ' + F; g.textAlign = o.al || 'left'; g.textBaseline = 'alphabetic'; if ('letterSpacing' in g) g.letterSpacing = (o.ls === undefined ? -.03 : o.ls) * px + 'px'; if (o.halo) { g.lineWidth = px * .28; g.lineJoin = 'round'; g.strokeStyle = o.halo; g.strokeText(s, x, y); } g.fillStyle = o.c || INK; g.fillText(s, x, y); if ('letterSpacing' in g) g.letterSpacing = '0px'; }
    function draw(t) {
        var f = cl(t / SECS), m = moment(f), R = q.R, ease = io(t / 2.2), out = io((t - SECS + 1.2) / 2.2);
        var x = num(q.cx, m), y = num(q.cy, m), k = Math.max(.045, Math.min(.2, 230 / (num(q.ex, m) + 700))) * (1 - .3 * out) * (.75 + .25 * ease), gr = R.ground(x, y); q.h = q.h === null ? gr : q.h + (gr - q.h) * .06;
        var ppl = q.P.map(function (p, i) { var a = at(p.s, m); if (!a) return null; var z = R.frame.toLatLon(a.x, a.y); return { id: 'p' + i, me: p.me, name: p.name, lat: z.lat, lon: z.lon }; }).filter(Boolean), i0 = Math.max(0, Math.floor(m) - 70), tr = q.P[0].s.slice(i0, Math.floor(m) + 1).filter(Boolean), now = at(q.P[0].s, m); if (now) tr = tr.concat([now]);
        map.data.people = ppl; map.data.track = out < .5 && tr.length > 1 ? tr : null; map.data.resort = R;
        var c = map.film({ x: x, y: y, k: k, p: .35 + .6 * ease, b: q.face - .5 + f * 1.35, h: q.h });
        var sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#cfdde4'); sky.addColorStop(.46, LAND); g.fillStyle = sky; g.fillRect(0, 0, W, H); if (c.gl) g.drawImage(c.gl, 0, 0, W, H); g.drawImage(c.top, 0, 0, W, H);
        // head: resort, clock, metres
        var v = g.createLinearGradient(0, 0, 0, 330); v.addColorStop(0, 'rgba(233,238,240,.96)'); v.addColorStop(.6, 'rgba(233,238,240,.75)'); v.addColorStop(1, 'rgba(233,238,240,0)'); g.fillStyle = v; g.fillRect(0, 0, W, 330);
        text(R.name, 44, 104, 62, { w: 550 }); text(q.demo ? 'Demo' : UI.day(q.t0), 44, 146, 30, { c: '#566067' }); text(UI.clock(q.t0 + m * STEP * 1000), W - 44, 104, 62, { al: 'right', w: 450 });
        text(UI.thou(num(q.drop, m)) + ' m', W - 44, 146, 30, { al: 'right', c: '#566067' }); g.fillStyle = 'rgba(11,13,15,.14)'; g.fillRect(44, 172, W - 88, 6); g.fillStyle = INK; g.fillRect(44, 172, (W - 88) * f, 6);
        text('© OpenStreetMap', W - 20, H - 18, 18, { al: 'right', c: '#566067', w: 450, ls: 0, halo: LAND });
        // the end: numbers and awards
        if (out > 0) {
            var y0 = H - out * 760; g.fillStyle = ME; g.beginPath(); g.moveTo(0, y0 + 90); [[.18, 20], [.34, 100], [.5, 0], [.66, 78], [.8, 34], [1, 104]].forEach(function (p) { g.lineTo(p[0] * W, y0 + p[1]); }); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
            g.save(); g.translate(0, y0 - (H - 760)); var b = H - 760 + 290; text(UI.thou(q.c.drop), 40, b, 170, { w: 400, ls: -.06 }); text(T('Höhenmeter') + ', ' + I18n.num(q.c.dist / 1000, 1) + ' km, ' + (q.c.count() === 1 ? T('1 Abfahrt') : T('{n} Abfahrten', { n: q.c.count() })), 48, b + 50, 30, { c: '#2c3504' });
            q.aw.forEach(function (w, i) { var yy = b + 116 + i * 58; text(Crew.title(w), 48, yy, 30, { c: '#2c3504' }); text((w.me ? T('Du') : w.who) + ', ' + Crew.value(w), W - 48, yy, 30, { al: 'right', w: 650 }); }); text('slopeday.nickeltim.de', 48, H - 44, 28, { w: 600 }); g.restore();
        }
    }

    function play(done) {
        cancelAnimationFrame(raf); q.h = null; q.from = performance.now(); $('repAgain').hidden = true;
        (function step(t) { if (!q) return; var s = (t - q.from) / 1000; draw(Math.max(0, s)); if (rec) $('repState').textContent = T('Video wird erstellt … {n} %', { n: Math.min(99, Math.round(100 * s / (SECS + END))) }); if (s < SECS + END) raf = requestAnimationFrame(step); else { $('repAgain').hidden = busy; if (done) done(); } })(q.from);
    }
    function open(o) {
        close(); q = prepare(o); $('replay').hidden = false; $('repState').textContent = ''; $('repShare').hidden = !type() && !codecs();
        if (!map) { cv = $('repCanvas'); cv.width = W; cv.height = H; g = cv.getContext('2d', { alpha: false }); map = SkiMap.mount($('repMap'), { ratio: S, tilt: true, calm: true, light: true, reserve: function () { return [[0, 0, 0, 92], [0, 616, 0, 40]]; } }); }
        map.set({ resort: o.R, people: [], track: null, way: null, meet: null, pick: null });
        // the first picture needs the relief image
        setTimeout(function () { if (q) play(); }, 350);
    }
    function close() { cancelAnimationFrame(raf); raf = 0; cancelled = true; job++; if (rec) { var r = rec; rec = null; try { r.stop(); } catch (e) {} } q = null; $('replay').hidden = true; }

    /* ---- The video ----
       Drawn picture by picture and encoded by the phone (WebCodecs), not filmed while it plays: a slow phone needs longer but
       the film stays smooth, and when the display goes off it waits and goes on afterwards. H.264 in MP4, which every
       messenger takes. Phones without WebCodecs film the canvas as before. */
    var FPS = 30, job = 0, busy = false, lock = null;
    function type() { if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null; return ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0] || null; }
    function codecs() { return !!(window.VideoEncoder && window.VideoFrame); }
    function say(s) { $('repState').textContent = s; }
    function nap(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
    function shown() { return !document.hidden ? Promise.resolve() : new Promise(function (ok) { document.addEventListener('visibilitychange', function f() { if (!document.hidden) { document.removeEventListener('visibilitychange', f); ok(); } }); }); }
    async function awake(on) {
        if (window.Native && Native.on) Native.awake(on);
        try { if (on && navigator.wakeLock && !document.hidden) lock = await navigator.wakeLock.request('screen'); else if (!on && lock) { lock.release(); lock = null; } } catch (e) {}
    }
    function script() { return window.Mp4Muxer ? Promise.resolve() : new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'js/mp4-muxer.js'; s.onload = ok; s.onerror = function () { s.remove(); no(new Error('mp4-muxer')); }; document.head.appendChild(s); }); }
    async function configs() {
        var l = []; for (var c of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42001f']) for (var h of ['no-preference', 'prefer-software']) {
            var o = { codec: c, width: W, height: H, bitrate: 6000000, framerate: FPS, hardwareAcceleration: h, avc: { format: 'avc' } };
            try { if ((await VideoEncoder.isConfigSupported(o)).supported) l.push(o); } catch (e) {}
        }
        return l;
    }
    async function encode(o, mine) {
        var mux = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: FPS }, fastStart: 'in-memory' }), bad = null, n = Math.round((SECS + END) * FPS), step = 1, t0 = 0;
        var enc = new VideoEncoder({ output: function (c, m) { try { mux.addVideoChunk(c, m); } catch (e) { bad = bad || e; } }, error: function (e) { bad = bad || e; } }); q.h = null;
        try {
            enc.configure(o);
            for (var i = 0, k = 0; i < n; i += step, k++) {
                if (document.hidden) { await shown(); awake(true); } if (job !== mine || !q) throw new Error('closed'); if (bad) throw bad;
                draw(i / FPS); var f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(step * 1e6 / FPS) }); enc.encode(f, { keyFrame: k % 60 === 0 }); f.close();
                if (k === 3) t0 = performance.now(); if (k === 15 && (performance.now() - t0) / 12 > 70) step = 2;          // a slow phone: 15 pictures a second
                say(T('Video wird erstellt … {n} %', { n: Math.min(99, Math.round(100 * i / n)) }));
                do await nap(0); while (enc.encodeQueueSize > 3 && !bad && job === mine);
            }
            await enc.flush(); if (bad) throw bad; mux.finalize(); return new Blob([mux.target.buffer], { type: 'video/mp4' });
        } finally { try { if (enc.state !== 'closed') enc.close(); } catch (e) {} }
    }
    async function make() {
        if (!q || busy) return; busy = true; var mine = ++job, why = ''; cancelled = false; ready = null; cancelAnimationFrame(raf); $('repShare').disabled = true; $('repAgain').hidden = true; say(T('Video wird erstellt … {n} %', { n: 0 })); awake(true);
        try {
            var b = null, l = []; if (codecs()) { try { await script(); l = await configs(); if (!l.length) why = 'H.264'; } catch (e) { why = e.message; } }
            for (var i = 0; i < l.length && !b && job === mine; i++) { try { b = await encode(l[i], mine); } catch (e) { why = String(e && e.message || e); console.log('Video ' + l[i].codec + ' ' + l[i].hardwareAcceleration + ': ' + why); } }
            if (job !== mine || !q) return;
            if (!b) { try { b = await film(mine); } catch (e) { why = why || String(e && e.message || e); } } if (job !== mine || !q) return;
            if (!b || b.size < 1000) { say(T('Das Video hat nicht geklappt.') + (why ? ' (' + why.slice(0, 80) + ')' : '')); return; }
            window.Replay._last = b; await deliver(b, 'slopeday.' + (b.type.indexOf('mp4') > 0 ? 'mp4' : 'webm'));
        } finally { busy = false; awake(false); $('repShare').disabled = false; $('repAgain').hidden = false; }
    }
    /* Without WebCodecs: play it once more and film the canvas */
    function film(mine) {
        return new Promise(function (ok, no) {
            var t = type(); if (!t) { no(new Error(T('Dieses Handy kann hier kein Video aufnehmen.'))); return; } chunks = []; rec = new MediaRecorder(cv.captureStream(30), { mimeType: t, videoBitsPerSecond: 6000000 }); var r = rec;
            r.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); }; r.onerror = function (e) { if (rec === r) rec = null; no(e.error || new Error('MediaRecorder')); };
            r.onstop = function () { if (rec === r) rec = null; if (cancelled && job === mine) no(new Error(T('Der Bildschirm ist ausgegangen.'))); else ok(chunks.length && !cancelled ? new Blob(chunks, { type: t.split(';')[0] }) : null); };
            r.start(1000); play(function () { if (rec === r) r.stop(); });
        });
    }
    var ready = null;
    async function deliver(b, name) {
        ready = new File([b], name, { type: b.type }); var btn = '<button class="btn me" id="repSend"><span>' + T('Video ist fertig: teilen') + '</span>' + UI.icon('arrow') + '</button>';
        if (window.Native && Native.on || navigator.canShare && navigator.canShare({ files: [ready] })) { $('repState').innerHTML = btn; if (window.Native && Native.on) await send(); return; }      // a browser only opens the share sheet right after a tap
        var u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 4000); say(T('Video gespeichert.'));
    }
    async function send() {
        if (!ready) return; var f = ready;
        try { if (window.Native && Native.on) await Native.shareFile(f, f.name); else await navigator.share({ files: [f] }); }
        catch (e) { if (e && e.name === 'AbortError') return; $('repState').insertAdjacentHTML('beforeend', '<p class="note">' + T('Teilen nicht möglich.') + ' ' + UI.escapeHtml(String(e && e.message || e).slice(0, 90)) + '</p>'); }
    }
    function init() {
        $('repClose').onclick = close; $('repAgain').onclick = function () { if (!busy) play(); }; $('repShare').onclick = make;
        $('repState').addEventListener('click', function (e) { var n = e.target.closest('#repSend'); if (!n) return; n.disabled = true; send().then(function () { n.disabled = false; }); });
        document.addEventListener('visibilitychange', function () { if (document.hidden && rec) { cancelled = true; try { rec.stop(); } catch (e) {} } });
    }
    return { init: init, open: open, close: close, isOpen: function () { return !!q; }, _draw: function (t) { cancelAnimationFrame(raf); draw(t); }, _q: function () { return q; }, _len: function (s) { SECS = s; } };
})();
