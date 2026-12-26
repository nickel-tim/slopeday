/* mail.js -- the sign-in code by e-mail (resend.com)
 * DEV_MAIL=1 is only for tests on this computer: the code is in the answer. Never set it on the server.
 */
import { HttpError } from './util.js';

export const site = env => env.SITE || 'https://slopeday.nickeltim.de';
const TEXTS = {
    de: { s: c => c + ' ist dein Code für Slopeday', t: c => 'Dein Code: ' + c + '\n\nGib ihn in Slopeday ein. Er gilt 10 Minuten.\nDu hast keinen Code angefordert? Dann ignorier diese E-Mail.\n' },
    en: { s: c => c + ' is your Slopeday code', t: c => 'Your code: ' + c + '\n\nEnter it in Slopeday. It works for 10 minutes.\nDidn\'t ask for a code? Then ignore this email.\n' }
};
export async function sendCode(env, email, code, lang) {
    if (env.DEV_MAIL === '1') return { dev: true };
    if (!env.RESEND_API_KEY || !env.MAIL_FROM) throw new HttpError(503, 'Der E-Mail-Versand ist nicht eingerichtet.');
    const t = TEXTS[lang] || TEXTS.de, r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ from: env.MAIL_FROM, to: [email], subject: t.s(code), text: t.t(code) }) });
    if (!r.ok) { console.error('resend', r.status, (await r.text()).slice(0, 300)); throw new HttpError(502, 'Die E-Mail konnte nicht gesendet werden.'); }
    return { dev: false };
}
