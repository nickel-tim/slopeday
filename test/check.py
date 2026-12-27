"""Clicks through the real page in Chrome.   python3 test/check.py       (needs Playwright + Chrome)

Self-contained: starts its own small web server; the other phones are played by the test.
Images end up in test/debug/.
"""
import functools, http.server, json, os, pathlib, re, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]; OUT = ROOT / 'test' / 'debug'; OUT.mkdir(exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT))); threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:%d/' % srv.server_port
ok = []
def check(n, c, info=''): ok.append(bool(c)); print('OK   ' if c else 'FAIL ', n, '' if c else info)

INSIDE = "s => { const r = document.querySelector(s).getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.left >= 0 && r.right <= innerWidth + .5 && r.bottom <= innerHeight + .5; }"
# text that is cut off or runs over its neighbour on the live screen
OVER = """() => { const a = document.querySelector('.mapbig').getBoundingClientRect(), b = document.querySelector('.maptxt').getBoundingClientRect(); return a.right > b.left + 2 || b.right > innerWidth; }"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']); errs = []
    def phone(w=390, h=844, dark=False, geo=None, lang='de'):
        kw = dict(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True, locale='de-DE', color_scheme='dark' if dark else 'light')
        if geo: kw.update(geolocation={'latitude': geo[0], 'longitude': geo[1], 'accuracy': 5}, permissions=['geolocation'])
        c = b.new_context(**kw); pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.goto(BASE + '?lang=' + lang); pg.wait_for_timeout(900); return c, pg
    def txt(pg, s): return pg.inner_text(s)
    def shot(pg, n): pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / (n + '.png')))
    def until(pg, js, sec=60, warp=20):
        pg.click('[data-warp="%d"]' % warp); t = time.time()
        while time.time() - t < sec and not pg.evaluate(js): pg.wait_for_timeout(250)
        pg.click('[data-warp="1"]'); pg.wait_for_timeout(1100); return pg.evaluate(js)

    print('--- Data')
    c, pg = phone()
    for k, lifts, slope in (('kitzbuehel', ['Hahnenkammbahn', 'Fleckalmbahn', '3S Bahn', 'Steinbergkogel', 'Hornbahn I'], '21'), ('schladming', ['Planaibahn I', 'Gipfelbahn Hochwurzen', 'Silver Jet', 'Hauser Kaiblingbahn'], '1')):
        r = pg.evaluate("""([k, lifts, slope]) => { const R = Resorts.get(k), t = Resorts.reach(R, [[R.lifts.find(l => l.name === lifts[0]).n0, 0]]).t;
          return { l: lifts.every(n => R.lifts.some(l => l.name === n)), up: R.lifts.every(l => l.h1 >= l.h0), s: R.groups.some(g => g.ref === slope), km: R.km, huts: R.huts.length, reach: R.lifts.filter(l => isFinite(t[l.n0])).length / R.lifts.length, hole: R.runs.some(r => r.pts.some(p => p.h < 500 || p.h > 2400)) }; }""", [k, lifts, slope])
        check(k + ': known lifts and slopes, lifts go up, heights plausible', r['l'] and r['up'] and r['s'] and not r['hole'] and r['km'] > 100 and r['huts'] > 40, r)
        check(k + ': the network is connected', r['reach'] > (.7 if k == 'kitzbuehel' else .99), r['reach'])
    m = pg.evaluate("""() => { const out = {}; ['kitzbuehel', 'schladming'].forEach(k => { const R = Resorts.get(k), s = Sim.create({ resort: R, meId: 'x', meName: 'x', lead: 0, end: 3600 }), C = {}; let n = 0, good = 0, lifts = 0, seen = {};
        while (!s.done) s.step().forEach(m => { const q = C[m.id] || (C[m.id] = Days.counter(R)), st = q.feed(m), p = s.crew.find(x => x.id === m.id), e = p.edge; if (!e || !e.by || p.wait > 0) return; n++; if (e.by.lift ? st.lift === e.by : st.run && st.run.grp === e.by.grp) good++; }); out[k] = good / n; }); return out; }""")
    check('the tracker knows lift and slope from noisy positions', min(m.values()) > .85, m)

    print('--- Home and resort')
    check('home: both resorts, no demo button', pg.locator('.tile').count() == 2 and 'Demo' not in txt(pg, '#v-home') and pg.evaluate(INSIDE, '#v-home [data-go="days"]')); shot(pg, 'home')
    pg.click('[data-res="schladming"]'); pg.wait_for_timeout(500); check('resort: name, map, start, demo', txt(pg, '#resName') == 'Schladming' and pg.evaluate(INSIDE, '#btnDay') and pg.locator('#btnDemo').is_visible()); shot(pg, 'resort')
    pg.click('[data-go="list"]'); n = pg.locator('#listBox .lrun').count(); pg.click('[data-lt="runs"]'); check('lists of lifts and slopes', n > 30 and pg.locator('#listBox .lrun').count() > 60); shot(pg, 'list')
    check('honest about what is open', 'nicht, was heute offen ist' in txt(pg, '#listNote') and 'planai.at' in txt(pg, '#listNote'))
    pg.locator('#listBox .lrun').nth(2).click(); pg.wait_for_timeout(600); check('a slope from the list is marked on the map', pg.locator('#resPick').is_visible() and pg.locator('#resPick .badge').count() == 1); shot(pg, 'pick'); pg.click('#resPick [data-x]'); pg.click('#v-resort .x.round')

    print('--- Demo in both resorts')
    for k in ('kitzbuehel', 'schladming'):
        pg.click('[data-res="%s"]' % k); pg.click('#btnDemo'); pg.wait_for_timeout(1500)
        check(k + ': map right away, four friends below it with slope or lift', pg.locator('#who [data-who]').count() == 4 and pg.locator('#who .badge').count() > 0 and pg.locator('#liveMap canvas').last.is_visible(), txt(pg, '#who')); pg.click('#who [data-who] >> nth=1'); pg.wait_for_timeout(700); check(k + ': a tap on a name jumps there', pg.locator('#livePick').is_visible() and all(x in txt(pg, '#livePick') for x in ('km/h', 'bergab', 'auf Pisten', 'Abfahrten', 'Spitze', 'von dir entfernt')), txt(pg, '#livePick')); shot(pg, k + '-jump'); a = txt(pg, '.pstats'); check(k + ': the numbers of a friend go on live', any(txt(pg, '.pstats') != a or pg.wait_for_timeout(1000) for _ in range(75)), a); pg.click('#livePick [data-close]'); check(k + ': card closes', not pg.locator('#livePick').is_visible())
        check(k + ': a friend suggests a meeting point, everybody has a time to it', until(pg, "!document.querySelector('#meetBar').hidden", 30, 5) and pg.locator('#who i').count() == 4 and 'Min.' in txt(pg, '#meetBar'), txt(pg, '#v-live')); shot(pg, k + '-meet')
        up = until(pg, "document.querySelector('#v-live').classList.contains('up')"); check(k + ': on a lift the screen lights up and counts minutes', up and 'Min.' in txt(pg, '#bigUnit') and 'bis' in txt(pg, '#nowR') and not pg.evaluate(OVER), txt(pg, '#bigUnit')); shot(pg, k + '-up')
        pg.click('#liveMap .map3d'); pg.wait_for_timeout(2500); shot(pg, k + '-map'); pg.click('#liveMap .map3d')
        check(k + ': all of them get there', until(pg, "[...document.querySelectorAll('#who i')].filter(e => e.textContent === 'da').length === 3 && document.querySelector('#meetBar').innerText.includes('Du bist da')", 90), txt(pg, '#who')); shot(pg, k + '-there')
        check(k + ': large number and unit never collide', not pg.evaluate(OVER))
        check(k + ': then they go on', until(pg, "document.querySelector('#meetBar').hidden", 60))
        if k == 'kitzbuehel':
            pg.click('#btnMeet'); pg.wait_for_timeout(300); check('suggestions: fastest first, within reach of all', pg.locator('#meetBest .lrun').count() == 6 and pg.locator('#meetBest .lv').first.inner_text().endswith('Min.')); shot(pg, 'suggest')
            pg.fill('#meetFind', 'streifalm'); check('search finds a hut', 'Streifalm' in txt(pg, '#meetAll')); pg.click('#meetAll .lrun'); pg.wait_for_timeout(1200); check('your own meeting point counts for all', 'Streifalm' in txt(pg, '#meetBar'))
            pg.click('#btnMsg'); check('six messages', pg.locator('#msgGrid button').count() == 6); pg.click('[data-msg="help"]'); pg.click('[data-msg="help"]'); check('help: says where you are and who to call', re.search(r'47\.\d{5} N 12\.\d{5} O', txt(pg, '#mfText')) and 'Bergrettung' in txt(pg, '#mfText'), txt(pg, '#mfText')); shot(pg, 'help'); pg.click('[data-mf="close"]')
            pg.click('#btnPocket'); pg.mouse.click(195, 300); check('pocket: black and deaf', pg.locator('#pocket').is_visible()); shot(pg, 'pocket')
            bx = pg.locator('#pocketOff').bounding_box(); pg.mouse.move(bx['x'] + 60, bx['y'] + 30); pg.mouse.down(); pg.wait_for_timeout(300); pg.mouse.up(); still = pg.locator('#pocket').is_visible(); pg.mouse.down(); pg.wait_for_timeout(1100); pg.mouse.up(); check('... a short touch does not wake it, holding does', still and not pg.locator('#pocket').is_visible())
        pg.click('#btnStop'); pg.wait_for_selector('.sumbig'); d = pg.evaluate("[...document.querySelectorAll('.sumtile b')].map(e => e.textContent)"); check(k + ': page of the day with real numbers', int(txt(pg, '.sumbig b').replace('.', '')) > 400 and float(d[0].replace(',', '.')) > 2 and 20 < int(d[2]) < 90, d); shot(pg, k + '-day')
        check(k + ': slider moves through the day', pg.evaluate("(() => { const a = document.querySelector('#sumT').textContent, s = document.querySelector('#sumPos'); s.value = 60; s.oninput(); return a !== document.querySelector('#sumT').textContent; })()"))
        pg.click('#sumClose'); check(k + ': the demo is not stored', pg.evaluate("Days.list().length") == 0); pg.click('#v-resort .x.round')
    png = pg.evaluate("(async () => { const R = Resorts.get('kitzbuehel'), s = Sim.create({ resort: R, meId: 'x', meName: 'x', lead: 0, end: 5000 }), pts = []; while (!s.done) { const m = s.step()[0]; if (s.t % 4 === 0) pts.push(m); } const c = Days.analyse(R, pts), d = Days.make({ resort: R.key, pts, c }); const f = await Summary.picture(d, c, R); return await new Promise(r => { const q = new FileReader(); q.onload = () => r(q.result); q.readAsDataURL(f); }); })()")
    import base64; (OUT / 'share.png').write_bytes(base64.b64decode(png.split(',')[1])); check('picture to share', len(png) > 20000); c.close()

    print('--- A real day: two phones, real positions')
    start = (47.44319, 12.38934)                                                       # Hahnenkammbahn, base station
    ca, A = phone(geo=start); A.click('[data-go="more"]'); A.fill('#inName', 'Tim'); A.press('#inName', 'Tab'); A.click('#v-more .x'); A.click('[data-res="kitzbuehel"]'); A.click('#btnDay'); A.wait_for_timeout(700)
    check('lobby: you, QR code, link', 'bereit' in txt(A, '#lobbyList') and A.locator('#btnQr svg').count() == 1); A.evaluate("wireIn({ i: 'ben', n: '<b>Ben</b>', p: 1, pa: 47.4432, po: 12.3894, t: Date.now() })"); check('Ben arrives, his name stays plain text', 'zu zweit' in txt(A, '#lobbyTitle') and '<b>Ben</b>' in txt(A, '#lobbyList')); shot(A, 'lobby')
    A.evaluate("Object.defineProperty(navigator, 'share', { value: d => { window.shared = d.url; return Promise.resolve(); }, configurable: true })"); A.click('#btnShare'); url = A.evaluate('shared'); check('link: key, resort and name behind the #', re.search(r'#k=[\w-]{20,}&r=kitzbuehel&n=Tim$', url), url)
    cb = b.new_context(viewport={'width': 390, 'height': 844}, locale='de-DE', device_scale_factor=2); B = cb.new_page(); B.on('pageerror', lambda e: errs.append(str(e))); B.goto(url); B.wait_for_timeout(1000)
    check('invited: who waits, which resort', txt(B, '#joinTitle') == 'Tim wartet auf dich.' and 'Kitzbühel' in txt(B, '#joinLead')); shot(B, 'join'); B.fill('#joinName', 'Ben'); B.click('#btnJoin'); B.wait_for_timeout(500); check('... one tap leads to the lobby of that resort', B.locator('#v-lobby.active').count() == 1 and txt(B, '#lobbyRes') == 'Kitzbühel'); cb.close()
    A.click('#btnStart'); A.wait_for_timeout(500)
    # time runs faster for the page: Tim rides up the Hahnenkammbahn, one position per second
    A.evaluate("""() => { const R = Resorts.get('kitzbuehel'), l = R.lifts.find(x => x.name === 'Hahnenkammbahn'), a = l.pts[0], b = l.pts[l.pts.length - 1], t0 = Date.now() - 330000; window.feed = (f, s) => { const la = a.lat + f * (b.lat - a.lat), lo = a.lon + f * (b.lon - a.lon); wireIn({ i: 'ben', n: 'Ben', la: la, lo: lo, v: 5, t: t0 + s * 1000 }); }; for (let s = 0; s <= 330; s++) feed(s / 444, s); }"""); A.wait_for_timeout(1200)
    check('Ben is seen in the lift by his positions alone', 'Hahnenkammbahn' in txt(A, '#who') and '↑' in txt(A, '#who'), txt(A, '#who'))
    A.evaluate("wireIn({ i: 'ben', n: 'Ben', la: 47.4309, lo: 12.3766, v: 5, t: Date.now(), s: [4321, 23400, 17, 214] })"); A.wait_for_timeout(1300); A.click('#who [data-who="ben"]'); A.wait_for_timeout(700); check('a friend shows the totals his own phone sends', all(x in txt(A, '#livePick') for x in ('4.321', '23,4', '17', '77')), txt(A, '#livePick')); shot(A, 'friend')
    A.evaluate("wireIn({ i: 'ben', n: 'Ben', la: 47.4309, lo: 12.3766, v: 5, t: Date.now(), s: ['<b>', 1, 2, 3] })"); A.wait_for_timeout(1200); check('nonsense in them is ignored', '4.321' in txt(A, '#livePick'), txt(A, '#livePick')); A.click('#livePick [data-close]')
    A.evaluate("wireIn({ i: 'ben', n: 'Ben', la: 47.4309, lo: 12.3766, v: 5, t: Date.now(), m: { la: 47.42684, lo: 12.37279, n: 'Hahnenkammbahn', t: Date.now() } })"); A.wait_for_timeout(1300); check('his meeting point arrives with the position', A.locator('#meetBar').is_visible() and 'Hahnenkammbahn' in txt(A, '#meetBar') and 'Ben schlägt vor' in txt(A, '#msgBanner'), txt(A, '#v-live'))
    A.evaluate("wireIn({ i: 'ben', n: 'Ben', la: 47.4309, lo: 12.3766, v: 5, t: Date.now() + 5, m: { la: 47.1, lo: 12.1, n: 'Alt', t: 5 } })"); check('an older one is ignored', 'Alt' not in txt(A, '#meetBar'))
    A.evaluate("wireIn({ i: 'ben', n: 'Ben', t: 77, rt: { r: 'kitzbuehel', e: 0, s: [[Resorts.get('kitzbuehel').lifts.find(l => l.name === 'Walde').id, 'Walde'], ['l999', 'Steinbergkogel'], ['h1', '<img src=x>']] } })"); A.wait_for_timeout(300); check('a friend sends a route: names only, unknown stops left out', 'Ben schickt eine Route' in txt(A, '#livePick') and 'Walde, Steinbergkogel' in txt(A, '#livePick') and 'img' not in txt(A, '#livePick'), txt(A, '#livePick')); A.click('#livePick [data-x]')
    A.evaluate("wireIn({ i: 'ben', n: 'Ben', q: 'help', mid: 'q1', t: Date.now() })"); check('a call for help takes the whole screen', A.locator('#msgFull').is_visible() and 'Ben' in txt(A, '#mfText') and '140' in txt(A, '#mfActs')); A.click('[data-mf="close"]')
    for i in range(26):
        ca.set_geolocation({'latitude': start[0] - i * .00004, 'longitude': start[1] - i * .00004, 'accuracy': 5}); A.wait_for_timeout(160)
    A.go_back(); A.wait_for_timeout(200); check('the back button asks first', A.locator('#endOverlay').is_visible()); A.click('#endNo'); A.click('#btnStop'); A.click('#endYes'); A.wait_for_timeout(500); check('after the day: home', A.locator('#v-home.active').count() == 1 or A.locator('#sum').is_visible()); ca.close()
    c, pg = phone(); pg.evaluate("(() => { const R = Resorts.get('schladming'), s = Sim.create({ resort: R, meId: 'x', meName: 'x', lead: 0, end: 6000 }), pts = []; while (!s.done) { const m = s.step()[0]; if (s.t % 4 === 0) pts.push(m); } const d = Days.make({ resort: R.key, pts, c: Days.analyse(R, pts), others: [{ name: 'Anna', drop: 900, km: 7 }] }); window.saved = Days.save(d); })()"); pg.reload(); pg.wait_for_timeout(700)
    check('a stored day: home, list, page, delete', 'Letzter Skitag' in txt(pg, '#homeDay')); pg.click('[data-go="days"]'); check('list of days', pg.locator('.dayrow').count() == 1 and 'Höhenmeter bergab' in txt(pg, '#daysSub')); shot(pg, 'days'); pg.click('.dayrow'); pg.wait_for_timeout(500); check('page of the day from storage', 'Schladming' in txt(pg, '.sumwhen') and 'Anna' in txt(pg, '#sumBody')); pg.click('[data-act="del"]'); check('deleted', pg.evaluate("Days.list().length") == 0); c.close()

    print('--- Battery'); c, pg = phone()
    q = pg.evaluate("""() => { const P = Pace.create(), st = { mode: 'run' }, at = (t, x, m, v, acc) => P.feed({ x, y: 0, t: t * 1000, acc: acc || 8, speed: v }, m || st), o = {};
        o.ski = at(0, 0, null, 8).send; o.stop = at(60, 5, null, 0).send; o.rest = at(125, 9, null, 0); o.jitter = at(145, 40, null, 0, 40).mode; o.off = at(165, 90, null, 0); o.lift = at(200, 300, { mode: 'lift', left: 400 }, 4); o.top = at(210, 340, { mode: 'lift', left: 20 }, 4).send; return o; }""")
    check('skiing 5 s, short stop too, resting 60 s with slow GPS, lift 15 s, near its top 5 s', q['ski'] == q['stop'] == q['top'] == 5000 and q['rest']['send'] == 60000 and q['rest']['gps'] == 20000 and q['lift']['send'] == 15000, q)
    check('a jumping position in a hut does not wake it, leaving does and is told at once', q['jitter'] == 'rest' and q['off']['mode'] == 'ski' and q['off']['changed'], q)
    check('a resting friend is not lost after a minute, anybody else is', pg.evaluate("[Pace.lost(60) > 120000, Pace.lost(5), Pace.lost('x'), Pace.lost(1e9)]") == [True, 45000, 45000, 264000])
    q = pg.evaluate("""() => { const R = Resorts.get('kitzbuehel'), l = R.lifts.find(x => x.name === 'Hahnenkammbahn'), a = l.pts[0], b = l.pts[l.pts.length - 1], T = Tracker.create(R), v = R.view, z = R.frame.toXY(v[0], v[1]), e = R.frame.toXY(v[2], v[3]), at = (f, t) => { const x = a.x + f * (b.x - a.x), y = a.y + f * (b.y - a.y), p = { lat: v[0] + (y - z.y) / (e.y - z.y) * (v[2] - v[0]), lon: v[1] + (x - z.x) / (e.x - z.x) * (v[3] - v[1]) }; return T.feed({ lat: p.lat, lon: p.lon, t: t * 1000, speed: null, ele: null }).mode; }; const m = []; for (let i = 0; i < 8; i++) m.push(at(.1 + i * .035, i * 15)); for (let i = 0; i < 4; i++) m.push(at(.4, 1000 + i * 60)); return m; }""")
    check('friends still recognise lift and rest from few reports', q[7] == 'lift' and q[-1] == 'stand', q)
    pg.evaluate("localStorage.setItem('ski:tip3d', '9')"); pg.goto(pg.url.split('?')[0] + '?demo=kitzbuehel'); pg.wait_for_timeout(1500); pg.evaluate("window.n = 0; (f => { CanvasRenderingContext2D.prototype.clearRect = function () { n++; return f.apply(this, arguments); }; })(CanvasRenderingContext2D.prototype.clearRect); (f => { CanvasRenderingContext2D.prototype.fillRect = function () { n++; return f.apply(this, arguments); }; })(CanvasRenderingContext2D.prototype.fillRect)")
    pg.wait_for_timeout(2500); a = pg.evaluate('n'); pg.click('#btnPocket'); pg.wait_for_timeout(400); pg.evaluate('n = 0'); pg.wait_for_timeout(2500); check('in the pocket nothing is drawn', a > 0 and pg.evaluate('n') == 0, [a, pg.evaluate('n')])
    b2 = pg.locator('#pocketOff').bounding_box(); pg.mouse.move(b2['x'] + 20, b2['y'] + 20); pg.mouse.down(); pg.wait_for_timeout(1100); pg.mouse.up(); pg.wait_for_timeout(1500); check('and it goes on afterwards', not pg.locator('#pocket').is_visible() and pg.evaluate('n') > 0); c.close()

    c, pg = phone(geo=(47.4310, 12.3755)); pg.evaluate("""() => { window.sent = []; const f = Crypt.seal; Crypt.seal = (k, m) => { if (typeof m.la === 'number') sent.push(m); return f(k, m); }; }"""); pg.click('[data-res="kitzbuehel"]'); pg.wait_for_timeout(300); pg.click('#btnDay'); pg.wait_for_timeout(1200); pg.click('#btnStart'); pg.wait_for_timeout(1000); pg.evaluate('sent.length = 0'); pg.wait_for_timeout(19000)
    q = pg.evaluate("sent.map(m => [m.w, Date.now() - m.t])"); check('a phone that lies still and gets no new positions still reports', len(q) >= 2 and q[-1][1] < 9000, q)
    pg.evaluate("(() => { const n = Date.now; Date.now = () => n() + 130000; sent.length = 0; })()"); pg.wait_for_timeout(14000); q = pg.evaluate("sent.map(m => m.w)"); check('after two minutes only once a minute, and it says so', len(q) == 1 and q[0] == 60, q); c.close()

    print('--- Sheet, route, guidance'); c, pg = phone(); pg.add_init_script("window.said = []; speechSynthesis.speak = u => said.push(u.text)"); pg.reload(); pg.wait_for_timeout(800)
    def swipe(x, a, b): pg.mouse.move(x, a); pg.mouse.down(); [pg.mouse.move(x, a + (b - a) * i / 8) or pg.wait_for_timeout(16) for i in range(1, 9)]; pg.mouse.up(); pg.wait_for_timeout(500)
    seen = lambda q: pg.evaluate("q => { const r = document.querySelector(q).getBoundingClientRect(); return r.top < innerHeight - 4; }", q)
    pg.click('[data-res="kitzbuehel"]'); pg.wait_for_timeout(600); check('resort: sheet is open', seen('#btnDemo')); swipe(200, 250, 320); check('moving the map slides it away, the start button stays', not seen('#btnDemo') and pg.evaluate(INSIDE, '#btnDay')); y = pg.evaluate("document.querySelector('#resSheet .lip').getBoundingClientRect().top + 12"); swipe(200, y, y - 160); check('a swipe up brings it back', seen('#btnDemo')); swipe(200, pg.evaluate("document.querySelector('#btnDay').getBoundingClientRect().top + 20"), 830); check('a swipe that begins on a button only swipes', pg.locator('#v-resort.active').count() == 1 and not seen('#btnDemo')); pg.click('#resSheet .lip'); pg.wait_for_timeout(400)
    pg.click('#resMore [data-go="route"]'); pg.wait_for_timeout(500); check('an empty route explains itself', 'Tippe auf der Karte' in txt(pg, '#routeSum') and not pg.locator('#routeGo').is_visible()); shot(pg, 'route-empty'); pg.click('#routeSheet .lip'); pg.wait_for_timeout(400)
    for q in ('Steinbergkogel', '37', 'Walde', 'Ochsalm'): pg.fill('#routeFind', q); pg.wait_for_timeout(80); pg.click('#routeHits [data-add]')
    check('four stops with time, distance, lifts', pg.locator('.rstop').count() == 4 and all(x in txt(pg, '#routeSum') for x in ('Min', 'km', 'bergab', 'Lifte')) and 'Walde' in txt(pg, '#routeStops'), txt(pg, '#routeSum') + txt(pg, '#routeStops')); shot(pg, 'route'); pg.click('#routeEasy'); pg.wait_for_timeout(300)
    check('without black slopes on the way', pg.evaluate("(() => { const R = Resorts.get('kitzbuehel'), s = JSON.parse(localStorage.getItem('ski:route:kitzbuehel')).ids.map(i => Route.stop(R, i)); return Route.compute(R, null, s, true).edges.filter(e => e.by && e.by.d === 's').length < Route.compute(R, null, s, false).edges.filter(e => e.by && e.by.d === 's').length; })()"))
    pg.click('[data-up="3"]'); check('order can be changed', 'Ochsalm' in pg.locator('.rstop').nth(2).inner_text()); pg.click('[data-off="3"]'); check('a stop can be removed', pg.locator('.rstop').count() == 3); pg.click('#routeClose'); pg.wait_for_timeout(300); check('the resort remembers the route', '3 Stopps' in txt(pg, '#routeN'))
    pg.click('#btnDemo'); pg.wait_for_timeout(1000); pg.click('.livenav [data-go="route"]'); pg.wait_for_timeout(400); pg.click('#routeGo'); pg.wait_for_timeout(2500); check('guidance: where, onto what, which stop', '1 von 3' in txt(pg, '#meetBar') and pg.locator('#meetBar .turn').is_visible() and pg.locator('#meetBar .badge').count() == 1 and not pg.evaluate(OVER), txt(pg, '#meetBar')); check('the voice speaks', pg.evaluate("said.length") > 0); shot(pg, 'guide')
    check('stop after stop, a meeting point goes first', until(pg, "document.querySelector('#meetBar').innerText.includes('2 von 3')", 90), txt(pg, '#meetBar')); shot(pg, 'guide-2'); check('until the route is done', until(pg, "document.querySelector('#meetBar').hidden", 120), txt(pg, '#meetBar'))
    swipe(200, 420, 500); check('live: the band slides away with the map', not seen('#btnMeet')); shot(pg, 'live-full'); pg.click('#liveSheet .lip'); pg.wait_for_timeout(400); check('and comes back', seen('#btnMeet')); c.close()

    print('--- 3D view')
    GRAB = "Object.defineProperty(window,'SkiMap',{configurable:true,set(v){let m=v.mount;v.mount=(e,o)=>{let r=m(e,o);(window.maps=window.maps||{})[e.id]=r;return r};this._s=v},get(){return this._s}})"
    def view(pg, i='resortMap'): return pg.evaluate("i => maps[i].view()", i)
    def two(pg, cd, a0, b0, a1, b1, n=14):
        T = lambda t, q: cd.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(q)]}); T('touchStart', [a0, b0])
        for i in range(1, n + 1): T('touchMove', [tuple(u + (v - u) * i / n for u, v in zip(p, q)) for p, q in ((a0, a1), (b0, b1))]); pg.wait_for_timeout(16)
        T('touchEnd', []); pg.wait_for_timeout(500)
    c, pg = phone(); pg.add_init_script(GRAB); pg.reload(); pg.wait_for_timeout(700); cd = c.new_cdp_session(pg)
    pg.click('[data-res="kitzbuehel"]'); pg.wait_for_timeout(500); pg.click('#resSheet .lip'); pg.wait_for_timeout(700); v0 = view(pg); check('starts flat, 3D not even loaded', v0['pitch'] == 0 and not v0['gl'])
    q = pg.evaluate("() => { const R = Resorts.get('kitzbuehel'), v = maps.resortMap.view(), m = Terrain.camera(R, { ...v, pitch: 0, bearing: 0, h0: 0 }); return Math.max(...R.lifts.map(l => { const p = l.pts[0], a = m.to(p.x, p.y, p.h); return Math.hypot(a.x - (v.W / 2 + (p.x - v.cx) * v.k), a.y - (v.H / 2 - (p.y - v.cy) * v.k)); })); }"); check('flat and 3D agree at no tilt (px)', q < .5, q)
    two(pg, cd, (130, 450), (260, 450), (130, 330), (260, 330)); v = view(pg); check('two fingers up tilt, without zooming', .5 < v['pitch'] < 1 and abs(v['k'] / v0['k'] - 1) < .01 and v['bearing'] == 0, v)
    two(pg, cd, (130, 330), (260, 330), (130, 520), (260, 520)); check('two fingers down: flat again', view(pg)['pitch'] == 0 and pg.locator('#resortMap .map3d').inner_text() == '3D')
    two(pg, cd, (150, 400), (240, 400), (100, 400), (290, 400)); v = view(pg); check('spreading still only zooms', v['pitch'] == 0 and v['k'] > v0['k'] * 1.4, v); pg.click('[data-ar=""]'); pg.wait_for_timeout(300)
    for r in ('kitzbuehel', 'schladming'):
        if r == 'schladming': pg.click('#resortMap .map3d'); pg.wait_for_timeout(2500); check('button back to flat, north up', view(pg)['pitch'] == 0 and view(pg)['bearing'] == 0); pg.click('#v-resort .x.round'); pg.click('[data-res="schladming"]'); pg.wait_for_timeout(700)
        pg.click('#resortMap .map3d'); pg.wait_for_timeout(3500); q = pg.evaluate("r => { const R = Resorts.get(r), m = maps.resortMap, foot = document.querySelector('#resSheet').getBoundingClientRect().top; return R.lifts.filter(l => { const p = m.at(l.pts[0], l.pts[0].h); return p.x < 0 || p.x > innerWidth || p.y < 90 || p.y > foot; }).length; }", r)
        check(r + ': 3D shows the whole resort', view(pg)['pitch'] > .9 and q == 0, q); shot(pg, '3d-' + r)
    q = pg.evaluate("() => { const R = Resorts.get('schladming'), l = R.lifts.filter(l => l.kind !== 'carpet').sort((a, b) => b.len - a.len)[0]; maps.resortMap.show(l.pts, [160, 60, 330]); return l.name; }"); pg.wait_for_timeout(600)
    n = pg.evaluate("q => { const R = Resorts.get('schladming'), l = R.lifts.find(l => l.name === q), p = l.pts[0], a = maps.resortMap.at(p), w = maps.resortMap.what(a.x, a.y); return w && w.lift ? w.lift.name : JSON.stringify(Object.keys(w || {})); }", q); check('a tap in 3D finds the lift', n == q, [n, q])
    b0 = view(pg)['bearing']; two(pg, cd, (130, 350), (260, 350), (195, 285), (195, 415)); check('twisting turns the map', abs(view(pg)['bearing'] - b0) > .9); c.close()
    c, pg = phone(); pg.add_init_script("HTMLCanvasElement.prototype.getContext = (f => function (t, o) { return t === 'webgl2' ? null : f.call(this, t, o); })(HTMLCanvasElement.prototype.getContext)"); pg.reload(); pg.wait_for_timeout(600); pg.click('[data-res="kitzbuehel"]'); pg.wait_for_timeout(500); pg.click('#resortMap .map3d'); pg.wait_for_timeout(500); check('phone without WebGL: button goes, says why, flat map stays', '3D geht' in txt(pg, '#resortMap') and not pg.locator('#resortMap .map3d').is_visible()); shot(pg, 'no-webgl'); c.close()

    print('--- Small phone (360 x 640), dark'); c, pg = phone(360, 640, True); shot(pg, 'small-home'); check('home fits', pg.evaluate(INSIDE, '#v-home [data-go="days"]')); pg.click('[data-res="kitzbuehel"]'); pg.wait_for_timeout(400); check('resort fits', pg.evaluate(INSIDE, '#btnDay')); shot(pg, 'small-resort'); pg.click('#btnDemo'); pg.wait_for_timeout(1300); until(pg, "!document.querySelector('#meetBar').hidden", 30, 5)
    check('live: buttons inside, nothing sideways', all(pg.evaluate(INSIDE, s) for s in ('#btnMeet', '#btnMsg', '#btnStop')) and pg.evaluate("document.documentElement.scrollWidth <= innerWidth") and not pg.evaluate(OVER)); shot(pg, 'small-live'); c.close()

    print('--- English'); c, pg = phone(lang='en'); st = pg.evaluate("I18n.staticKeys().filter(k => !I18n.has(k))"); check('every static text has an English entry', not st, st)
    code = set()
    for f in (ROOT / 'js').glob('*.js'):
        if not f.name.startswith('i18n'): code |= {re.sub(r"\\(.)", r"\1", m) for m in re.findall(r"(?<![\w.$])T\(\s*'((?:[^'\\\n]|\\.)*)'", f.read_text())}
    miss = [k for k in code if not pg.evaluate("k => I18n.has(k)", k)]; check('every text of the code has an English entry', not miss, miss)
    GER = re.compile(r'\b(und|nicht|kein|der|die|das|ein|eine|für|mit|noch|Piste|Pisten|Lifte|Treffpunkt|Berg|Karte|Beenden|bis|Hütte|Höhenmeter|Abfahrten|Heute|Skitag)\b')
    def scan(w): t = re.sub(r'(Verbindung|Panoramabahn|Skimovie).*', '', txt(pg, 'body')); g = set(GER.findall(t)); check('no German on screen: ' + w, not g, g)
    scan('home'); pg.click('[data-res="kitzbuehel"]'); scan('resort'); pg.click('#btnDemo'); pg.wait_for_timeout(1200); until(pg, "!document.querySelector('#meetBar').hidden", 30, 5); scan('live'); shot(pg, 'en-live'); pg.click('#btnMeet'); scan('meeting point'); pg.click('#meetClose'); pg.click('#btnMsg'); scan('messages'); pg.click('#msgClose'); pg.click('#btnStop'); pg.wait_for_timeout(500); scan('day'); pg.click('#sumClose'); pg.click('#v-resort .x.round'); pg.click('#btnMe'); pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)"); scan('profile'); check('nothing asked for without a translation', not pg.evaluate("I18n.missing()"), pg.evaluate("I18n.missing()")); c.close()
    check('no JavaScript errors', not errs, errs[:4]); b.close()
print('\n%d of %d checks passed' % (sum(ok), len(ok))); sys.exit(0 if all(ok) else 1)
