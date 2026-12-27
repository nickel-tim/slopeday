/* now.js -- what it is like up there: weather, snow, avalanche danger per resort
 *
 *   GET /api/now?r=kitzbuehel -> { t, top, hours, now, snow, av }     each part is missing if its source does not answer
 *
 * The app asks here and not the weather services: they do not learn who asks from where, and every answer is kept for
 * ten minutes, so that a hundred phones are one request. The answer depends on the resort only.
 *
 * Sources, all CC BY 4.0 and named in the app (js/weather.js):
 *   GeoSphere Austria          forecast C-LAEF 1 km (nwp-v2-1h-1km), measurements (tawes-v1-10min); 240 requests per hour
 *   Lawinenwarndienst Tirol    avalanche.report, CAAML v6
 *   Lawinenwarndienst Steiermark   the same format from the collection of the European services
 */
import { HttpError, json } from './util.js';

const GS = 'https://dataset.api.hub.geosphere.at/v1/', KEEP = 600;
/* top: where the forecast is for. air: stations for temperature and wind, snow: stations for the snow depth, best first */
const PLACES = {
    kitzbuehel: { top: { name: 'Ehrenbachhöhe', lat: 47.4183, lon: 12.3592, h: 1794 }, air: [[11135, 'Ehrenbachhöhe', 1794]], snow: [[8989044, 'Sonnenrast', 1667], [11135, 'Ehrenbachhöhe', 1794]],
        av: { url: () => 'https://avalanche.report/bulletins/latest/AT-07_de_CAAMLv6.json', regions: ['AT-07-17-02', 'AT-07-18'], who: 'Lawinenwarndienst Tirol', link: 'https://lawinen.report' } },
    schladming: { top: { name: 'Planai', lat: 47.373, lon: 13.7244, h: 1817 }, air: [], snow: [[11351, 'Ramsau am Dachstein', 1207]],
        av: { url: d => 'https://static.avalanche.report/eaws_bulletins/' + d + '/' + d + '-AT-06.json', regions: ['AT-06-04-01'], who: 'Lawinenwarndienst Steiermark', link: 'https://www.lawine-steiermark.at' } }
};
const LEVEL = { low: 1, moderate: 2, considerable: 3, high: 4, very_high: 5 };
const r1 = v => Math.round(v * 10) / 10, num = v => typeof v === 'number' && Number.isFinite(v);
const day = t => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Vienna' }).format(new Date(t));

async function load(env, url) {
    const r = await fetch((env.MOCK || '') + url, { headers: { 'user-agent': 'Slopeday (https://slopeday.nickeltim.de)', accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error(url.split('?')[0] + ' ' + r.status); return r.json();
}

/* -> [{ t, c: temperature, w: wind, g: gusts (km/h), s: snow, r: rain (mm of water), k: clouds in % }], hour by hour */
export function forecast(j, from) {
    const q = j.features[0].properties.parameters, at = (k, i) => q[k] && num(q[k].data[i]) ? q[k].data[i] : null, out = [];
    j.timestamps.forEach((s, i) => {
        const t = Date.parse(s); if (!t || t < from - 3600000) return; const u = at('10u', i), v = at('10v', i), c = at('2t', i), g = at('10fg', i); if (c === null) return;
        out.push({ t, c: r1(c), w: u === null || v === null ? null : Math.round(Math.hypot(u, v) * 3.6), g: g === null ? null : Math.round(g * 3.6), s: r1(at('sf', i) || 0), r: r1(at('rain', i) || 0), k: Math.round(at('tcc', i) || 0) });
    });
    return out;
}
/* Newest value of the first station that has one: { v, at, h, t } */
export function newest(j, list, key) {
    for (const [id, name, h] of list) {
        const f = j.features.find(x => String(x.properties.station) === String(id)), q = f && f.properties.parameters[key]; if (!q) continue;
        for (let i = q.data.length - 1; i >= 0; i--) if (num(q.data[i])) return { v: r1(q.data[i]), at: name, h, t: Date.parse(j.timestamps[i]) };
    }
    return null;
}
/* Highest danger of the regions of a resort, valid now: { high, low, split: metres, until } */
export function danger(j, regions, now) {
    let best = null;
    for (const b of j.bulletins || []) {
        const v = b.validTime || {}; if (!(b.regions || []).some(r => regions.includes(r.regionID)) || !(Date.parse(v.startTime) <= now && now < Date.parse(v.endTime))) continue;
        let high = 0, low = 0, split = null;
        for (const d of b.dangerRatings || []) {
            const l = LEVEL[d.mainValue] || 0, e = d.elevation || {}, up = parseInt(e.lowerBound, 10), dn = parseInt(e.upperBound, 10), tree = e.lowerBound === 'treeline' || e.upperBound === 'treeline';
            if (e.lowerBound !== undefined || e.upperBound === undefined) high = Math.max(high, l); if (e.upperBound !== undefined || e.lowerBound === undefined) low = Math.max(low, l);
            if (tree) split = 'wald'; else if (up || dn) split = up || dn;
        }
        if (high && (!best || Math.max(high, low) > Math.max(best.high, best.low))) best = { high, low: low || high, split: high === low ? null : split, until: Date.parse(v.endTime) };
    }
    return best;
}

async function gather(env, p, now) {
    const at = p.top.lat + ',' + p.top.lon, ids = [...new Set([...p.air, ...p.snow].map(s => s[0]))].join(',');
    const [f, m, a] = await Promise.allSettled([
        load(env, GS + 'timeseries/forecast/nwp-v2-1h-1km?parameters=2t,10u,10v,10fg,sf,rain,tcc&lat_lon=' + at + '&output_format=geojson'),
        load(env, GS + 'station/current/tawes-v1-10min?parameters=TL,FF,FFX,SCHNEE&station_ids=' + ids + '&output_format=geojson'),
        load(env, p.av.url(day(now)))
    ]);
    const out = { t: now, top: { name: p.top.name, h: p.top.h } }, part = (s, fn) => { if (s.status !== 'fulfilled') { console.warn('now:', String(s.reason)); return null; } try { return fn(s.value); } catch (e) { console.warn('now:', String(e)); return null; } };
    const h = part(f, j => forecast(j, now)); if (h && h.length > 3) out.hours = h.slice(0, 54);
    const fresh = (x, max) => x && now - x.t < max * 3600000 ? x : null;
    const c = fresh(part(m, j => newest(j, p.air, 'TL')), 2); if (c) { const w = part(m, j => newest(j, p.air, 'FF')), g = part(m, j => newest(j, p.air, 'FFX')); out.now = { c: c.v, at: c.at, h: c.h, t: c.t, w: w ? Math.round(w.v * 3.6) : null, g: g ? Math.round(g.v * 3.6) : null }; }
    const s = fresh(part(m, j => newest(j, p.snow, 'SCHNEE')), 26); if (s) out.snow = { cm: Math.max(0, Math.round(s.v)), at: s.at, h: s.h, t: s.t };
    const v = part(a, j => danger(j, p.av.regions, now)); if (v) out.av = { ...v, who: p.av.who, link: p.av.link };
    return out;
}

const memo = new Map();
export async function now(request, env, ctx) {
    const r = new URL(request.url).searchParams.get('r') || '', p = Object.prototype.hasOwnProperty.call(PLACES, r) ? PLACES[r] : null; if (!p) throw new HttpError(404, 'Unbekanntes Skigebiet.');
    const t = Date.now(), hit = memo.get(r); if (hit && t - hit.t < KEEP * 1000 && !env.MOCK) return json(hit);
    const key = new Request('https://slopeday.nickeltim.de/api/now?r=' + r), store = typeof caches !== 'undefined' && !env.MOCK ? caches.default : null, old = store && await store.match(key).catch(() => null);
    if (old) { const j = await old.json(); memo.set(r, j); return json(j); }
    const v = await gather(env, p, t), full = v.hours && v.av; if (full) memo.set(r, v);                       // something missing: try again with the next request, but not with every one
    if (store && ctx) ctx.waitUntil(store.put(key, new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=' + (full ? KEEP : 90) } })));
    return json(v);
}
