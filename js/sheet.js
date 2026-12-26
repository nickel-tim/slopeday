/* ============================================================
 * sheet.js -- the band at the bottom that slides out of the way
 * ============================================================
 * The map fills the screen, everything else lies in a sheet on top of it. Swiping it down or moving the map
 * slides it away, swiping up or a tap on its lip brings it back.
 *
 *   <div class="drawer"><button class="lip"></button><div class="peek">stays</div><div class="more">goes</div></div>
 *
 * --sh on the parent is the visible height; the buttons on the map stand on it.
 * ============================================================ */

var Sheet = (function () {
    'use strict';

    /* o: { changed(height) } -> { open, close, isOpen, height, fresh } */
    function make(el, o) {
        o = o || {}; var lip = el.querySelector('.lip'), more = el.querySelector('.more'), par = el.parentNode, on = true, y0 = 0, base = 0, drag = false, moved = false, last = 0, v = 0, t0 = 0, sh = -1;
        function gap() { return more.offsetHeight; }
        function height() { return el.offsetHeight - (on ? 0 : gap()); }
        function place(y, slide) { el.style.transition = slide ? '' : 'none'; el.style.transform = y ? 'translateY(' + y + 'px)' : ''; }
        function settle() {
            place(on ? 0 : gap(), true); el.classList.toggle('closed', !on); more.inert = !on; lip.setAttribute('aria-expanded', on ? 'true' : 'false'); lip.setAttribute('aria-label', on ? T('Leiste einklappen') : T('Leiste ausklappen'));
            var h = height(); if (Math.abs(h - sh) > 1 && h > 0) { sh = h; par.style.setProperty('--sh', h + 'px'); if (el.id === 'liveSheet') document.body.style.setProperty('--sh-live', h + 'px'); if (o.changed) o.changed(h); }
        }
        function set(x) { if (on === x) return; on = x; settle(); }
        el.addEventListener('pointerdown', function (e) {
            if (e.target.closest('input,.hscroll') || (e.target.closest('.more') && el.scrollTop > 0)) return;
            drag = true; moved = false; y0 = last = e.clientY; t0 = performance.now(); v = 0; base = on ? 0 : gap();
        });
        window.addEventListener('pointermove', function (e) {
            if (!drag) return; var d = e.clientY - y0; if (!moved && Math.abs(d) < 9) return;
            if (!moved) { if (on && d < 0 || on && more.scrollTop > 0) { drag = false; return; } moved = true; }
            var n = performance.now(); v = .6 * v + .4 * (e.clientY - last) / Math.max(1, n - t0); last = e.clientY; t0 = n; place(Math.max(0, Math.min(gap(), base + d)), false);
        });
        function up() { if (!drag) return; drag = false; if (!moved) return; var y = Math.max(0, Math.min(gap(), base + last - y0)); on = Math.abs(v) > .35 ? v < 0 : y < gap() / 2; settle(); el.dataset.dragged = '1'; setTimeout(function () { delete el.dataset.dragged; }, 60); }
        window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
        el.addEventListener('click', function (e) { if (el.dataset.dragged) { e.preventDefault(); e.stopPropagation(); } }, true);              // a swipe that began on a button presses nothing
        lip.addEventListener('click', function () { set(!on); });
        if (window.ResizeObserver) new ResizeObserver(function () { if (!drag) settle(); }).observe(el);
        settle();
        return { open: function () { set(true); }, close: function () { set(false); }, isOpen: function () { return on; }, height: height, fresh: settle };
    }
    return { make: make };
})();
