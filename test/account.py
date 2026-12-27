#!/usr/bin/env python3
"""The optional account against the real worker on this computer (wrangler dev), with two phones.
    npm i -g wrangler playwright-python; python3 test/account.py      WRANGLER=path/to/wrangler"""
import os, pathlib, re, shutil, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent; OUT = ROOT / 'test/debug'; OUT.mkdir(exist_ok=True); URL = 'http://127.0.0.1:8790/'; ok = []
def check(n, c, info=''): ok.append(bool(c)); print('OK   ' if c else 'FAIL ', n, '' if c else info)
shutil.rmtree('/tmp/slopeday-dev', ignore_errors=True)
srv = subprocess.Popen([os.environ.get('WRANGLER', 'wrangler'), 'dev', '-c', str(ROOT / 'test/wrangler.dev.jsonc'), '--port', '8790', '--ip', '127.0.0.1', '--persist-to', '/tmp/slopeday-dev'], stdout=open('/tmp/slopeday-dev.log', 'w'), stderr=subprocess.STDOUT, start_new_session=True)
for _ in range(90):
    try: urllib.request.build_opener(urllib.request.ProxyHandler({})).open(URL + 'api/health', timeout=2).read(); break
    except Exception: time.sleep(1)
DAY = """n => { for (let i = 0; i < n; i++) { const R = Resorts.get(i % 2 ? 'schladming' : 'kitzbuehel'), s = Sim.create({ resort: R, meId: 'x', meName: 'x', lead: 0, end: 2400 }), pts = []; while (!s.done) { const m = s.step()[0]; if (s.t % 4 === 0) pts.push({ lat: m.lat, lon: m.lon, t: m.t - (i + 1) * 864e5 }); } const d = Days.make({ resort: R.key, pts, c: Days.analyse(R, pts), others: [{ name: 'Anna', drop: 900, km: 7 }] }); d.id += i; Days.save(d); } }"""
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--proxy-bypass-list=127.0.0.1']); errs = []; deny = [False]
        def phone(name=None):
            c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, locale='de-DE'); pg = c.new_page(); pg.set_default_timeout(8000); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.dismiss() if deny[0] else d.accept())
            pg.goto(URL); pg.wait_for_timeout(900)
            if name: pg.evaluate("n => localStorage.setItem('rname', n)", name); pg.reload(); pg.wait_for_timeout(900)
            return c, pg
        def shot(pg, n): pg.wait_for_timeout(300); pg.screenshot(path=str(OUT / ('acc-' + n + '.png')))
        def root(pg): return pg.inner_text('#accRoot')
        def signin(pg, mail, news=False):
            pg.click('#btnMe'); pg.click('#accRow'); pg.fill('#accMail', mail)
            if news: pg.click('[data-acc="news"]')
            pg.click('[data-acc="start"]'); pg.wait_for_selector('#accCode'); pg.click('[data-acc="verify"]'); pg.wait_for_selector('[data-acc="logout"]'); pg.wait_for_timeout(1500)
        call = lambda pg, m, u, body=None: pg.evaluate("""async ([m, u, b]) => { const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']); return (await fetch(u, { method: m, body: b })).status; }""", [m, u, body])

        print('--- Without an account'); c1, A = phone('Tim'); A.evaluate(DAY, 3); A.reload(); A.wait_for_timeout(900)
        check('server files are not served', all(call(A, 'GET', u) == 404 for u in ('/api/index.js', '/app/package.json', '/test/account.py', '/wrangler.jsonc')))
        check('home does not push the account', 'Konto' not in A.inner_text('#v-home')); A.click('[data-go="days"]'); check('list of days offers to save them', A.locator('.savehint').is_visible()); shot(A, 'days')
        A.click('.dayrow'); A.wait_for_timeout(400); check('so does the page of a day', A.locator('[data-act="keep"]').is_visible()); A.click('[data-act="keep"]'); A.wait_for_timeout(300); check('it leads to the account', A.locator('#accMail').is_visible())
        check('news are not ticked in advance', A.get_attribute('[data-acc="news"]', 'aria-pressed') == 'false'); shot(A, 'signin')
        A.tap('#accMail'); A.keyboard.type('tim@exa'); A.set_viewport_size({'width': 390, 'height': 480}); A.wait_for_timeout(300); A.keyboard.type('mple.com'); A.set_viewport_size({'width': 390, 'height': 844}); A.wait_for_timeout(300); check('the keyboard opening and closing leaves the address alone', A.input_value('#accMail') == 'tim@example.com' and A.evaluate("document.activeElement.id") == 'accMail', [A.input_value('#accMail'), A.evaluate("document.activeElement.id")])
        A.click('[data-acc="news"]'); check('so does the switch', A.input_value('#accMail') == 'tim@example.com'); A.click('[data-acc="news"]')
        A.fill('#accMail', 'quatsch'); A.click('[data-acc="start"]'); A.wait_for_timeout(500); check('a wrong address is refused in words', 'nicht nach einer E-Mail' in root(A), root(A))
        A.fill('#accMail', 'Anna@Example.com'); A.click('[data-acc="start"]'); A.wait_for_selector('#accCode'); code = A.input_value('#accCode'); A.fill('#accCode', '000000' if code != '000000' else '111111'); A.click('[data-acc="verify"]'); A.wait_for_timeout(500); check('a wrong code is refused', 'stimmt nicht' in root(A), root(A)); shot(A, 'code')
        A.fill('#accCode', code); A.click('[data-acc="verify"]'); A.wait_for_selector('[data-acc="logout"]'); A.wait_for_timeout(2500); check('signed in, three days saved', '3 Skitage' in root(A) and 'anna@example.com' in root(A), root(A)); shot(A, 'account')

        print('--- New phone'); c2, B = phone(); signin(B, 'anna@example.com'); check('name and days come back', B.evaluate("[localStorage.getItem('rname'), Days.list().length]") == ['Tim', 3], B.evaluate("[localStorage.getItem('rname'), Days.list().length]"))
        B.click('#v-account .x'); B.click('#v-more .x'); B.click('[data-go="days"]'); shot(B, 'days-back'); B.click('.dayrow'); B.wait_for_timeout(1500); check('a day opens with its track, without the others', B.locator('#sum').is_visible() and 'Anna' not in B.inner_text('#sumBody'), B.inner_text('#sum')); shot(B, 'day-back')
        same = "Days.list().map(d => [d.id, d.drop, d.km, d.runs]).join()"; check('same numbers on both', A.evaluate(same) == B.evaluate(same))
        B.click('[data-act="del"]'); B.wait_for_timeout(1200); check('deleting deletes in the account', B.evaluate("Days.list().length") == 2); A.reload(); A.wait_for_timeout(2500); check('and on the other phone', A.evaluate("Days.list().length") == 2)
        c2.set_offline(True); B.evaluate("(() => { const id = Days.list()[0].id; Days.remove(id); Account.removed(id); })()"); B.wait_for_timeout(600); c2.set_offline(False); B.wait_for_timeout(2500); A.reload(); A.wait_for_timeout(2500); check('deleting without network is made up for', A.evaluate("Days.list().length") == 1, A.evaluate("Days.list().length"))

        print('--- Others and the owner'); c3, C = phone('Lisa'); signin(C, 'lisa@example.com', True); check('Lisa does not see other days', '0 Skitage' in root(C)); check('her consent is kept', C.get_attribute('[data-acc="news"]', 'aria-pressed') == 'true'); check('no user list for her', C.locator('[data-acc="users"]').count() == 0 and C.evaluate("(async () => { const e = document.createElement('div'); await Account.drawUsers(e); return e.innerText; })()") == 'Nicht erlaubt.')
        c4, T = phone('Chef'); signin(T, 'tim@example.com'); check('the owner has the user list', T.locator('[data-acc="users"]').is_visible()); T.click('[data-acc="users"]'); T.wait_for_timeout(900); u = T.inner_text('#usersRoot'); check('all accounts in it', all(x in u for x in ('anna@example.com', 'lisa@example.com', 'tim@example.com')), u); shot(T, 'users')
        T.evaluate("navigator.clipboard.writeText = s => { window.csv = s; return Promise.resolve(); }"); T.click('#usersCopy'); T.wait_for_timeout(200); csv = T.evaluate('window.csv'); check('the e-mail list holds only those who agreed', 'lisa@example.com' in csv and 'anna@' not in csv and '/api/news/off?a=' in csv, csv)
        off = re.search(r'http://[^"]+/api/news/off[^"]+', csv).group(0); o = c4.new_page(); o.goto(off); C.reload(); C.wait_for_timeout(1500); check('opening the link alone does not unsubscribe', C.evaluate("Account.me().news")); shot(o, 'unsubscribe'); o.click('button'); o.wait_for_timeout(500); C.reload(); C.wait_for_timeout(1500); check('the button does', 'Erledigt' in o.inner_text('body') and not C.evaluate("Account.me().news"))
        o.goto(off.replace('&t=', '&t=x')); o.click('button'); check('a guessed link is refused', 'ungültig' in o.inner_text('body'))
        check('requests without a signature are refused', call(C, 'GET', '/api/days') == 401 and call(C, 'GET', '/api/users') == 401 and call(C, 'DELETE', '/api/me', '{"confirm":true}') == 401)
        req = urllib.request.Request(URL + 'api/days', method='OPTIONS', headers={'Origin': 'https://localhost'}); op = urllib.request.build_opener(urllib.request.ProxyHandler({})); check('the installed app may ask', op.open(req).headers.get('access-control-allow-origin') == 'https://localhost'); req = urllib.request.Request(URL + 'api/health', headers={'Origin': 'https://evil.example'}); check('other websites may not', op.open(req).headers.get('access-control-allow-origin') is None)

        print('--- Heatmap of everybody'); get = lambda pg: pg.evaluate("fetch('/api/heat?r=kitzbuehel').then(r => r.json())")
        F = []
        for i in range(5):
            cx, X = phone('P%d' % i); X.evaluate(DAY, 1); X.reload(); X.wait_for_timeout(700); signin(X, 'p%d@example.com' % i); F.append((cx, X))
        check('nobody is in it without being asked', get(F[0][1]) == {'min': 5, 'people': 0, 'g': {}} and not F[0][1].evaluate("Account.me().heat"), get(F[0][1]))
        for i in range(4): F[i][1].click('[data-acc="heat"]'); F[i][1].wait_for_timeout(500)
        h = get(F[0][1]); check('four are too few: neither slopes nor a number', h['people'] == 0 and h['g'] == {}, h)
        X = F[4][1]; X.click('#v-account .x'); X.click('#v-more .x'); X.click('[data-go="days"]'); X.wait_for_timeout(300); X.click('[data-slopes]'); X.wait_for_timeout(400); X.click('[data-heat="all"]'); X.wait_for_timeout(700); check('the page says how many it takes', 'Ab 5 Leuten' in X.inner_text('#slopeText'), X.inner_text('#slopeText')); shot(X, 'heat-few'); X.click('[data-heatin]'); X.wait_for_timeout(1500)
        h = get(X); check('with five the map appears', h['people'] == 5 and h['g'] and max(h['g'].values()) == 10 and '5 Leuten' in X.inner_text('#slopeText') and X.locator('#slopeList .lrun').count() > 0, [h, X.inner_text('#slopeText')]); shot(X, 'heat-all')
        check('no names, no counts, only steps', all(isinstance(v, int) and 1 <= v <= 10 for v in h['g'].values()) and 'example' not in str(h))
        F[0][1].click('[data-acc="heat"]'); F[0][1].wait_for_timeout(500); check('switching it off takes effect at once', get(X)['people'] == 0)
        [cx.close() for cx, _ in F]

        print('--- Leaving'); A.click('#btnMe'); A.click('#accRow'); A.wait_for_timeout(300); A.click('[data-acc="logout"]'); A.wait_for_selector('#accMail'); check('signed out, the day stays on the phone', A.evaluate("Days.list().length") == 1)
        B.evaluate("document.querySelector('[data-go=\"more\"]').click()"); B.click('#accRow'); B.wait_for_timeout(300); B.click('[data-acc="erase"]'); B.wait_for_selector('#accMail'); T.click('#v-users .x'); T.click('[data-acc="users"]'); T.wait_for_timeout(900); check('deleted account is gone from the list', 'anna@example.com' not in T.inner_text('#usersRoot'))
        c5, D = phone(); D.click('#btnMe'); D.click('#accRow')
        for i in range(6): D.fill('#accMail', 'viel@example.com'); D.click('[data-acc="start"]'); D.wait_for_timeout(350); D.locator('[data-acc="back"]').click() if D.locator('[data-acc="back"]').count() else None
        check('not more than five codes an hour', 'Zu viele Codes' in root(D), root(D))
        check('no JavaScript errors', not errs, errs[:3]); b.close()
finally:
    import signal; os.killpg(srv.pid, signal.SIGTERM)
print('\n%d of %d checks passed' % (sum(ok), len(ok))); sys.exit(0 if ok and all(ok) else 1)
