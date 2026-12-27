/* ============================================================
 * crew.js -- the people you keep skiing with
 * ============================================================
 * A group is a key. After the first day together it is remembered with its names, so the next day needs no new link:
 * everybody who starts with the same group sees the others.
 *
 *   ski:crews   [{ id, k: key, name, who: [names], last, res, col: { resort: { person: { n, h, b } } } }]
 *
 * Collecting together: every phone tells its group which slopes it has ever skied, as one bit per slope (b), encrypted
 * like everything else. h says which map the bits belong to. No dates, no tracks.
 * Awards: at the end of a day everybody who really was first in something gets it said.
 * ============================================================ */

var Crew = (function () {
    'use strict';

    var KEY = 'ski:crews', MAX = 12;
    function read() { try { var l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
    function write(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) {} }
    function list() { return read().sort(function (a, b) { return b.last - a.last; }); }
    function find(id) { return read().filter(function (c) { return c.id === id; })[0] || null; }
    function change(id, fn) { var l = read(), c = l.filter(function (q) { return q.id === id; })[0]; if (!c) return null; fn(c); write(l); return c; }
    /* names: who was there today, without you */
    function met(id, key, res, names) {
        if (!id || !names.length) return; var l = read(), c = l.filter(function (q) { return q.id === id; })[0]; if (!c) { c = { id: id, k: key, name: '', who: [], last: 0, res: res, col: {} }; l.push(c); }
        c.last = Date.now(); c.res = res; names.forEach(function (n) { n = String(n).slice(0, 14); if (c.who.indexOf(n) < 0) c.who.push(n); }); c.who = c.who.slice(-12);
        write(l.sort(function (a, b) { return b.last - a.last; }).slice(0, MAX));
    }
    function names(c) { return c.who.length > 3 ? T('{a} und {n} weitere', { a: c.who.slice(0, 2).join(', '), n: c.who.length - 2 }) : c.who.join(', '); }
    function label(c) { return c.name || names(c); }
    function rename(id, n) { change(id, function (c) { c.name = String(n || '').trim().slice(0, 24); }); }
    function remove(id) { write(read().filter(function (c) { return c.id !== id; })); }

    /* ---- Slopes as bits ---- */
    function sorted(R) { return R._keys || (R._keys = Season.whole(R).map(function (g) { return g.key; }).sort()); }
    function print(R) { if (R._print) return R._print; var h = 5381, s = sorted(R).join('\n'); for (var i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return (R._print = h.toString(36)); }
    function pack(R, sl) { var k = sorted(R), b = new Uint8Array(Math.ceil(k.length / 8)); k.forEach(function (q, i) { if (sl[q]) b[i >> 3] |= 1 << (i & 7); }); return Crypt.b64urlEncode(b); }
    function unpack(R, s) { var o = {}, b; try { b = Crypt.b64urlDecode(s); } catch (e) { return o; } sorted(R).forEach(function (q, i) { if (b[i >> 3] >> (i & 7) & 1) o[q] = 1; }); return o; }
    function mine(R) { return { r: R.key, h: print(R), b: pack(R, Season.mine(R.key)) }; }
    /* Somebody of the group told what he has collected */
    function heard(id, key, who, name, m) {
        if (!m || typeof m.r !== 'string' || typeof m.b !== 'string' || typeof m.h !== 'string' || m.b.length > 80 || m.h.length > 12 || !/^[a-z0-9-]{2,30}$/.test(m.r) || !/^[\w-]{2,20}$/.test(who)) return;
        if (!find(id)) met(id, key, m.r, [name]);
        change(id, function (c) { var r = c.col[m.r] || (c.col[m.r] = {}); r[who] = { n: name, h: m.h, b: m.b }; var l = Object.keys(r); if (l.length > 20) delete r[l[0]]; });
    }
    /* -> { all: { slope: 1 }, who: [{ name, me, n }] } of the group id for a resort */
    function together(id, R) {
        var c = find(id), own = Season.mine(R.key), all = {}, l = [], named = {}; Season.whole(R).forEach(function (g) { named[g.key] = 1; });
        function add(name, sl, me) { var n = 0; Object.keys(sl).forEach(function (k) { if (named[k]) { all[k] = 1; n++; } }); l.push({ name: name, me: me, n: n }); }
        add(T('Du'), own, true); var r = c && c.col[R.key] || {}; Object.keys(r).forEach(function (w) { if (r[w].h === print(R)) add(r[w].n, unpack(R, r[w].b), false); });
        return { all: all, who: l.sort(function (a, b) { return b.n - a.n; }) };
    }

    /* ---- Awards. people: [{ name, me, c: Days.counter }] -> [{ k, who, me, v }], only for those who really were first ---- */
    var AW = {
        first: { t: 'Erster Lift', f: function (c) { return c.lifts.length ? -c.lifts[0].t : null; }, s: function (v) { return UI.clock(-v); } },
        drop:  { t: 'Meiste Höhenmeter', f: function (c) { return c.drop > 300 ? c.drop : null; }, s: function (v) { return UI.thou(v) + ' m'; } },
        pause: { t: 'Längste Pause', f: function (c) { return c.restMs > 900000 ? c.restMs : null; }, s: function (v) { return T('{n} Min.', { n: Math.round(v / 60000) }); } },
        many:  { t: 'Meiste verschiedene Pisten', f: function (c) { var n = Object.keys(c.sl()).length; return n > 2 ? n : null; }, s: function (v) { return String(v); } },
        long:  { t: 'Längste Abfahrt', f: function (c) { var m = c.descents().reduce(function (a, q) { return Math.max(a, q.drop); }, 0); return m > 200 ? m : null; }, s: function (v) { return UI.thou(v) + ' m'; } },
        black: { t: 'Am meisten Schwarz', f: function (c) { return c.by.s > 800 ? c.by.s : null; }, s: function (v) { return I18n.num(v / 1000, 1) + ' km'; } },
        blue:  { t: 'Am meisten Blau', f: function (c) { return c.by.b > 1500 ? c.by.b : null; }, s: function (v) { return I18n.num(v / 1000, 1) + ' km'; } },
        lifts: { t: 'Meiste Liftfahrten', f: function (c) { return c.lifts.length > 2 ? c.lifts.length : null; }, s: function (v) { return String(v); } }
    };
    function awards(people) {
        if (people.length < 2) return []; var won = [];
        Object.keys(AW).forEach(function (k) { var l = people.map(function (p) { return { p: p, v: AW[k].f(p.c) }; }).filter(function (q) { return q.v !== null; }).sort(function (a, b) { return b.v - a.v; }); if (l.length > 1 && l[0].v > l[1].v) won.push({ k: k, who: l[0].p.name, me: !!l[0].p.me, v: l[0].v }); });
        var had = {}, out = []; won.forEach(function (w) { if (!had[w.who]) { had[w.who] = 1; out.push(w); } }); won.forEach(function (w) { if (out.length < 5 && out.indexOf(w) < 0) out.push(w); }); return out;      // everybody once before anybody twice
    }
    function title(w) { return AW[w.k] ? T(AW[w.k].t) : ''; }
    function value(w) { return AW[w.k] && typeof w.v === 'number' ? AW[w.k].s(w.v) : ''; }

    return { list: list, find: find, met: met, label: label, names: names, rename: rename, remove: remove, mine: mine, heard: heard, together: together, awards: awards, title: title, value: value, AW: AW };
})();
