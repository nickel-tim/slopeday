/* ============================================================
 * fall.js -- a hard fall and then no movement: ask, and tell the group if nobody answers
 * ============================================================
 * Off unless switched on, and marked as a test: it can miss a fall and it can ask for nothing.
 *
 *   1. a blow: the acceleration sensor shows more than BLOW g while you were skiing (GPS, last seconds)
 *   2. quiet: for QUIET seconds you do not leave the place and the phone hardly moves
 *   3. the question over the whole screen, with vibration and voice, for ASK seconds
 *   4. no answer: the group gets a call for help with your place. The rescue service is never called by the app.
 *
 * The blow comes from the installed app (PhonePlugin: also with the screen off) or, in a browser, from the page as long
 * as the screen is on.
 * ============================================================ */

var Fall = (function () {
    'use strict';

    var BLOW = 3.5, QUIET = 40000, ASK = 60000, SKI = 4;                    // SKI: m/s
    var cfg = null, on = false, native = null, speeds = [], here = null, cand = null, stir = 0, timer = null, left = 0, ticking = null, last = 0, seen = false;
    function $(id) { return document.getElementById(id); }
    function wanted() { try { return localStorage.getItem('ski:fall') === '1'; } catch (e) { return false; } }
    async function set(v) {
        if (v && !(window.Native && Native.on) && window.DeviceMotionEvent && DeviceMotionEvent.requestPermission) { try { if (await DeviceMotionEvent.requestPermission() !== 'granted') return false; } catch (e) { return false; } }
        try { localStorage.setItem('ski:fall', v ? '1' : '0'); } catch (e) {} if (!v) stop(); return true;
    }
    function motion(e) { var a = e.accelerationIncludingGravity; if (!a || a.x === null) return; seen = true; var m = Math.hypot(a.x, a.y, a.z) / 9.81; if (m > BLOW) blow(m); else if (Math.abs(m - 1) > .35) moved(); }
    function start() {
        if (on || !wanted()) return; on = true; speeds = []; cand = null;
        native = window.Native && Native.on ? Native.motion(function (e) { if (e.g > BLOW) blow(e.g); else moved(); }) : null;
        Promise.resolve(native).then(function (ok) { if (on && !ok) window.addEventListener('devicemotion', motion); });
        ticking = setInterval(tick, 2000);
    }
    function stop() { if (!on) return; on = false; clearInterval(ticking); window.removeEventListener('devicemotion', motion); if (native) Native.motion(null); native = null; cand = null; answer(true); }
    /* f: { x, y, t, speed } from every position */
    function feed(f) { if (!on) return; here = f; speeds.push({ t: Date.now(), v: f.speed || 0 }); while (speeds.length && Date.now() - speeds[0].t > 12000) speeds.shift(); if (cand && cand.x !== null && Date.now() - cand.t > 8000 && Math.hypot(f.x - cand.x, f.y - cand.y) > 25) cand = null; }
    function fast() { return speeds.some(function (s) { return Date.now() - s.t < 10000 && s.v >= SKI; }); }
    function blow() { var t = Date.now(); if (cand && t - cand.t < 5000 || t - last < 120000 || !fast() || cfg.sitting()) return; cand = { t: t, x: null, y: null }; stir = 0; }
    /* The phone moves by itself: somebody gets up. A single knock is nothing. */
    var lastStir = 0;
    function moved() { var t = Date.now(); if (!cand || t - cand.t < 10000 || t - lastStir < 1500) return; lastStir = t; if (++stir >= 5) cand = null; }
    function tick() {
        if (!cand) return; var t = Date.now(); if (cand.x === null && here && t - cand.t > 6000) { cand.x = here.x; cand.y = here.y; }
        if (t - cand.t > QUIET) { cand = null; last = t; ask(); }
    }
    function ask() {
        left = ASK / 1000; $('fallAsk').hidden = false; cfg.alarm(T('Alles okay?'), T('Tippe, sonst rufst du in {n} Sekunden deine Gruppe.', { n: left })); clearInterval(timer);
        timer = setInterval(function () { left--; $('fallLeft').textContent = left; if (left % 10 === 0 && left > 0) cfg.alarm(T('Alles okay?')); if (left <= 0) { answer(); cfg.help(); } }, 1000); $('fallLeft').textContent = left;
    }
    function answer() { clearInterval(timer); timer = null; $('fallAsk').hidden = true; }
    /* c: { sitting() -> in a lift, alarm(title, text), help() } */
    function init(c) { cfg = c; $('fallOk').onclick = function () { answer(); }; $('fallHelp').onclick = function () { answer(); cfg.help(true); }; }
    return { init: init, start: start, stop: stop, feed: feed, wanted: wanted, set: set, works: function () { return seen; }, _blow: blow, _state: function () { return { on: on, cand: cand, asking: !!timer, stir: stir }; } };
})();
