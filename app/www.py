#!/usr/bin/env python3
"""Puts the web app into app/www, the folder both apps are built from.

    python3 www.py          for people
    python3 www.py --check  with a script that taps through the app by itself (see check/drive.js)
"""
import os, pathlib, shutil, sys

here = pathlib.Path(__file__).resolve().parent; root = here.parent; www = here / 'www'
shutil.rmtree(www, ignore_errors=True); www.mkdir()
for d in ('css', 'fonts', 'js', 'maps'): shutil.copytree(root / d, www / d)
shutil.copy(root / 'icon.png', www)
shutil.copy(here / 'node_modules/@capacitor/core/dist/capacitor.js', www / 'js')
shutil.copy(here / 'node_modules/mqtt/dist/mqtt.min.js', www / 'js')          # part of the app, nothing is loaded from elsewhere

html = (root / 'index.html').read_text(encoding='utf-8')
first = '<script src="js/native.js"></script>'
assert html.count(first) == 1
html = html.replace(first, '<script src="js/capacitor.js"></script>\n<script src="js/mqtt.min.js"></script>\n' + first)
if '--check' in sys.argv:
    (www / 'js/drive.js').write_text((here / 'check/drive.js').read_text(encoding='utf-8').replace('SLOPEDAY-CHECK-SECRET', os.environ['CHECK_SECRET']), encoding='utf-8'); html = html.replace('<script src="js/capacitor.js">', '<script src="js/drive.js"></script>\n<script src="js/capacitor.js">')
(www / 'index.html').write_text(html, encoding='utf-8')
print('app/www:', sum(f.stat().st_size for f in www.rglob('*') if f.is_file()) // 1024, 'KB')
