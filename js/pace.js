/* ============================================================
 * pace.js -- how often to ask GPS and to tell the others: saves battery
 * ============================================================
 * Radio and GPS are what empties a phone in a pocket. Both rest when nothing is happening:
 *
 *              position goes out   GPS (only in the app)
 *   skiing      every 5 s           every second
 *   in a lift   every 15 s          every 4 s, near the top like skiing
 *   resting     every 60 s          every 20 s
 *
 * Resting: within a few steps for two minutes. A change (out of the lift, off again) goes out at once.
 * Every report says when the next one comes (w), so nobody takes a resting friend for lost.
 * ============================================================ */

var Pace = (function () {
    'use strict';
    var REST_MS = 120000, STEP_M = 35;

    function create() {
        var a = null, was = '';                                          // a: where the rest began
        /* f: { x, y, t, acc, speed }, st: state of the tracker -> { mode, send, gps (ms), changed } */
        function feed(f, st) {
            var fast = f.speed !== null && f.speed > 2.5 && f.acc < 40;
            if (!a || fast || Math.hypot(f.x - a.x, f.y - a.y) > STEP_M + Math.min(60, f.acc || 0)) a = { x: f.x, y: f.y, t: f.t };
            var lift = st && st.mode === 'lift', mode = lift ? 'lift' : f.t - a.t >= REST_MS ? 'rest' : 'ski', top = lift && st.left < 30, changed = was !== '' && was !== mode; was = mode;
            return { mode: mode, changed: changed, send: mode === 'rest' ? 60000 : lift && !top ? 15000 : 5000, gps: mode === 'rest' ? 20000 : lift && !top ? 4000 : 1000 };
        }
        return { feed: feed };
    }
    /* After how long without a report is somebody lost? w: seconds until the next one, as he said */
    function lost(w) { return Math.max(45000, typeof w === 'number' && w > 0 ? Math.min(120, w) * 2200 : 0); }
    return { create: create, lost: lost };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Pace;
