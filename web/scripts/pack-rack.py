# Trims each 3D rack render (scripts/rack-render.py) to the product and its shadow and saves a small WebP for the site:
# web/src/assets/rack/<kind>.webp, at most 128 px a side (the shelf shows them at up to 44 px, so this is sharp on a
# phone's screen). Run: python3 pack-rack.py RENDERDIR
import sys, glob, os
from PIL import Image
src, out = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'rack')
os.makedirs(out, exist_ok=True)
for f in sorted(glob.glob(os.path.join(src, '*.png'))):
    im = Image.open(f).convert('RGBA')
    # trim to the product itself (the floor's shadow is fainter than the product), keeping a sliver of shadow under it
    al = im.getchannel('A'); box = None
    for th in (235, 180, 120, 40):   # glass is see-through, so a jar may need a lower bar
        box = al.point(lambda v, th=th: 255 if v > th else 0).getbbox()
        if box: break
    x0, y0, x1, y1 = box
    pad = max(2, (y1 - y0) // 14)
    im = im.crop((max(0, x0 - pad), max(0, y0 - 1), min(im.width, x1 + pad), min(im.height, y1 + pad)))
    im.thumbnail((128, 128), Image.LANCZOS)
    dst = os.path.join(out, os.path.basename(f)[:-4] + '.webp')
    im.save(dst, 'WEBP', quality=82, method=6)
    print(os.path.basename(dst), im.size, os.path.getsize(dst))
