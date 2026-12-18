from PIL import Image, ImageDraw, ImageFont, ImageFilter
F = '/tmp/fonts/'; W, H = 1280, 720
OAT, INK, INK2, CRUST, DILL, PAPER = (230, 220, 203), (51, 34, 28), (110, 95, 85), (138, 79, 39), (64, 97, 58), (249, 245, 237)
f = lambda n, s: ImageFont.truetype(F + n + '.ttf', s)
def card(path, kicker, title, sub):
    im = Image.new('RGB', (W, H), OAT); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 10), fill=DILL)
    d.text((W / 2, 250), kicker, font=f('archivo-600', 22), fill=CRUST, anchor='mm')
    d.text((W / 2, 340), title, font=f('fraunces-600', 92), fill=INK, anchor='mm')
    d.text((W / 2, 440), sub, font=f('fraunces-400', 30), fill=INK2, anchor='mm')
    d.text((W / 2, 640), 'Brownstone Kitchen', font=f('fraunces-600', 26), fill=DILL, anchor='mm')
    im.save(path)
card('/tmp/film/title.png', "BAKER’S EDUCATION  ·  MAKING A STARTER  ·  LESSON 3", 'The first grow', 'Day by day, from flour and water to a lively starter')
card('/tmp/film/end.png', "BAKER’S EDUCATION", 'Your starter is ready', 'Next: transfer, measuring and discard')
def chip(path, text):
    ft = f('archivo-600', 30); w = int(ft.getlength(text)) + 48
    im = Image.new('RGBA', (w + 20, 80), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((10, 14, w + 10, 70), 28, fill=(0, 0, 0, 70)); sh = sh.filter(ImageFilter.GaussianBlur(6))
    im.alpha_composite(sh); d = ImageDraw.Draw(im)
    d.rounded_rectangle((10, 10, w + 10, 66), 28, fill=(*PAPER, 235)); d.text((10 + w / 2, 38), text, font=ft, fill=INK, anchor='mm')
    im.save(path)
for k, t in [('d1', 'Day 1'), ('d2', 'Day 2'), ('d3', 'Day 3'), ('d45', 'Days 4 and 5'), ('d6', 'Days 6 to 14')]: chip(f'/tmp/film/chip-{k}.png', t)
