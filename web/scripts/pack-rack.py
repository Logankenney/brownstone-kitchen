# Trims each 3D rack render (scripts/rack-render.py) to the product and its shadow and saves a small WebP for the site:
# web/src/assets/rack/<kind>.webp, at most 128 px a side (the shelf shows them at up to 44 px, so this is sharp on a
# phone's screen). Run: python3 pack-rack.py RENDERDIR [--rustic]
# --rustic (Logan 2026-12-18, "a combination of the rustic animation mixed with this"): the shading is softened into a few
# painted tones, colours warmed a little, so the renders sit with the site's drawings.
import sys, glob, os
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance


def rustic(im):
    """The render, kept, but warmed and softened like a painted illustration, with a brown ink line round it."""
    A = im.getchannel('A'); a = np.asarray(A).astype(np.float32) / 255
    rgb = im.convert('RGB').filter(ImageFilter.ModeFilter(3)).filter(ImageFilter.GaussianBlur(.7))   # soften the photo-real texture
    rgb = ImageEnhance.Contrast(rgb).enhance(.86); rgb = ImageEnhance.Color(rgb).enhance(1.12)
    c = np.asarray(rgb).astype(np.float32) / 255
    form = np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(6))).astype(np.float32) / 255
    step = 1 / (1 + np.exp(-(form - .42) * 14))                     # a gentle two-step light: lit side lifts, shade settles
    c = c * (.82 + .3 * step[..., None])
    c[..., 0] = c[..., 0] * 1.03 + .02; c[..., 2] *= .93            # warm, like the drawings
    solid = Image.fromarray(((a > .8) * 255).astype(np.uint8))
    solid = solid.filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.MinFilter(11))   # close the gaps in a pasta nest: one outline round it
    outer = (np.asarray(solid.filter(ImageFilter.MaxFilter(7))).astype(np.int16) - np.asarray(solid.filter(ImageFilter.MinFilter(3)))) / 255
    ink = np.clip(outer, 0, 1) * .92
    c = c * (1 - ink[..., None]) + np.array([.26, .13, .05]) * ink[..., None]
    a2 = np.maximum(a, ink)                                          # the line may sit just outside the product
    out = Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)); out.putalpha(Image.fromarray((a2 * 255).astype(np.uint8))); return out

src, out = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'rack')
os.makedirs(out, exist_ok=True)
for f in sorted(glob.glob(os.path.join(src, '*.png'))):
    if os.path.basename(f).startswith('_'): continue
    im = Image.open(f).convert('RGBA')
    # trim to the product itself (the floor's shadow is fainter than the product), keeping a sliver of shadow under it
    al = im.getchannel('A'); box = None
    for th in (235, 180, 120, 40):   # glass is see-through, so a jar may need a lower bar
        box = al.point(lambda v, th=th: 255 if v > th else 0).getbbox()
        if box: break
    x0, y0, x1, y1 = box
    pad = max(2, (y1 - y0) // 14)
    im = im.crop((max(0, x0 - pad), max(0, y0 - 1), min(im.width, x1 + pad), min(im.height, y1 + pad)))
    if '--rustic' in sys.argv: im = rustic(im)
    im.thumbnail((128, 128), Image.LANCZOS)
    dst = os.path.join(out, os.path.basename(f)[:-4] + '.webp')
    im.save(dst, 'WEBP', quality=82, method=6)
    print(os.path.basename(dst), im.size, os.path.getsize(dst))
