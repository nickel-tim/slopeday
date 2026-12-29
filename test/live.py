#!/usr/bin/env python3
"""The group's line against the real worker on this computer (wrangler dev): the relay, then two real app pages.
    npm i -g wrangler; python3 test/live.py      WRANGLER=path/to/wrangler
    python3 test/live.py --live                  the published app, one phone per address (.github/workflows/live.yml)"""
import os, pathlib, shutil, signal, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent; LIVE = '--live' in sys.argv; URL = 'https://slopeday.de/' if LIVE else 'http://127.0.0.1:8791/'; ok = []
def check(n, c, info=''): ok.append(bool(c)); print('OK   ' if c else 'FAIL ', n, '' if c else info)
shutil.rmtree('/tmp/slopeday-live', ignore_errors=True)
def serve():
    if LIVE: return None
    s = subprocess.Popen([os.environ.get('WRANGLER', 'wrangler'), 'dev', '-c', str(ROOT / 'test/wrangler.dev.jsonc'), '--port', '8791', '--ip', '127.0.0.1', '--persist-to', '/tmp/slopeday-live'], stdout=open('/tmp/slopeday-live.log', 'w'), stderr=subprocess.STDOUT, start_new_session=True)
    for _ in range(90):
        try: urllib.request.build_opener(urllib.request.ProxyHandler({})).open(URL + 'api/health', timeout=2).read(); return s
        except Exception: time.sleep(1)
    raise SystemExit('wrangler does not start, see /tmp/slopeday-live.log')
def halt(s):
    if s: os.killpg(s.pid, signal.SIGTERM); s.wait(20)
srv = serve()
try:
    print('--- The relay'); ok.append(subprocess.run(['node', str(ROOT / 'test/live.mjs'), *(['wss://slopeday.de', 'wss://slopeday.nickeltim.de'] if LIVE else ['ws://127.0.0.1:8791'])]).returncode == 0)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--proxy-bypass-list=127.0.0.1']); errs = []; at = (47.44319, 12.38934)
        def phone(url, dy=0):
            c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, locale='de-DE', geolocation={'latitude': at[0] + dy, 'longitude': at[1], 'accuracy': 5}, permissions=['geolocation']); pg = c.new_page(); pg.set_default_timeout(8000)
            pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.goto(url); pg.wait_for_timeout(900); return c, pg
        def move(c, dy): c.set_geolocation({'latitude': at[0] + dy, 'longitude': at[1], 'accuracy': 5})
        def until(pg, js, s=20):
            t = time.time()
            while time.time() - t < s:
                if pg.evaluate(js): return round(time.time() - t, 1) or .1
                pg.wait_for_timeout(200)
            return False
        print('--- Two phones'); ca, A = phone(URL); A.evaluate("localStorage.setItem('rname', 'Tim')"); A.reload(); A.wait_for_timeout(900); A.click('[data-res="kitzbuehel"]'); A.click('#btnDay'); A.wait_for_timeout(900)
        A.evaluate("Object.defineProperty(navigator, 'share', { value: d => { window.shared = d.url; return Promise.resolve(); }, configurable: true })"); A.click('#btnShare'); link = A.evaluate('shared')
        cb, B = phone(link.replace('https://slopeday.de/', 'https://slopeday.nickeltim.de/'), .002); B.fill('#joinName', 'Ben'); B.click('#btnJoin'); check('both see each other in the lobby', until(A, "document.querySelector('#lobbyList').innerText.includes('Ben')") and until(B, "document.querySelector('#lobbyList').innerText.includes('Tim')"))
        A.click('#btnStart'); B.click('#btnStart'); t = until(A, "document.querySelector('#who').innerText.includes('Ben')"); check('after the start as well', t and until(B, "document.querySelector('#who').innerText.includes('Tim')"), t)
        for i in range(8): move(cb, .002 + i * .00004); move(ca, i * .00004); A.wait_for_timeout(700)
        print('--- A dead spot in the middle of the day is filled in afterwards'); [q.evaluate("Days._slot(10000)") for q in (A, B)]; D = {'n': 0}
        def go(sec):
            t = time.time()
            while time.time() - t < sec: D['n'] += 1; move(ca, D['n'] * .00008); move(cb, .002 + D['n'] * .00008); A.wait_for_timeout(900)
        go(14); B.evaluate("window.keep = Net.publish; Net.publish = () => {}"); go(26); B.evaluate("Net.publish = keep"); go(62)
        check('nobody is told that there is no net', not A.locator('#net').is_visible() and not B.locator('#net').is_visible(), A.inner_text('#net'))
        if not LIVE:
            print('--- The server goes away and comes back'); halt(srv); check('the phones notice', until(A, "!Net.online()", 60) and until(B, "!Net.online()", 60)); move(ca, .001); A.wait_for_timeout(1500); check('and say so', A.locator('#net').is_visible())
            srv = serve(); t = until(A, "Net.online()", 30); check('both come back by themselves', t and until(B, "Net.online()", 30), t); move(ca, .0011); A.wait_for_timeout(1500); move(ca, .0012); check('and the notice is gone', until(A, "document.querySelector('#net').hidden"))
        print('--- The end')
        A.click('#btnStop'); A.click('#endYes'); A.wait_for_timeout(700); check('after the day the line is closed', not A.evaluate("Net.online()")); q = A.evaluate("(() => { const t = Days.tracks(Days.list()[0].id)[0]; return t ? [t.name, t.pts.length, Math.max(...t.pts.slice(1).map((p, i) => p.t - t.pts[i].t)) / 1000] : null; })()"); check('Ben was silent for 26 s, his way is complete', q and q[0] == 'Ben' and q[2] < 21, q); d = A.evaluate("(() => { const d = Days.get(Days.list()[0].id); return [d.km, d.others[0].km]; })()"); check('same way, same kilometres', d[0] > .5 and abs(d[0] - d[1]) < .15 * d[0] + .1, d); check('no JavaScript errors', not errs, errs[:3]); b.close()
finally: halt(srv)
print('\n%d of %d checks passed' % (sum(ok), len(ok))); sys.exit(0 if all(ok) else 1)
