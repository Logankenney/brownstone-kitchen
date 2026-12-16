"""Packs the cab cut-outs from `street-render.py ... taxi` into one sheet for the home page.

    python3 scripts/taxi-sheet.py <folder written by taxi mode>

Writes src/assets/taxi.webp and src/content/taxi.json: for each spot along the lane, where the cut-out sits on the
sheet (r), where it sits in the street picture (uv, 0..1 from the top-left), its two headlights (l) and the wet road
just ahead of it (w). Needs Pillow.
"""
import json, os, sys
from PIL import Image

src = sys.argv[1]; here = os.path.dirname(os.path.abspath(__file__)); meta = json.load(open(os.path.join(src, 'frames.json')))
W, H = meta['size']; cuts = []
for i, f in enumerate(meta['frames']):
    im = Image.open(os.path.join(src, '%03d.png' % i)).convert('RGBA'); box = im.getchannel('A').point(lambda a: 255 if a > 6 else 0).getbbox()
    if not box: continue
    x0, y0 = f['px'][0] + box[0], f['px'][1] + box[1]; im = im.crop(box)
    cuts.append((f, im, [round(x0 / W, 5), round(y0 / H, 5), round((x0 + im.width) / W, 5), round((y0 + im.height) / H, 5)]))
# shelves, tallest first, in a sheet no wider than 2048
SW, pad = 2048, 2; x = y = shelf = 0; place = {}
for k in sorted(range(len(cuts)), key=lambda k: -cuts[k][1].height):
    im = cuts[k][1]
    if x + im.width > SW: x = 0; y += shelf + pad; shelf = 0
    place[k] = (x, y); x += im.width + pad; shelf = max(shelf, im.height)
sheet = Image.new('RGBA', (SW, y + shelf), (0, 0, 0, 0)); frames = []
for k, (f, im, uv) in enumerate(cuts):
    sheet.paste(im, place[k]); frames.append({'x': f['x'], 'r': [*place[k], im.width, im.height], 'uv': uv, 'l': f['lamps'], 'w': f['wet']})
sheet.save(os.path.join(here, '..', 'src', 'assets', 'taxi.webp'), quality=84, alpha_quality=92, method=6)
json.dump({'frames': frames}, open(os.path.join(here, '..', 'src', 'content', 'taxi.json'), 'w'), separators=(',', ':'))
print(len(frames), 'frames', sheet.size, os.path.getsize(os.path.join(here, '..', 'src', 'assets', 'taxi.webp')) // 1024, 'KB')
