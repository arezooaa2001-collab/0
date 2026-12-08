#!/usr/bin/env python3
"""Pack the game into one offline HTML file: Three.js, fonts and every script inlined.

Usage: python3 build/bundle.py [out.html]   (run from the maze/ folder or anywhere)
"""
import base64, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / 'dist' / 'dark-maze.html'

html = (ROOT / 'index.html').read_text(encoding='utf-8')

def b64(name):
    return base64.b64encode((ROOT / 'vendor' / 'fonts' / name).read_bytes()).decode()

AR = 'U+0600-06FF, U+0750-077F, U+08A0-08FF, U+200C-200F, U+FB50-FDFF, U+FE70-FEFF'
fonts = f"""<style>
@font-face{{font-family:Vazirmatn;font-style:normal;font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,{b64('Vazirmatn-wght.woff2')}) format('woff2')}}
@font-face{{font-family:Lalezar;font-style:normal;font-weight:400;font-display:swap;unicode-range:{AR};src:url(data:font/woff2;base64,{b64('lalezar-arabic-400-normal.woff2')}) format('woff2')}}
@font-face{{font-family:Lalezar;font-style:normal;font-weight:400;font-display:swap;unicode-range:U+0000-00FF, U+2000-206F;src:url(data:font/woff2;base64,{b64('lalezar-latin-400-normal.woff2')}) format('woff2')}}
</style>"""

# drop the Google Fonts links, put the embedded faces in their place
html, n = re.subn(r'<link rel="preconnect"[^>]*>\s*<link rel="preconnect"[^>]*>\s*<link href="https://fonts\.googleapis\.com[^>]*>', fonts, html)
assert n == 1, 'font links not found'

def inline(src):
    js = (ROOT / src).read_text(encoding='utf-8')
    return '<script>' + js.replace('</script', '<\\/script') + '\n</script>'

# Three.js from the CDN plus its fallback line -> the vendored copy, inline
html, n = re.subn(r'<script src="https://cdn\.jsdelivr\.net/npm/three@[^"]+"></script>\s*<script>window\.THREE[^\n]*</script>',
                  lambda m: inline('vendor/three.min.js'), html)
assert n == 1, 'three.js tag not found'
html, n = re.subn(r'<script src="(js/[a-z]+\.js)"></script>', lambda m: inline(m.group(1)), html)
assert n >= 6, f'expected the game scripts, found {n}'

out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding='utf-8')
print(f'{out}  {out.stat().st_size / 1024:.0f} KB')
