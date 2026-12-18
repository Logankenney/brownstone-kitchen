#!/usr/bin/env python3
"""Writes public/share.jpg, the 1200 x 630 picture shown when a link to the site is shared (iMessage, WhatsApp,
Facebook, X, LinkedIn, Slack, Google). It is the home page's street render (src/assets/street.webp) with the bakery's
name and a short line in the bundled Fraunces and Archivo, so the card reads even when the platform shows no text.
Needs Pillow. Run from web/: python3 scripts/share-image.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

WEB = Path(__file__).resolve().parent.parent
W, H = 1200, 630

src = Image.open(WEB / 'src/assets/street.webp').convert('RGB')
sw, sh = src.size                     # 2560 x 1440
ch = round(sw * H / W)                # full width, crop height to 1.905:1
top = round((sh - ch) * .35)          # keep the awning and the shop window, trim mostly sky
img = src.crop((0, top, sw, top + ch)).resize((W, H), Image.LANCZOS)

# a soft dark wash on the left and the bottom so the lettering sits on the quiet, empty street
shade = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(shade)
for x in range(W):
    a = max(0, 1 - x / (W * .66)) ** 1.1 * 225
    d.line([(x, 0), (x, H)], fill=int(a))
shade = shade.filter(ImageFilter.GaussianBlur(8))
img = Image.composite(Image.new('RGB', (W, H), (20, 14, 10)), img, shade)

draw = ImageDraw.Draw(img)
fonts = WEB / 'scripts/fonts'
name = ImageFont.truetype(str(fonts / 'fraunces-600.ttf'), 58)
line = ImageFont.truetype(str(fonts / 'archivo-400.ttf'), 25)
small = ImageFont.truetype(str(fonts / 'archivo-600.ttf'), 20)
flour, brass = (243, 234, 218), (214, 160, 92)

x = 64
draw.text((x, 392), 'Brownstone Kitchen', font=name, fill=flour)
draw.text((x, 470), 'Small-batch sourdough, bread and crackers', font=line, fill=flour)
draw.text((x, 504), 'from a Harlem kitchen, in weekly releases', font=line, fill=flour)
draw.text((x, 556), 'BROWNSTONEKITCHEN.COM', font=small, fill=brass)

out = WEB / 'public/share.jpg'
img.save(out, quality=86, progressive=True)
print(out, img.size, out.stat().st_size // 1024, 'KB')
