#!/usr/bin/env python3
"""Rasterises the logo (src/assets/brownstone-kitchen-logo.svg, -mark.svg from scripts/logo.py) into the site's icons
with headless Chrome, using the bundled Fraunces so the lettering matches the page. Icons are the first frame: lit
windows, glowing sign, door shut.

Writes public/favicon.ico (16, 32, 48) and favicon-32.png from the loaf (src/assets/brownstone-kitchen-favicon.svg; Logan
2026-12-18 picked a scored boule over the bakery for the tab, where it reads clearly at 16 px), apple-touch-icon.png,
icon-192.png, icon-512.png, icon-maskable-512.png from the full logo, and scripts/brownstone-kitchen-logo.png (1024 px,
the plaque on the door in street-render.py). Needs google-chrome (or $CHROME) and Pillow. Run from web/:
python3 scripts/logo-icons.py
"""
import os, subprocess, tempfile
from pathlib import Path
from PIL import Image

WEB = Path(__file__).resolve().parent.parent
FONT = WEB / 'node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2'
CHROME = os.environ.get('CHROME', 'google-chrome')

def shot(svg_file, px, tmp):
    svg = (WEB / 'src/assets' / svg_file).read_text().replace('<style>', '<style>*{animation:none!important}', 1)
    svg = svg if '<style>' in svg else svg.replace('>', '><style>*{animation:none}</style>', 1)
    page = Path(tmp) / 'p.html'
    page.write_text(f'<html><head><style>@font-face{{font-family:Fraunces;src:url({FONT.as_uri()})}}'
                    f'html,body{{margin:0;background:transparent}}svg{{display:block;width:{px}px;height:{px}px}}</style></head>'
                    f'<body>{svg}</body></html>')
    out = Path(tmp) / f'{svg_file}-{px}.png'
    subprocess.run([CHROME, '--headless=new', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files',
                    '--default-background-color=00000000', '--virtual-time-budget=1500', f'--window-size={px},{px}',
                    f'--screenshot={out}', page.as_uri()], check=True, capture_output=True)
    return Image.open(out).convert('RGBA')

def on_green(im, size, pad=0):
    bg = Image.new('RGBA', (size, size), (35, 64, 47, 255))
    inner = size - 2 * pad
    bg.alpha_composite(im.resize((inner, inner), Image.LANCZOS), (pad, pad))
    return bg.convert('RGB')

with tempfile.TemporaryDirectory() as tmp:
    full, loaf = shot('brownstone-kitchen-logo.svg', 1024, tmp), shot('brownstone-kitchen-favicon.svg', 512, tmp)
    pub = WEB / 'public'
    full.save(WEB / 'scripts/brownstone-kitchen-logo.png')
    for n in (192, 512):
        full.resize((n, n), Image.LANCZOS).save(pub / f'icon-{n}.png')
    on_green(full, 180).save(pub / 'apple-touch-icon.png')
    on_green(full, 512, pad=52).save(pub / 'icon-maskable-512.png')
    loaf.resize((32, 32), Image.LANCZOS).save(pub / 'favicon-32.png')
    loaf.resize((48, 48), Image.LANCZOS).save(pub / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
print('icons written')
