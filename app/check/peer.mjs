/* A second person for the test: listens on the same group with the app's own encryption, sends
   a position, a meeting point and a call for help, and writes down when the phone was heard. */
import fs from 'node:fs'; import vm from 'node:vm'; import { webcrypto } from 'node:crypto';
const root = new URL('../../', import.meta.url), secs = +process.argv[2] || 600, SECRET = process.env.CHECK_SECRET, out = process.argv[3] || 'peer.log';
const ctx = vm.createContext({ crypto: webcrypto, window: { crypto: webcrypto }, self: {}, TextEncoder, TextDecoder, btoa, atob, console, Uint8Array });
vm.runInContext(fs.readFileSync(new URL('js/crypto.js', root), 'utf8'), ctx); const Crypt = vm.runInContext('Crypt', ctx);
const url = (process.env.LIVE || 'wss://slopeday.nickeltim.de') + '/api/live?g=' + await Crypt.roomId(SECRET), key = await Crypt.aesKey(SECRET), t0 = Date.now(), seen = new Set();
const say = (...a) => { const s = Math.round((Date.now() - t0) / 1000) + ' ' + a.join(' '); console.log(s); fs.appendFileSync(out, s + '\n'); };
let ws = null;
(function dial() {
    const c = new WebSocket(url); c.onopen = () => { ws = c; say('online', url.split('?')[0]); }; c.onerror = () => {}; c.onclose = () => { ws = null; setTimeout(dial, 3000); };
    c.onmessage = async ev => { const m = ev.data === 'pong' ? null : await Crypt.open(key, ev.data); if (!m || m.i === 'anna') return; const id = m.i + m.t; if (seen.has(id)) return; seen.add(id); if (typeof m.la === 'number') say('POS', m.n, m.la, m.lo, m.e); else say('MSG', JSON.stringify(m)); };
})();
const send = async m => { const s = await Crypt.seal(key, { i: 'anna', n: 'Anna', ...m }); if (ws && ws.readyState === 1) ws.send(s); };
let meet = null; setInterval(() => send({ la: 47.4311, lo: 12.3757, v: 3, e: 1500, t: Date.now(), ...(meet ? { m: meet } : {}) }), 5000);
const when = f => setInterval(() => { if (fs.existsSync(f)) { const c = fs.readFileSync(f, 'utf8').trim(); fs.unlinkSync(f); if (c === 'meet') meet = { la: 47.42684, lo: 12.37279, n: 'Hahnenkammbahn', t: Date.now() }; if (c === 'end') { say('end'); process.exit(0); } if (c === 'help') send({ q: 'help', mid: 'h' + Date.now(), t: Date.now() }); say('sent', c); } }, 500); when('peer.cmd');
setTimeout(() => { say('end'); process.exit(0); }, secs * 1000);
