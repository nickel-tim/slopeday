/* ============================================================
 * sim.js -- the demo: a ski day on real lifts and slopes
 * ============================================================
 * Four friends and you. Everybody has a list of lifts he wants to ride; the way there is found
 * in the network of the resort, everybody with his own taste for blue, red or black. When a
 * meeting point is set, by you or by one of them, all of them change their plan and go there.
 *
 * Runs only on this phone: no GPS, no network. The positions carry GPS noise and go through
 * the same tracker as real ones.
 * ============================================================ */

var Sim = (function () {
    'use strict';

    var CREW = {
        kitzbuehel: [
            { id: 'me', like: 'r', pace: 1.05, at: 'Hahnenkammbahn', top: 1, go: ['Walde', 'Ehrenbachhöhe', 'Steinbergkogel', 'Jufen', 'Kasereck', 'Silberstube', 'Sonnenrast', 'Fleckalmbahn', 'Steinbergkogel'] },
            { id: 'anna', name: 'Anna', like: 's', pace: 1.2, at: 'Steinbergkogel', go: ['Steinbergkogel', 'Jufen', 'Brunn', 'Pengelstein II', 'Hochsaukaser', 'Kasereck', 'Steinbergkogel'] },
            { id: 'ben', name: 'Ben', like: 'b', pace: .85, at: 'Sonnenrast', go: ['Ochsalm', 'Sonnenrast', 'Ehrenbachhöhe', 'Maierlbahn', 'Sonnenrast'] },
            { id: 'carla', name: 'Carla', like: 'r', pace: 1, at: 'Fleckalmbahn', go: ['Fleckalmbahn', 'Ehrenbachhöhe', 'Walde', 'Steinbergkogel', 'Jufen'] },
            { id: 'dirk', name: 'Dirk', like: 'b', pace: .7, at: 'Ehrenbachhöhe', go: ['Ehrenbachhöhe', 'Sonnenrast', 'Jufen', 'Sonnenrast', 'Ochsalm'] } ],
        schladming: [
            { id: 'me', like: 'r', pace: 1.05, at: 'Planaibahn II', top: 1, go: ['Lärchkogelbahn', 'Märchenwiesebahn', 'Burgstallalmbahn', 'Fastenberg 6er', 'Planaibahn II', 'Planai West II', 'Planaibahn II'] },
            { id: 'anna', name: 'Anna', like: 's', pace: 1.2, at: 'Burgstallalmbahn', go: ['Mitterhausalm II', 'Burgstallalmbahn', 'Fastenberg 6er', 'Lärchkogelbahn', 'Planaibahn I'] },
            { id: 'ben', name: 'Ben', like: 'b', pace: .85, at: 'Märchenwiesebahn', go: ['Weitmoos-Tellerlift', 'Märchenwiesebahn', 'Burgstallalmbahn', 'Lärchkogelbahn'] },
            { id: 'carla', name: 'Carla', like: 'r', pace: 1, at: 'Planaibahn I', go: ['Planaibahn II', 'Burgstallalmbahn', 'Märchenwiesebahn', 'Fastenberg 6er'] },
            { id: 'dirk', name: 'Dirk', like: 'b', pace: .7, at: 'Lärchkogelbahn', go: ['Lärchkogelbahn', 'Märchenwiesebahn', 'Weitmooslift', 'Lärchkogelbahn'] } ]
    };
    var MEET = { kitzbuehel: ['Sonnenrast'], schladming: ['Schafalm Planai', 'Schafalm'] };
    var TASTE = { b: { b: .7, r: 1.6, s: 5 }, r: { b: 1.15, r: .7, s: 1.5 }, s: { b: 1.5, r: .9, s: .5 } }, SPEED = { b: 9.5, r: 12, s: 10, f: 7, c: 5 };

    function rnd() { return Math.random(); }
    function gauss(s) { return s * Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.283 * rnd()); }

    /* o: { resort, meId, meName, end: seconds } */
    function create(o) {
        var R = o.resort, sim = { t: 0, t0: Date.now(), done: false, end: o.end || 5400, meet: null };
        function lift(n) { return R.lifts.filter(function (l) { return l.name === n; })[0]; }
        var crew = CREW[R.key].map(function (c, i) {
            var l = lift(c.at), p = { id: c.id === 'me' ? o.meId : 'sim-' + c.id, name: c.id === 'me' ? o.meName : c.name, me: c.id === 'me', like: c.like, pace: c.pace, go: c.go.map(lift).filter(Boolean), next: 0, node: c.top ? l.n1 : l.n0, plan: [], wait: c.top ? 5 : i * 25, phase: i * 1.7, v: 0, x: 0, y: 0 };
            p.x = R.N[p.node].x; p.y = R.N[p.node].y; p.off = {};
            return p;
        });
        sim.now = function () { return sim.t0 + sim.t * 1000; };

        /* Way to a node as a chain of edges */
        function route(p, to) {
            var res = Resorts.reach(R, [[p.node, 0]], function (l) { return l.lift ? 1 : (TASTE[p.like][l.d] || 1.2) * (p.off[l.id] || (p.off[l.id] = .7 + rnd() * .8)); }), n = Resorts.trail(res, to), out = [];
            if (!n) return null;
            for (var i = 1; i < n.length; i++) out.push({ a: n[i - 1], b: n[i], by: res.by[n[i]].by });
            return out;
        }
        function think(p) {
            if (sim.meet) { p.plan = p.node === sim.meet.node ? [] : route(p, sim.meet.node) || []; p.there = !p.plan.length; if (p.there) p.wait = 1e9; return; }
            var gd = p.me && sim.guide ? sim.guide(p.node) : null; if (gd) { p.plan = gd; return; }                // follows the route you planned
            for (var i = 0; i < 6; i++) {
                var l = p.go[p.next++ % p.go.length]; if (p.node === l.n1) continue;
                var w = p.node === l.n0 ? [] : route(p, l.n0); if (!w) continue;
                p.plan = w.concat([{ a: l.n0, b: l.n1, by: l }]); return;
            }
        }
        sim.setMeet = function (m) {                                     // m: spot or null
            sim.meet = m; sim.meetAt = sim.t; sim.all = null;
            crew.forEach(function (p) { p.there = false; if (p.wait > 1e6) p.wait = 5 + rnd() * 20; p.plan = p.edge ? [p.edge] : []; p.redo = true; if (!p.edge) p.plan = []; });
        };
        sim.lead = function (f) { sim.guide = f; crew.forEach(function (p) { if (p.me && !sim.meet) { p.redo = true; p.plan = []; } }); };       // f(node) -> edges or null
        function move(p) {
            if (p.wait > 0) { p.wait--; p.v = 0; return; }
            if (!p.edge) {
                if (p.redo || !p.plan.length) { p.redo = false; think(p); if (!p.plan.length) { p.v = 0; return; } }
                p.edge = p.plan.shift(); p.done = 0;
                if (p.edge.by && p.edge.by.lift) { p.wait = Math.round(p.edge.by.kind === 'carpet' ? 6 : 25 + rnd() * 45); var w = p.edge; crew.forEach(function (q) { if (q !== p && q.edge && q.edge.by === w.by && q.edge.a === w.a && !q.done && q.wait > 0) p.wait = q.wait; }); return; }      // whoever queues at the same time sits down together
            }
            var e = p.edge, A = R.N[e.a], B = R.N[e.b], L = Math.max(.1, Math.hypot(B.x - A.x, B.y - A.y)), l = e.by, v;
            if (l && l.lift) v = l.len / (l.min * 60);
            else { var up = (B.h - A.h) / L; v = !l || up > .02 ? 1.4 : up > -.04 ? 5 : (SPEED[l.d] || 7) * p.pace * (1 + .25 * Math.sin(sim.t / 11 + p.phase)); v = p.v + Math.max(-2.5, Math.min(1.6, v - p.v)); if (rnd() < .0011 && l) p.wait = 15 + rnd() * 50; }
            p.v = Math.max(.6, v); p.done += p.v;
            while (p.done >= L) {                                       // one second may cross several short pieces
                p.node = e.b; p.done -= L;
                if (p.redo) { p.edge = null; p.done = 0; break; }
                var nx = p.plan[0]; if (!nx || (l && l.lift) || (nx.by && nx.by.lift)) { p.edge = null; p.done = 0; break; }
                e = p.edge = p.plan.shift(); A = R.N[e.a]; B = R.N[e.b]; L = Math.max(.1, Math.hypot(B.x - A.x, B.y - A.y)); l = e.by;
            }
            if (!p.edge) { A = B = R.N[p.node]; L = 1; }
            var f = p.edge ? p.done / L : 0, nX = -(B.y - A.y) / L, nY = (B.x - A.x) / L, turn = p.edge && l && !l.lift && p.v > 4 ? 6 * Math.sin(sim.t * .9 + p.phase) : 0;
            p.x = A.x + f * (B.x - A.x) + nX * turn; p.y = A.y + f * (B.y - A.y) + nY * turn;
        }
        /* One second -> positions of all */
        sim.step = function () {
            sim.t++;
            crew.forEach(move);
            if (sim.meet && !sim.all && crew.every(function (p) { return p.there; })) sim.all = sim.t;
            if (sim.meet && sim.all && sim.t - sim.all > 240) { sim.setMeet(null); sim.left = true; }
            if (sim.t >= sim.end) sim.done = true;
            return crew.map(function (p) { var q = R.frame.toLatLon(p.x + gauss(2.5), p.y + gauss(2.5)); return { id: p.id, name: p.name, me: p.me, lat: q.lat, lon: q.lon, ele: null, speed: Math.max(0, p.v + (p.v ? gauss(.3) : 0)), t: sim.now() }; });
        };
        var script = [{ at: o.lead + 45, who: 'sim-carla', n: 'Carla', meet: MEET[R.key] }, { at: o.lead + 95, who: 'sim-dirk', n: 'Dirk', q: 'drink' }], si = 0;
        sim.due = function () { var out = []; while (si < script.length && script[si].at <= sim.t) out.push(script[si++]); return out; };
        sim.crew = crew;
        return sim;
    }
    function has(key) { return !!CREW[key]; }
    return { create: create, has: has };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
