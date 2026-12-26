"""Raw data (fetch.py) -> maps/<resort>.js: slopes, lifts, huts, peaks with heights, contour lines, relief.
   python3 tools/build_map.py          (needs numpy, scipy, Pillow, contourpy)"""
import base64, io, json, math, pathlib, re, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
import contourpy

HERE = pathlib.Path(__file__).resolve().parent; RAW = HERE / 'raw'; OUT = HERE.parent / 'maps'
Z = 12
CFG = {
  'kitzbuehel': {
    'name': 'Kitzbühel', 'sub': 'KitzSki', 'web': 'https://www.kitzski.at', 'view': [47.262, 12.225, 47.503, 12.478],
    'keep': lambda la, lo: 47.275 < la < 47.479 and 12.297 < lo < 12.456 and not (la < 47.302 and lo < 12.375) and not (la < 47.3375 and lo < 12.345) and not (la > 47.455 and lo > 12.448),
    'lift': lambda t, la, lo: re.fullmatch(r'[A-H]\d+', t.get('ref', '')) and 'Harschbichl' not in t.get('name', ''),
    'areas': [['Hahnenkamm', 'A'], ['Ehrenbachhöhe', 'BC'], ['Pengelstein', 'D'], ['Bärenbadkogel', 'F'], ['Resterhöhe', 'G'], ['Kitzbüheler Horn', 'H'], ['Gaisberg', 'E']],
    'area': lambda t, la, lo: t.get('ref', '?')[0] },
  'schladming': {
    'name': 'Schladming', 'sub': '4-Berge-Skischaukel', 'web': 'https://www.planai.at', 'view': [47.305, 13.535, 47.45, 13.84],
    'keep': lambda la, lo: 13.578 < lo < 13.805 and 47.34 < la < 47.4135 and not (la > 47.394 and lo < 13.685) and not (la < 47.366 and lo > 13.79),
    'lift': lambda t, la, lo: True,
    'areas': [['Planai', 'P'], ['Hochwurzen', 'W'], ['Reiteralm', 'R'], ['Hauser Kaibling', 'K']],
    'area': lambda t, la, lo: 'R' if lo < 13.6165 and la < 47.3885 and 'Hochwurzen' not in t.get('name', '') else 'W' if lo < 13.6695 or 'Rohrmoos' in t.get('name', '') or 'Schütter' in t.get('name', '') else 'P' if lo < 13.7475 else 'K' },
}
LIFTS = {'cable_car': 'cable', 'gondola': 'gondola', 'mixed_lift': 'gondola', 'chair_lift': 'chair', 'drag_lift': 'drag', 't-bar': 'drag', 'j-bar': 'drag', 'platter': 'drag', 'rope_tow': 'drag', 'magic_carpet': 'carpet'}
SPEED = {'cable': 8.0, 'gondola': 5.5, 'chair': 4.2, 'drag': 2.8, 'carpet': 0.7}
DIFF = {'novice': 'b', 'easy': 'b', 'intermediate': 'r', 'advanced': 's', 'expert': 's', 'freeride': 'f'}      # as signposted in Austria

def px(la, lo):
    n = 2 ** Z * 256; return (lo + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n
def unpx(x, y):
    n = 2 ** Z * 256; return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n)))), x / n * 360 - 180
class Dem:
    def __init__(s, v):
        (x0, y0), (x1, y1) = px(v[2], v[1]), px(v[0], v[3]); tx, ty = int(x0 // 256), int(y0 // 256); s.x0, s.y0 = tx * 256, ty * 256
        rows = []
        for y in range(ty, int(y1 // 256) + 1):
            rows.append(np.hstack([(lambda a: a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768)(np.asarray(Image.open(RAW / f'h_{Z}_{x}_{y}.png').convert('RGB')).astype(float)) for x in range(tx, int(x1 // 256) + 1)]))
        s.h = gaussian_filter(np.vstack(rows), 0.7)
    def at(s, la, lo):
        x, y = px(la, lo); return float(map_coordinates(s.h, [[y - s.y0 - .5], [x - s.x0 - .5]], order=1, mode='nearest')[0])
def dist(a, b):
    return math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))
def length(p): return sum(dist(p[i], p[i + 1]) for i in range(len(p) - 1))
def simplify(p, tol):
    if len(p) < 3: return p
    a, b = p[0], p[-1]; k = math.cos(math.radians(a[0])); best, bi = 0, 0
    dx, dy = (b[1] - a[1]) * k, b[0] - a[0]; L = math.hypot(dx, dy)
    for i in range(1, len(p) - 1):
        qx, qy = (p[i][1] - a[1]) * k, p[i][0] - a[0]
        d = math.hypot(qx, qy) if L == 0 else abs(qx * dy - qy * dx) / L if 0 <= (qx * dx + qy * dy) / L / L <= 1 else min(math.hypot(qx, qy), math.hypot(qx - dx, qy - dy))
        if d > best: best, bi = d, i
    if best * 111320 <= tol: return [a, b]
    return simplify(p[:bi + 1], tol)[:-1] + simplify(p[bi:], tol)
def simplify_keep(p, tol, shared):
    """like simplify, but points where slopes meet stay: the network hangs on them"""
    out, a = [p[0]], 0
    for i in range(1, len(p)):
        if i == len(p) - 1 or p[i] in shared: out += simplify(p[a:i + 1], tol)[1:]; a = i
    return out
def enc(p, h=None):
    """[lat, lon(, height)] as differences of whole numbers, 1e-5 degrees"""
    out, la, lo, e = [], 0, 0, 0
    for i, q in enumerate(p):
        a, b = round(q[0] * 1e5), round(q[1] * 1e5); out += [a - la, b - lo]; la, lo = a, b
        if h is not None: out.append(round(h[i]) - e); e = round(h[i])
    return out
def geo(e): return [(g['lat'], g['lon']) for g in e.get('geometry', []) if g]
def minutes(t, L, kind):
    s = t.get('aerialway:duration', ''); v = None
    m = re.fullmatch(r'(\d+):(\d+)', s)
    if m: v = int(m[1]) + int(m[2]) / 60
    elif re.fullmatch(r'\d+(\.\d+)?', s): v = float(s)
    if v and not (0.6 if kind == 'carpet' else 1.4) < L / (v * 60) < 9.5: v = None
    if v is None:
        sp = SPEED[kind]
        if kind == 'chair': sp = 2.5 if t.get('aerialway:detachable') == 'no' or t.get('aerialway:occupancy', '4') in ('1', '2', '3') else 4.6
        v = L / sp / 60 + (0.7 if kind in ('gondola', 'cable') else 0)
    return round(v, 1)

def build(key):
    c = CFG[key]; D = json.loads((RAW / f'{key}.json').read_text())['elements']; dem = Dem(c['view']); v = c['view']
    lifts, runs, huts, peaks, places, base = [], [], [], [], [], []
    seen, cnt = set(), {}
    for e in D:
        t = e.get('tags', {})
        if e['type'] == 'way' and re.search('downhill|connection', t.get('piste:type', '')) and t.get('area') != 'yes':
            for q in set(geo(e)): cnt[q] = cnt.get(q, 0) + 1
    shared = {q for q, n in cnt.items() if n > 1}
    for e in D:
        t = e.get('tags', {}); g = geo(e)
        if e['type'] == 'way' and (t.get('aerialway') in LIFTS or t.get('railway') == 'funicular') and len(g) > 1:
            if not c['keep'](*g[0]) or not c['keep'](*g[-1]) or not c['lift'](t, *g[0]) or t.get('access') == 'private' or e['id'] in seen: continue
            seen.add(e['id']); kind = LIFTS.get(t.get('aerialway'), 'gondola')
            g = [g[0], g[-1]] if kind != 'carpet' and max(abs(length([g[0], q, g[-1]]) - dist(g[0], g[-1])) for q in g) < 6 else simplify(g, 3)
            h = [dem.at(*q) for q in g]
            if h[-1] < h[0]: g.reverse(); h.reverse()
            L = length(g); name = re.sub(r'\s*(Förderband.*|/ magic.*)$', '', t.get('name', '')).strip() or {'carpet': 'Förderband', 'drag': 'Schlepplift'}.get(kind, 'Lift')
            if re.fullmatch(r'[A-H]\d+', name): name = 'Förderband'
            lifts.append({'t': kind, 'n': name, 'r': t.get('ref', ''), 'm': minutes(t, L, kind), 'a': c['area'](t, *g[0]), 'both': int(kind in ('cable', 'gondola')), 'g': g, 'h': h, 'L': L})
        elif 'piste:type' in t and e['type'] == 'way' and t.get('area') != 'yes' and len(g) > 1:
            ty = t['piste:type']
            if not re.search('downhill|connection', ty) or e['id'] in seen or not (g[0] != g[-1]): continue
            if sum(c['keep'](*q) for q in g) < len(g) * .6: continue
            if t.get('piste:abandoned') == 'yes' or 'Geschwindigkeitsmess' in t.get('name', ''): continue
            seen.add(e['id']); g = simplify_keep(g, 3.5, shared); h = [dem.at(*q) for q in g]
            conn = 'connection' in ty
            if h[-1] > h[0] + 6 and t.get('oneway') != 'yes': g.reverse(); h.reverse()
            ref = t.get('piste:ref') or t.get('ref') or ''
            nm = t.get('piste:name') or t.get('name') or ''
            m = re.fullmatch(r'(?:Piste|Abfahrt)?\s*(\d+\w?)', nm)
            if m: ref, nm = ref or m[1], ''
            nm = re.sub(r'^' + re.escape(ref) + r'[a-z]?[\s:–-]+', '', nm) if ref else nm
            runs.append({'d': 'c' if conn else DIFF.get(t.get('piste:difficulty'), 'b'), 'n': nm.strip(), 'r': ref.split(';')[0].strip()[:4], 'g': g, 'h': h, 'L': length(g), 'id': e['id']})
    P = np.array([(q[0], q[1]) for l in lifts + runs for q in (l['g'][:1] + l['g'][-1:] if 't' in l else l['g'])]); k = math.cos(math.radians(P[0][0]))
    near = lambda la, lo: float(np.hypot((P[:, 0] - la) * 111320, (P[:, 1] - lo) * 111320 * k).min())
    lt = np.array([l['g'][i] for l in lifts for i in (0, -1)])
    liftd = lambda q: float(np.hypot((lt[:, 0] - q[0]) * 111320, (lt[:, 1] - q[1]) * 111320 * k).min())
    # Slopes that never come near a lift of this resort belong to a neighbour
    def linked(rs):
        ok = [min(liftd(q) for q in (r['g'][0], r['g'][-1])) < 160 for r in rs]
        while True:
            pts = np.array([q for r, o in zip(rs, ok) if o for q in r['g']]); ch = False
            for i, r in enumerate(rs):
                if not ok[i] and any(np.hypot((pts[:, 0] - q[0]) * 111320, (pts[:, 1] - q[1]) * 111320 * k).min() < 45 for q in (r['g'][0], r['g'][-1])): ok[i] = ch = True
            if not ch: return [r for r, o in zip(rs, ok) if o], [r for r, o in zip(rs, ok) if not o]
    runs, lost = linked(runs)
    P = np.array([q for l in lifts for q in (l['g'][0], l['g'][-1])] + [q for r in runs for q in r['g']])
    low = np.percentile([l['h'][0] for l in lifts], 5)
    have = {}
    for e in D:
        t = e.get('tags', {}); la, lo = (e['lat'], e['lon']) if 'lat' in e else (e['center']['lat'], e['center']['lon']) if 'center' in e else (None, None)
        if la is None or 'aerialway' in t or 'piste:type' in t: continue
        inv = v[0] < la < v[2] and v[1] < lo < v[3]
        if (t.get('amenity') or t.get('tourism')) and t.get('name') and inv and t.get('winter') != 'no' and 'summer' not in t.get('opening_hours', ''):
            if t.get('tourism') == 'chalet' and not t.get('amenity'): continue
            d, h = near(la, lo), dem.at(la, lo)
            if d > 110 or (h < low + 90 and d > 60) or t['name'].lower() in have: continue
            have[t['name'].lower()] = 1; huts.append({'n': re.sub(r'\s*(\(.*?\)|/.*)', '', t['name']).strip()[:30], 'p': (la, lo), 'h': h, 'b': int(t.get('amenity') in ('bar', 'pub'))})
        elif t.get('natural') == 'peak' and t.get('name') and inv and near(la, lo) < 1800:
            try: h = float(t.get('ele', '').replace(',', '.'))
            except ValueError: h = dem.at(la, lo)
            peaks.append({'n': t['name'], 'p': (la, lo), 'h': h})
        elif t.get('place') in ('town', 'village') and t.get('name') and inv: places.append({'n': t['name'], 'p': (la, lo), 'b': int(t['place'] == 'town')})
    for e in D:
        t = e.get('tags', {}); g = geo(e)
        kind = 'w' if t.get('waterway') == 'river' else 'x' if t.get('railway') == 'rail' and not t.get('service') else 's' if t.get('highway') in ('trunk', 'primary', 'secondary') else None
        if not kind or 'aerialway' in t or not any(v[0] < q[0] < v[2] and v[1] < q[1] < v[3] for q in g): continue
        base.append([kind, simplify(g, 14)])
    # join pieces of roads that continue each other: fewer strokes, smaller file
    J = {}
    for kd, g in base: J.setdefault(kd, []).append(g)
    base = []
    for kd, L in J.items():
        ends = {}; L = [list(g) for g in L]
        done = False
        while not done:
            done = True; ends = {}
            for i, g in enumerate(L):
                if g is None: continue
                for en in (g[0], g[-1]):
                    j = ends.get(en)
                    if j is not None and j != i and L[j] is not None:
                        a, b = L[j], g
                        if a[0] == en: a = a[::-1]
                        if b[-1] == en: b = b[::-1]
                        L[j] = a + b[1:]; L[i] = None; done = False; break
                if not done: break
                for en in (g[0], g[-1]): ends[en] = i
        base += [[kd, simplify(g, 14)] for g in L if g and length(g) > 150]
    # relief and contours of the visible part
    (x0, y0), (x1, y1) = px(v[2], v[1]), px(v[0], v[3]); X0, Y0, X1, Y1 = int(x0 - dem.x0), int(y0 - dem.y0), int(x1 - dem.x0), int(y1 - dem.y0); H = dem.h[Y0:Y1, X0:X1]
    mpp = 40075016 * math.cos(math.radians((v[0] + v[2]) / 2)) / (2 ** Z * 256); gy, gx = np.gradient(gaussian_filter(H, 1.1), mpp)
    sl = np.arctan(1.35 * np.hypot(gx, gy)); az = math.radians(315); asp = np.arctan2(gy, -gx)
    sh = math.sin(math.radians(42)) * np.cos(sl) + math.cos(math.radians(42)) * np.sin(sl) * np.cos(math.pi / 2 - az - asp + math.pi / 2 * 0)
    a = np.clip((0.70 - sh) / 0.95, 0, 1); im = np.zeros(H.shape + (4,), np.uint8); im[..., 3] = (a * 105).astype(np.uint8)
    b = io.BytesIO(); Image.fromarray(im).save(b, 'WEBP', quality=1, alpha_quality=55, method=6); relief = 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()
    cont = []; S = gaussian_filter(H, 1.6); cg = contourpy.contour_generator(z=S)
    for lev in range(600, 2900, 100):
        for ln in cg.lines(lev):
            g = [unpx(q[0] + X0 + dem.x0 + .5, q[1] + Y0 + dem.y0 + .5) for q in ln]
            if length(g) < 900: continue
            cont.append([lev, enc(simplify(g, 13 if lev % 500 else 9))])
    # heights for the 3D view and for places off the slopes: every 3rd pixel (about 80 m), one byte per
    # point: difference to the left neighbour in metres, what does not fit is carried on to the next
    st = 3; G = np.round(gaussian_filter(H, .9)[::st, ::st]).astype(int); B = np.zeros(G.shape, np.uint8); first = []
    for y in range(G.shape[0]):
        cur = int(G[y, 0]); first.append(cur)
        for x in range(1, G.shape[1]): q = max(-128, min(127, int(G[y, x]) - cur)); B[y, x] = q & 255; cur += q
    nw, se = unpx(X0 + dem.x0 + .5, Y0 + dem.y0 + .5), unpx(X0 + dem.x0 + .5 + (G.shape[1] - 1) * st, Y0 + dem.y0 + .5 + (G.shape[0] - 1) * st)
    runs.sort(key=lambda r: -r['h'][0]); lifts.sort(key=lambda l: (c['areas'].index(next(a for a in c['areas'] if l['a'] in a[1])), l['r'] or 'zz', l['n']))
    for r in runs:                                        # which mountain: the one of the nearest lift
        m = r['g'][len(r['g']) // 2]; r['a'] = min(lifts, key=lambda l: min(dist(m, l['g'][0]), dist(m, l['g'][-1]), dist(m, ((l['g'][0][0] + l['g'][-1][0]) / 2, (l['g'][0][1] + l['g'][-1][1]) / 2))))['a']
    out = {'name': c['name'], 'sub': c['sub'], 'web': c['web'], 'view': v, 'areas': c['areas'],
           'lifts': [[l['t'], l['n'], l['r'], l['m'], l['a'], l['both'], enc(l['g'], l['h'])] for l in lifts],
           'runs': [[r['d'], r['n'], r['r'], r['a'], enc(r['g'], r['h'])] for r in runs],
           'huts': [[h['n'], h['b'], enc([h['p']], [h['h']])] for h in sorted(huts, key=lambda h: h['n'])],
           'peaks': [[p['n'], enc([p['p']], [p['h']])] for p in sorted(peaks, key=lambda p: -p['h'])], 'places': [[p['n'], p['b'], enc([p['p']])] for p in places],
           'base': [[kd, enc(g)] for kd, g in base], 'cont': cont, 'relief': [relief, [*unpx(x0, y0), *unpx(x1, y1)]],
           'grid': [G.shape[1], G.shape[0], [round(q, 6) for q in (*nw, *se)], base64.b64encode(B.tobytes()).decode(), first]}
    s = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    OUT.mkdir(exist_ok=True); (OUT / (key + '.js')).write_text('/* %s: map data (c) OpenStreetMap contributors, ODbL. Heights: Mapzen/Tilezen terrain tiles (data.gv.at, SRTM and others). Made by tools/build_map.py. */\nResorts.add(%s,%s);\n' % (c['name'], json.dumps(key), s))
    km = {d: sum(r['L'] for r in runs if r['d'] == d) / 1000 for d in 'brsfc'}
    print(f"{key}: {len(lifts)} Lifte, {len(runs)} Pistenstücke {({k: round(x, 1) for k, x in km.items()})} km, ohne Lift: {len(lost)}, {len(huts)} Hütten, {len(peaks)} Gipfel, {len(places)} Orte, {len(cont)} Höhenlinien, {len(s) // 1024} KB (Relief {len(relief) // 1024}, Linien {len(json.dumps(cont)) // 1024}, Raster {len(out['grid'][3]) // 1024}, Pisten {len(json.dumps(out['runs'])) // 1024}, Straßen {len(json.dumps(out['base'])) // 1024})")
    return out, dem
if __name__ == '__main__':
    for key in CFG: build(key)
