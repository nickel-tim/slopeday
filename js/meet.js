/* ============================================================
 * meet.js -- where does the group meet?
 * ============================================================
 * For everybody the time to every hut and lift station is computed over the slopes and lifts.
 * The best place is the one where the LAST of the group arrives first. A hut gets a small bonus:
 * whoever waits there sits warm.
 * ============================================================ */

var Meet = (function () {
    'use strict';

    var HUT_BONUS_S = 100, cfg = null, R = null, list = [], open = false;
    function $(id) { return document.getElementById(id); }

    function kind(s) { return s.kind === 'hut' ? T('Hütte') : s.kind === 'bar' ? T('Bar') : s.kind === 'top' ? T('Bergstation') : s.kind === 'low' ? T('Talstation') : T('Standort'); }
    /* people: [{ entry: [[node, seconds]] }] -> [{ spot, worst }], best first */
    function suggest(R, people) {
        var res = people.map(function (p) { return Resorts.reach(R, p.entry).t; }).filter(function (t) { return t; }), out = [];
        if (!res.length) return [];
        Resorts.spots(R).forEach(function (s) {
            var worst = 0; res.forEach(function (t) { worst = Math.max(worst, t[s.node]); });
            if (isFinite(worst)) out.push({ spot: s, worst: worst, rank: Math.max(worst, 60) - (s.kind === 'hut' ? HUT_BONUS_S : 0) });
        });
        out.sort(function (a, b) { return a.rank - b.rank; });
        return out.filter(function (a, i) { return !out.slice(0, i).some(function (b) { return Math.hypot(a.spot.x - b.spot.x, a.spot.y - b.spot.y) < 220; }); });
    }
    function row(s, right) { return '<button class="lrun" data-spot="' + s.id + '"><span class="badge lift">' + UI.icon(s.kind === 'hut' ? 'hut' : s.kind === 'bar' ? 'drink' : s.kind === 'me' ? 'me' : 'lift') + '</span><span><b>' + UI.escapeHtml(s.show || s.name) + '</b><small>' + kind(s) + ', ' + UI.thou(s.h) + ' m</small></span><span class="lv num">' + (right || '') + '</span></button>'; }

    function show() {
        open = true; R = cfg.resort(); list = Resorts.spots(R).slice();
        var ppl = cfg.people(), here = cfg.here(), best = suggest(R, ppl);
        if (here) list.push(here);
        $('meetOff').hidden = !cfg.current();
        $('meetBest').innerHTML = best.slice(0, 5).map(function (b) { return row(b.spot, T('{n} Min.', { n: UI.mins(b.worst) })); }).join('') + (here ? row(here, '') : '') || '<div class="empty">' + T('Noch kein Standort.') + '</div>';
        $('meetFind').value = ''; $('meetAll').innerHTML = '';
        $('meetPage').hidden = false; $('meetPage').scrollTop = 0;
    }
    function hide() { open = false; $('meetPage').hidden = true; }
    function find() {
        var q = $('meetFind').value.trim().toLowerCase();
        $('meetAll').innerHTML = q.length < 2 ? '' : list.filter(function (s) { return s.name.toLowerCase().indexOf(q) >= 0; }).slice(0, 12).map(function (s) { return row(s); }).join('') || '<div class="empty">' + T('Nichts gefunden.') + '</div>';
    }
    /* c: { resort(), people() -> [{entry}], here() -> spot or null, current(), choose(spot|null), onMap() } */
    function init(c) {
        cfg = c;
        $('meetPage').addEventListener('click', function (e) { var b = e.target.closest('[data-spot]'); if (!b) return; var s = list.filter(function (x) { return x.id === b.dataset.spot; })[0]; hide(); cfg.choose(s); });
        $('meetOff').addEventListener('click', function () { hide(); cfg.choose(null); });
        $('meetClose').addEventListener('click', hide);
        $('meetOnMap').addEventListener('click', function () { hide(); cfg.onMap(); });
        $('meetFind').addEventListener('input', find);
    }
    return { init: init, show: show, hide: hide, suggest: suggest, kind: kind, isOpen: function () { return open; } };
})();
