#!/usr/bin/env node
/* bundle.mjs -- the web app as the installed apps carry it
 *
 *   node app/bundle.mjs           -> app/www, built into both apps (before npx cap sync)
 *   node app/bundle.mjs --site    -> update/app.zip and update/app.json, fetched by installed apps to update
 *                                    themselves. Cloudflare runs this with every deploy (wrangler.jsonc: build).
 * Both have the same content and the same version, which is a fingerprint of that content.
 * Needs nothing but Node. For the tests in app/check: --check, --check-video, --mark <text>, --broken, --from <address>.
 */
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const app = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(app), arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1] || ''; }, flag = n => process.argv.includes(n);
const sha = b => createHash('sha256').update(b).digest('hex'), files = new Map();

const pkg = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')), native = pkg.version.split('.').slice(0, 2).join('.');
/* The native version goes up when an update needs new native code: package.json, build.gradle and the Xcode project say the same */
for (const [f, t] of [['android/app/build.gradle', `versionName "${native}"`], ['ios/App/App.xcodeproj/project.pbxproj', `MARKETING_VERSION = ${native};`]]) if (!fs.readFileSync(path.join(app, f), 'utf8').includes(t)) throw new Error(f + ' does not say ' + t);
for (const [f, m] of [['capacitor.js', '@capacitor/core/dist/capacitor.js']]) { const n = path.join(app, 'node_modules', m); if (fs.existsSync(n) && sha(fs.readFileSync(n)) !== sha(fs.readFileSync(path.join(app, 'vendor', f)))) throw new Error('app/vendor/' + f + ' is not the installed version, copy it from ' + n); files.set('js/' + f, fs.readFileSync(path.join(app, 'vendor', f))); }

for (const d of ['css', 'fonts', 'js', 'maps']) (function walk(p) { for (const e of fs.readdirSync(path.join(root, p), { withFileTypes: true })) { if (e.name.startsWith('.')) continue; const q = p + '/' + e.name; e.isDirectory() ? walk(q) : files.set(q, fs.readFileSync(path.join(root, q))); } })(d);
files.set('icon.png', fs.readFileSync(path.join(root, 'icon.png')));
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); const first = '<script src="js/native.js"></script>'; if (html.split(first).length !== 2) throw new Error('index.html: native.js not found');
let before = '<script src="js/capacitor.js"></script>\n';
if (flag('--check')) { files.set('js/drive.js', Buffer.from(fs.readFileSync(path.join(app, 'check/drive.js'), 'utf8').replace('SLOPEDAY-CHECK-SECRET', process.env.CHECK_SECRET))); before = '<script src="js/drive.js"></script>\n' + before; }
if (flag('--check-video')) { files.set('js/drive.js', fs.readFileSync(path.join(app, 'check/drive-video.js'))); before = '<script src="js/drive.js"></script>\n' + before; }
if (arg('--from')) { const s = files.get('js/native.js').toString(), a = "HOME + 'update/'"; if (s.split(a).length !== 2) throw new Error('native.js: update address not found'); files.set('js/native.js', Buffer.from(s.replace(a, JSON.stringify(arg('--from'))))); }
if (arg('--mark')) before += '<!-- ' + arg('--mark') + ' -->\n';
if (flag('--broken')) files.set('js/app.js', Buffer.from('this is not JavaScript('));
html = html.replace(first, before + first); files.set('index.html', Buffer.from(html));

const names = [...files.keys()].sort(), version = arg('--mark') || sha(names.map(n => n + ' ' + sha(files.get(n))).join('\n')).slice(0, 10);
files.set('index.html', Buffer.from(html.replace('<script src="js/capacitor.js">', '<script>window.APP_BUILD = "' + version + '";</script>\n<script src="js/capacitor.js">')));

if (flag('--site')) {
    const out = arg('--out') || path.join(root, 'update'), z = zip(names.map(n => [n, files.get(n)])); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'app.zip'), z);
    fs.writeFileSync(path.join(out, 'app.json'), JSON.stringify({ version, native, sha256: sha(z), size: z.length })); console.log('update', version, 'for native', native + ',', Math.round(z.length / 1024), 'KB');
} else {
    const out = path.join(app, 'www'); fs.rmSync(out, { recursive: true, force: true }); for (const n of names) { fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true }); fs.writeFileSync(path.join(out, n), files.get(n)); } console.log('app/www', version);
}

/* A plain zip file */
function zip(list) {
    const parts = [], dir = []; let at = 0;
    for (const [name, data] of list) {
        const n = Buffer.from(name), d = zlib.deflateRawSync(data, { level: 9 }), crc = zlib.crc32(data), h = Buffer.alloc(30), c = Buffer.alloc(46);
        h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x5a21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
        c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt16LE(0x5a21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
        parts.push(h, n, d); dir.push(c, n); at += 30 + n.length + d.length;
    }
    const e = Buffer.alloc(22), dl = dir.reduce((a, b) => a + b.length, 0); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(list.length, 8); e.writeUInt16LE(list.length, 10); e.writeUInt32LE(dl, 12); e.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, ...dir, e]);
}
