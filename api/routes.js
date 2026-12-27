/* routes.js -- sign in, ski days, news by e-mail, user list
 *
 * Signing in: a 6-digit code by e-mail. Every request carries a signature of a key that never leaves the
 * phone (ECDSA P-256): X-Key, X-Ts (ms, at most 5 min off), X-Sig over METHOD \n PATH?QUERY \n TS \n SHA256(body).
 * No cookies, no passwords.
 */
import { HttpError, bad, missing, enc, sha256hex, hmacHex, b64uToBytes, randomId, safeEqual, cleanText } from './util.js';
import { sendCode, site } from './mail.js';

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const MAX_BODY = 700 * 1024, MAX_DAYS = 1500, NEWS_TEXT = 1, HEAT_MIN = 5;             // NEWS_TEXT: version of the sentence people agree to (js/account.js)
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export function prepare(sql) {
    sql.exec(`CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL,
            news_at INTEGER, news_text INTEGER, unsub TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'de');
        CREATE TABLE IF NOT EXISTS devices(pubkey TEXT PRIMARY KEY, account TEXT NOT NULL, label TEXT, created INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS devices_account ON devices(account);
        CREATE TABLE IF NOT EXISTS codes(id INTEGER PRIMARY KEY, email TEXT NOT NULL, ip TEXT, pubkey TEXT NOT NULL, hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS days(account TEXT NOT NULL, id TEXT NOT NULL, resort TEXT NOT NULL, start INTEGER NOT NULL, meta TEXT NOT NULL, track TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(account, id));`);
    if (!sql.exec('PRAGMA table_info(accounts)').toArray().some(c => c.name === 'heat_at')) sql.exec('ALTER TABLE accounts ADD COLUMN heat_at INTEGER');       // since 27 Dec 2026
    if (!sql.exec("SELECT 1 FROM meta WHERE k = 'secret'").toArray().length) sql.exec("INSERT INTO meta(k, v) VALUES('secret', ?)", randomId(32));
}

const ROUTES = [
    ['POST', /^\/api\/auth\/start$/, start, 'signed'], ['POST', /^\/api\/auth\/verify$/, verify, 'signed'],
    ['GET', /^\/api\/me$/, me], ['PUT', /^\/api\/me$/, change], ['DELETE', /^\/api\/me$/, erase], ['POST', /^\/api\/logout$/, logout],
    ['GET', /^\/api\/days$/, listDays], ['POST', /^\/api\/days$/, putDay], ['GET', /^\/api\/days\/([\w-]{4,40})$/, getDay], ['DELETE', /^\/api\/days\/([\w-]{4,40})$/, dropDay],
    ['GET', /^\/api\/heat$/, heat, 'open'], ['GET', /^\/api\/users$/, users],
    ['GET', /^\/api\/news\/off$/, offPage, 'open'], ['POST', /^\/api\/news\/off$/, off, 'open']
];

export async function handle(request, env, sql) {
    const url = new URL(request.url), hit = ROUTES.filter(r => r[1].test(url.pathname)), route = hit.find(r => r[0] === request.method);
    if (!route) throw new HttpError(hit.length ? 405 : 404, hit.length ? 'Methode nicht erlaubt.' : 'Unbekannter Aufruf.');
    const bytes = new Uint8Array(await request.arrayBuffer()); if (bytes.length > MAX_BODY) throw new HttpError(413, 'Der Skitag ist zu groß.');
    const c = { env, sql, url, request, now: Date.now(), m: url.pathname.match(route[1]), body: {} };
    c.one = (q, ...a) => sql.exec(q, ...a).toArray()[0] || null; c.all = (q, ...a) => sql.exec(q, ...a).toArray(); c.run = (q, ...a) => { sql.exec(q, ...a); };
    c.run('DELETE FROM codes WHERE created < ?', c.now - DAY);              // what the privacy page promises: gone after a day
    if (route[3] === 'open') return route[2](c);
    c.key = await signed(request, url, bytes);
    if (bytes.length) { try { c.body = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { throw bad('Kein gültiges JSON.'); } if (!c.body || typeof c.body !== 'object' || Array.isArray(c.body)) throw bad('JSON-Objekt erwartet.'); }
    if (route[3] !== 'signed') {
        c.acc = c.one('SELECT a.* FROM devices d JOIN accounts a ON a.id = d.account WHERE d.pubkey = ?', c.key);
        if (!c.acc) throw new HttpError(401, 'Dieses Handy ist nicht angemeldet.', { code: 'unknown_key' });
        if (c.now - c.acc.seen > HOUR) c.run('UPDATE accounts SET seen = ? WHERE id = ?', c.now, c.acc.id);
    }
    return route[2](c);
}

async function signed(request, url, bytes) {
    const key = request.headers.get('x-key'), ts = Number(request.headers.get('x-ts')), sig = request.headers.get('x-sig'), no = () => new HttpError(401, 'Signatur ungültig.', { code: 'bad_sig' });
    if (!key || !sig || !ts) throw no(); if (Math.abs(Date.now() - ts) > 5 * MIN) throw new HttpError(401, 'Die Uhr deines Handys geht falsch.', { code: 'clock' });
    let ok = false;
    try {
        const pub = b64uToBytes(key), s = b64uToBytes(sig); if (pub.length !== 65 || s.length !== 64) throw 0;
        const k = await crypto.subtle.importKey('raw', pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
        ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, s, enc.encode(request.method + '\n' + url.pathname + url.search + '\n' + ts + '\n' + await sha256hex(bytes)));
    } catch (e) { ok = false; }
    if (!ok) throw no(); return key;
}

/* ---- Sign in ---- */
const address = b => { const e = cleanText(b.email, 254).toLowerCase(); if (!EMAIL.test(e)) throw bad('Das sieht nicht nach einer E-Mail-Adresse aus.'); return e; };
const codeHash = (c, email, code) => hmacHex(c.one("SELECT v FROM meta WHERE k = 'secret'").v, email + '|' + c.key + '|' + code);

async function start(c) {
    const email = address(c.body), ip = (await sha256hex((c.request.headers.get('cf-connecting-ip') || '?') + c.one("SELECT v FROM meta WHERE k = 'secret'").v)).slice(0, 16);
    const n = (w, ...a) => c.one('SELECT COUNT(*) n FROM codes WHERE ' + w, ...a).n;
    if (n('email = ? AND created > ?', email, c.now - HOUR) >= 5 || n('ip = ? AND created > ?', ip, c.now - HOUR) >= 15) throw new HttpError(429, 'Zu viele Codes angefordert. Versuch es in einer Stunde noch einmal.');
    if (n('created > ?', c.now - DAY) >= (Number(c.env.MAIL_DAILY_MAX) || 90)) throw new HttpError(429, 'Heute wurden zu viele Codes verschickt. Versuch es morgen noch einmal.');
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0'), hash = await codeHash(c, email, code);
    c.run('INSERT INTO codes(email, ip, pubkey, hash, created) VALUES(?,?,?,?,?)', email, ip, c.key, hash, c.now);
    const s = await sendCode(c.env, email, code, c.body.lang === 'en' ? 'en' : 'de');
    return s.dev ? { ok: true, devCode: code } : { ok: true };            // says nothing about whether the address has an account
}

async function verify(c) {
    const email = address(c.body), code = cleanText(c.body.code, 6); if (!/^\d{6}$/.test(code)) throw bad('Gib den 6-stelligen Code ein.');
    const hash = await codeHash(c, email, code), row = c.one('SELECT * FROM codes WHERE email = ? AND pubkey = ? AND created > ? ORDER BY id DESC LIMIT 1', email, c.key, c.now - 10 * MIN);
    if (!row) throw bad('Der Code ist abgelaufen. Hol dir einen neuen.', { code: 'expired' });
    if (row.tries >= 5) throw new HttpError(429, 'Zu viele Fehlversuche. Hol dir einen neuen Code.', { code: 'expired' });
    if (!safeEqual(row.hash, hash)) { c.run('UPDATE codes SET tries = tries + 1 WHERE id = ?', row.id); throw bad('Der Code stimmt nicht.', { code: 'wrong' }); }
    c.run("UPDATE codes SET hash = '' WHERE email = ?", email);            // used up; the rows stay for the limits above
    let acc = c.one('SELECT * FROM accounts WHERE email = ?', email); const created = !acc;
    if (!acc) c.run('INSERT INTO accounts(id, email, name, created, seen, unsub, lang) VALUES(?,?,?,?,?,?,?)', randomId(12), email, cleanText(c.body.name, 14) || 'Gast', c.now, c.now, randomId(18), c.body.lang === 'en' ? 'en' : 'de');
    if (c.body.news === true) c.run('UPDATE accounts SET news_at = COALESCE(news_at, ?), news_text = ? WHERE email = ?', c.now, NEWS_TEXT, email);
    acc = c.one('SELECT * FROM accounts WHERE email = ?', email);
    c.run('INSERT INTO devices(pubkey, account, label, created) VALUES(?,?,?,?) ON CONFLICT(pubkey) DO UPDATE SET account = excluded.account', c.key, acc.id, cleanText(c.body.label, 20), c.now);
    return { ok: true, created, account: view(c, acc) };
}

const isAdmin = (c, a) => !!c.env.ADMIN_EMAIL && a.email === String(c.env.ADMIN_EMAIL).trim().toLowerCase();
const view = (c, a) => ({ email: a.email, name: a.name, since: a.created, news: !!a.news_at, heat: !!a.heat_at, admin: isAdmin(c, a) || undefined });
function me(c) { return { account: view(c, c.acc) }; }
function change(c) {
    const b = c.body;
    if (b.name !== undefined) c.run('UPDATE accounts SET name = ? WHERE id = ?', cleanText(b.name, 14) || c.acc.name, c.acc.id);
    if (b.lang === 'de' || b.lang === 'en') c.run('UPDATE accounts SET lang = ? WHERE id = ?', b.lang, c.acc.id);
    if (b.news === true && !c.acc.news_at) c.run('UPDATE accounts SET news_at = ?, news_text = ? WHERE id = ?', c.now, NEWS_TEXT, c.acc.id);
    if (b.news === false) c.run('UPDATE accounts SET news_at = NULL, news_text = NULL WHERE id = ?', c.acc.id);
    if (b.heat === true || b.heat === false) { c.run('UPDATE accounts SET heat_at = ? WHERE id = ?', b.heat ? c.acc.heat_at || c.now : null, c.acc.id); memo.clear(); }
    return { account: view(c, c.one('SELECT * FROM accounts WHERE id = ?', c.acc.id)) };
}
function logout(c) { c.run('DELETE FROM devices WHERE pubkey = ?', c.key); return { ok: true }; }
function erase(c) {
    if (c.body.confirm !== true) throw bad('Bestätigung fehlt.');
    c.run('DELETE FROM days WHERE account = ?', c.acc.id); c.run('DELETE FROM devices WHERE account = ?', c.acc.id); c.run('DELETE FROM codes WHERE email = ?', c.acc.email); c.run('DELETE FROM accounts WHERE id = ?', c.acc.id); memo.clear();
    return { ok: true };
}

/* ---- Ski days: the own track and the own numbers, never the others ---- */
const NUM = { dur: 2 * DAY, drop: 60000, km: 600, runs: 300, top: 70, who: 200 };
function listDays(c) { return { days: c.all('SELECT id, resort, start, meta FROM days WHERE account = ? ORDER BY start DESC', c.acc.id).map(d => ({ id: d.id, resort: d.resort, start: d.start, ...JSON.parse(d.meta) })) }; }
function putDay(c) {
    const b = c.body, id = String(b.id || ''), start = Number(b.start), meta = {};
    if (!/^[\w-]{4,40}$/.test(id) || !/^[a-z0-9-]{2,30}$/.test(String(b.resort || ''))) throw bad('Skitag ungültig.');
    if (!(start > Date.UTC(2015, 0, 1)) || start > c.now + HOUR) throw bad('Datum ungültig.');
    if (!Array.isArray(b.p) || b.p.length < 6 || b.p.length % 3 || b.p.length > 200000 || !b.p.every(Number.isSafeInteger)) throw bad('Die Spur ist beschädigt.');
    for (const k in NUM) { const v = Number(b[k]); if (!Number.isFinite(v) || v < 0 || v > NUM[k]) throw bad('Skitag ungültig.'); meta[k] = v; }
    if (b.sl !== undefined) {                                              // { slope: how often }
        const l = b.sl && typeof b.sl === 'object' && !Array.isArray(b.sl) ? Object.entries(b.sl) : null;
        if (!l || l.length > 250 || !l.every(([k, n]) => k.length <= 80 && Number.isSafeInteger(n) && n > 0 && n <= 100)) throw bad('Skitag ungültig.');
        meta.sl = b.sl; meta.best = Math.max(0, Math.min(9000, Math.round(Number(b.best)) || 0));
    }
    const old = c.one('SELECT meta FROM days WHERE account = ? AND id = ?', c.acc.id, id);
    if (old) {                                                             // saved by an older version of the app: only the slopes are new
        const m = JSON.parse(old.meta); if (meta.sl && !m.sl) c.run('UPDATE days SET meta = ? WHERE account = ? AND id = ?', JSON.stringify({ ...m, sl: meta.sl, best: meta.best }), c.acc.id, id);
        return { ok: true, dup: true };
    }
    if (c.one('SELECT COUNT(*) n FROM days WHERE account = ?', c.acc.id).n >= MAX_DAYS) throw new HttpError(429, 'Dein Konto ist voll.');
    c.run('INSERT INTO days(account, id, resort, start, meta, track, created) VALUES(?,?,?,?,?,?,?)', c.acc.id, id, b.resort, start, JSON.stringify(meta), JSON.stringify(b.p), c.now);
    return { ok: true };
}
function getDay(c) { const d = c.one('SELECT track FROM days WHERE account = ? AND id = ?', c.acc.id, c.m[1]); if (!d) throw missing('Skitag nicht gefunden.'); return { p: JSON.parse(d.track) }; }
function dropDay(c) { c.run('DELETE FROM days WHERE account = ? AND id = ?', c.acc.id, c.m[1]); return { ok: true }; }

/* ---- Heatmap of everybody: only accounts that switched it on, only which slopes, and only slopes that at least
   HEAT_MIN different people skied. The answer holds steps from 1 to 10, no counts. ---- */
const memo = new Map();
function heat(c) {
    const r = String(c.url.searchParams.get('r') || ''); if (!/^[a-z0-9-]{2,30}$/.test(r)) throw bad('Unbekanntes Skigebiet.');
    const hit = memo.get(r); if (hit && c.now - hit.t < 10 * MIN && c.env.LOCAL !== '1') return hit.v;
    const who = new Set(), g = new Map();
    for (const d of c.sql.exec('SELECT d.account a, d.meta m FROM days d JOIN accounts x ON x.id = d.account WHERE x.heat_at IS NOT NULL AND d.resort = ?', r)) {
        const sl = JSON.parse(d.m).sl; if (!sl) continue; who.add(d.a);
        for (const k in sl) { const q = g.get(k) || { who: new Set(), n: 0 }; q.who.add(d.a); q.n++; g.set(k, q); }      // one day counts once per slope
    }
    const l = [...g].filter(([, q]) => q.who.size >= HEAT_MIN), max = Math.max(1, ...l.map(([, q]) => q.n));
    const v = { min: HEAT_MIN, people: who.size >= HEAT_MIN ? who.size : 0, g: Object.fromEntries(l.map(([k, q]) => [k, Math.max(1, Math.round(10 * q.n / max))])) };
    if (memo.size > 50) memo.clear(); memo.set(r, { t: c.now, v }); return v;
}

/* ---- For the owner of the app ---- */
function users(c) {
    if (!isAdmin(c, c.acc)) throw new HttpError(403, 'Nicht erlaubt.');
    const l = c.all('SELECT a.email, a.name, a.created, a.seen, a.news_at, a.heat_at, a.lang, a.id, a.unsub, COUNT(d.id) days, MAX(d.start) last FROM accounts a LEFT JOIN days d ON d.account = a.id GROUP BY a.id ORDER BY a.created DESC LIMIT 5000');
    return {
        total: l.length, active: l.filter(a => c.now - a.seen < 30 * DAY).length, week: l.filter(a => c.now - a.created < 7 * DAY).length, days: l.reduce((s, a) => s + a.days, 0), news: l.filter(a => a.news_at).length, heat: l.filter(a => a.heat_at).length,
        users: l.map(a => ({ email: a.email, name: a.name, created: a.created, seen: a.seen, days: a.days, last: a.last, lang: a.lang, news: a.news_at || null, off: a.news_at ? site(c.env) + '/api/news/off?a=' + a.id + '&t=' + a.unsub : null }))
    };
}

/* ---- Unsubscribe: works without signing in. GET only asks, so that mail scanners do not unsubscribe anybody. ---- */
const html = (t, body) => new Response('<!DOCTYPE html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Slopeday</title><style>body{font:18px/1.5 system-ui,sans-serif;margin:0;padding:64px 24px;background:#f1f4f5;color:#0b0d0f}h1{font-size:34px;line-height:1.1;letter-spacing:-.03em}button{font:inherit;font-weight:600;border:0;border-radius:32px;padding:18px 28px;background:#0b0d0f;color:#fff}</style><h1>' + t + '</h1>' + body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
function offPage(c) { return html('Keine E-Mails mehr?', '<p>Du bekommst dann keine Neuigkeiten von Slopeday mehr. Dein Konto und deine Skitage bleiben.<br><small>No more news from Slopeday. Your account and ski days stay.</small></p><form method="post"><button>Abbestellen / Unsubscribe</button></form>'); }
function off(c) {
    const a = c.one('SELECT id, unsub FROM accounts WHERE id = ?', String(c.url.searchParams.get('a') || ''));
    if (!a || !safeEqual(a.unsub, c.url.searchParams.get('t') || '')) return html('Der Link ist ungültig.', '<p>Du kannst die E-Mails auch in der App abbestellen: Profil, dann Konto.</p>');
    c.run('UPDATE accounts SET news_at = NULL, news_text = NULL WHERE id = ?', a.id); return html('Erledigt.', '<p>Du bekommst keine Neuigkeiten mehr.<br><small>Done. You are unsubscribed.</small></p>');
}
