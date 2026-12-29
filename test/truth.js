/* Two people ski the same way: what does each phone count? With GPS errors, dead spots and a clock that is off (test/check.py) */
(o) => {
 let seed = o.seed; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
 const gauss = s => s * Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) * Math.cos(6.283 * Math.random());
 const R = Resorts.get(o.res), S = Sim.create({ resort: R, meId: 'x', meName: 'x', lead: 0, end: o.secs }), truth = [];
 while (!S.done) { S.step(); const p = S.crew[0]; truth.push({ x: p.x, y: p.y, v: p.v, t: S.t0 + S.t * 1000, lift: p.edge && p.edge.by && p.edge.by.lift && !(p.wait > 0) }); }
 let km = 0; for (let i = 1; i < truth.length; i++) if (!truth[i].lift) km += Math.hypot(truth[i].x - truth[i-1].x, truth[i].y - truth[i-1].y);
 // a phone: slow drift of the GPS error (some metres for a minute) + small jitter, a clock that is off, a seat behind or beside
 const phone = (sd, clock, lagS) => { let ex = gauss(sd), ey = gauss(sd); const a = Math.exp(-1 / 40), b = sd * Math.sqrt(1 - a * a); return truth.map((q, i) => { ex = ex * a + gauss(b); ey = ey * a + gauss(b); const z = truth[Math.max(0, i - lagS)], l = R.frame.toLatLon(z.x + ex + gauss(1), z.y + ey + gauss(1)); return { lat: l.lat, lon: l.lon, t: q.t + clock, speed: Math.max(0, z.v + gauss(.4)), ele: null, i }; }); };
 // what arrives at a friend's phone: every 5 s, in a lift every 15 s, dead spots
 const air = (pts, holes) => { let last = -1e9, st = 0, hole = 0; return pts.filter((p, i) => { if (hole > 0) hole--; else if (Math.random() < holes / 600) hole = Math.round(60 + Math.random() * 240); const w = truth[i].lift ? 15 : 5; if (p.i - last < w) return false; last = p.i; return !hole; }); };
 const n = c => [+(c.dist / 1000).toFixed(1), Math.round(c.drop), c.count(), c.lifts.length], cnt = l => Days.analyse(R, l);
 const me = cnt(phone(o.sd, 0, 0)), raw = phone(o.sd, o.clock, 0), own = cnt(raw), out = { km: +(km / 1000).toFixed(1), me: n(me), hisOwn: n(own), at5: n(cnt(air(raw, 0))), holes: n(cnt(air(raw, o.holes))) };
 const share = c => { const r = Crew.lifts([{ name: '', me: true, c: me }, { name: 'A', c }]); return (r.pairs[0] ? r.pairs[0].n : 0) + '/' + r.all; };
 const next = cnt(phone(o.sd, o.clock, o.behind)); out.lift = { own: share(own), at15: share(cnt(air(raw, 0))), holes: share(cnt(air(raw, o.holes))), nextChair: share(next) };
 return out; }
