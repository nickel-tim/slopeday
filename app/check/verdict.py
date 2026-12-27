import json, re, sys, pathlib
o = pathlib.Path(sys.argv[1]); log = (o / 'log.txt').read_text(errors='replace').splitlines(); peer = (o / 'peer.txt').read_text().splitlines(); bad = []
def check(n, c, i=''): print('OK   ' if c else 'FAIL ', n, i); bad.append(n) if not c else None
env = next((json.loads(l.split(' env ', 1)[1]) for l in log if ' env ' in l), {}); print(env)
check('starts as an app, not as a web page', env.get('native')); check('encryption works', env.get('secure') and env.get('subtle')); check('3D graphics', env.get('webgl2'))
a = next((i for i, l in enumerate(peer) if l.startswith('--- locked')), None); b = next((i for i, l in enumerate(peer) if l.startswith('--- unlocked')), None)
sec = lambda p: [int(l.split()[0]) for l in p if ' POS ' in l]
if a is None or b is None: check('test ran to the end', False)
else:
    t = sec(peer[a:b]); g = max((y - x for x, y in zip(t, t[1:])), default=999); before = sec(peer[:a])
    d = [y - x for x, y in zip(t, t[1:])]; check('it reports rarely while resting', any(50 < x < 80 for x in d), d); k = max((i for i, x in enumerate(d) if 50 < x < 80), default=len(d)); after = d[k + 1:]; check('and often again once it moves', len(after) > 3 and sorted(after)[len(after) // 2] < 13, after)
    check('others see the phone while it is in use', len(before) > 3, len(before))
    check('others see it while it is locked, over six minutes', t and t[-1] - t[0] > 340 and g < 80, 'positions %d, span %s s, longest gap %s s' % (len(t), t and t[-1] - t[0], g))
n = o / 'notifications.txt'
if n.exists(): check('a call for help shows on the locked phone', 'Hilfe' in n.read_text(errors='replace'))
err = sorted({l for l in log if ' ERROR ' in l}); check('no errors in the app', not err, err[:4]); sys.exit(1 if bad else 0)
