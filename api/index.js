/* index.js -- the server part (Cloudflare Worker): the line between the phones of a group (live.js),
 * weather (now.js) and the optional account (routes.js)
 *
 * Only /api/* ends up here, everything else is a static file. As long as /api/health does not say "ready",
 * the app does not even mention an account.
 *
 * All account data lives in one Durable Object with its own SQLite database, stored in the EU. It is created
 * together with the worker, there is no database to set up.
 *
 * Secrets (dashboard: Workers > slopeday > Settings > Variables and Secrets):
 *   RESEND_API_KEY   sends the sign-in codes (resend.com)
 *   ADMIN_EMAIL      the account with this address sees the user list
 */
import { DurableObject } from 'cloudflare:workers';
import { handle, prepare } from './routes.js';
import { now } from './now.js';
import { live } from './live.js';
import { HttpError, json } from './util.js';

const APPS = ['https://localhost', 'capacitor://localhost'];              // origin inside the Android and the iPhone app
function cors(request, res) {
    const o = request.headers.get('origin'); if (!APPS.includes(o)) return res;
    const r = new Response(res.body, res); r.headers.set('access-control-allow-origin', o); r.headers.set('vary', 'origin');
    r.headers.set('access-control-allow-headers', 'content-type, x-key, x-ts, x-sig'); r.headers.set('access-control-allow-methods', 'GET, POST, PUT, DELETE'); r.headers.set('access-control-max-age', '86400');
    return r;
}

export { Live } from './live.js';
export class Accounts extends DurableObject {
    constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; prepare(this.sql); }
    async fetch(request) {
        try { const r = await handle(request, this.env, this.sql); return r instanceof Response ? r : json(r); }
        catch (e) {
            if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
            console.error('api:', e && e.stack || e); return json({ error: 'Interner Fehler.' }, 500);
        }
    }
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
        if (url.pathname === '/api/live') return live(request, env, APPS);
        if (request.method === 'OPTIONS') return cors(request, new Response(null, { status: 204 }));
        if (url.pathname === '/api/health') return cors(request, json({ ok: true, ready: !!env.ACCOUNTS && (env.DEV_MAIL === '1' || !!(env.RESEND_API_KEY && env.MAIL_FROM)), admin: !!env.ADMIN_EMAIL }));
        if (url.pathname === '/api/now' && request.method === 'GET') { try { return cors(request, await now(request, env, ctx)); } catch (e) { return cors(request, json({ error: e.message }, e.status || 500)); } }
        if (!env.ACCOUNTS) return cors(request, json({ error: 'Konto nicht eingerichtet.' }, 503));
        const ns = env.LOCAL === '1' ? env.ACCOUNTS : env.ACCOUNTS.jurisdiction('eu');
        return cors(request, await ns.get(ns.idFromName('all')).fetch(request));
    }
};
