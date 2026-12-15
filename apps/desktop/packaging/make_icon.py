"""Draws the app icon (a brownstone stoop in cream on brownstone) into icon.ico (16 to 256 px) and icon.png (512 px).
Pillow only:  python packaging/make_icon.py   (from apps/desktop)"""
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
STONE, CREAM = (91, 58, 46, 255), (241, 230, 218, 255)


def draw(px: int) -> Image.Image:
    s = 4 * px                                   # draw large, then shrink, for clean edges
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 0.16, fill=STONE)
    w = max(2, round(s * 0.06))
    u = s / 40
    d.line([(8 * u, 34 * u), (8 * u, 15 * u), (20 * u, 7 * u), (32 * u, 15 * u), (32 * u, 34 * u)], fill=CREAM, width=w, joint="curve")
    d.line([(15 * u, 34 * u), (15 * u, 24 * u), (25 * u, 24 * u), (25 * u, 34 * u)], fill=CREAM, width=w, joint="curve")
    d.line([(6 * u, 34 * u), (34 * u, 34 * u)], fill=CREAM, width=w)
    return im.resize((px, px), Image.LANCZOS)


if __name__ == "__main__":
    big = draw(512)
    big.save(HERE / "icon.png")
    big.save(HERE / "icon.ico", sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
    print("icon.png and icon.ico written")
