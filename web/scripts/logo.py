#!/usr/bin/env python3
"""Draws the Brownstone Kitchen logo: the bakery from the top of the home page, front on, in the round green and
brass plaque.

Logan 2026-12-18: "make the logo an animated representation of the brownstone kitchen shown on the top of the page.
remove the holiday effect for the logo". So: brick front with cream cornice, lintels and sills, the green awning
lettered "Brownstone Kitchen" over the parlor floor, the red door with its round plaque and lanterns either side, two
parlor windows of bread under pendant lamps, a head-on stoop between brownstone cheek walls, the basement shop window,
and a lamp post on the sidewalk. No snow, stars, wreaths or Christmas lights.

The animation is CSS inside the SVG, so it plays as an <img> and inline: windows breathe, the sign's glow rises and
falls, the pendants sway, the lanterns flicker, steam leaves the chimney; the door stays shut. Reduced
motion gets the still. Printers and rasterisers see the first frame, which is the finished picture.

Writes src/assets/brownstone-kitchen-logo.svg (the full logo) and src/assets/brownstone-kitchen-mark.svg (the disc only,
for the favicon, where the lettering can't be read). Every id and class starts with "bkl-"; brownstone-kitchen-logo.css holds the animation for the inline copy
(the site's Content-Security-Policy blocks a <style> inside inline SVG).
Run: python3 scripts/logo.py   (then python3 scripts/logo-icons.py for the PNG and ICO icons)
"""
from pathlib import Path

C, R = 256, 174           # the picture's disc
OUT = Path(__file__).resolve().parent.parent / 'src' / 'assets'

BRICK, BRICK_D, BASE = '#8c4a33', '#77392a', '#6b3426'
CREAM, CREAM_D = '#efe5cf', '#cdbf9f'
GREEN, GREEN_D, BRASS = '#2d4a37', '#203629', '#d8b46a'
IRON = '#17130f'

DELAYS = set()

def d(sec):
    """A class for an animation delay, e.g. bkl-d17 = 1.7 s."""
    DELAYS.add(round(sec * 10)); return f'bkl-d{round(sec * 10)}'

def f(n): return f'{n:.1f}'.rstrip('0').rstrip('.')

def window(x, y, w, h, delay, panes=(2, 3)):
    """A tall cream-framed sash window lit from inside, with a lintel above and a sill below."""
    s = [f'<rect x="{f(x-9)}" y="{f(y-15)}" width="{f(w+18)}" height="3" fill="{CREAM}"/>',
         f'<rect x="{f(x-7)}" y="{f(y-12)}" width="{f(w+14)}" height="8" fill="{CREAM}"/>',
         f'<rect x="{f(x-7)}" y="{f(y-5)}" width="{f(w+14)}" height="1.4" fill="{CREAM_D}"/>',
         f'<path d="M{f(x-7)} {f(y-4)}h4v7q-2 2-4 0z M{f(x+w+3)} {f(y-4)}h4v7q-2 2-4 0z" fill="{CREAM}"/>',
         f'<rect x="{f(x-2)}" y="{f(y-1)}" width="{f(w+4)}" height="{f(h+2)}" fill="{CREAM}"/>',
         f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" fill="url(#bkl-room)"/>',
         f'<rect class="bkl-glow {d(delay)}" x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" fill="url(#bkl-lit)"/>']
    cols, rows = panes
    for i in range(1, cols):
        xx = x + w * i / cols; s.append(f'<path d="M{f(xx)} {f(y)}V{f(y+h)}" stroke="{CREAM}" stroke-width="1.6"/>')
    for j in range(1, rows * 2):
        yy = y + h * j / (rows * 2)
        s.append(f'<path d="M{f(x)} {f(yy)}H{f(x+w)}" stroke="{CREAM}" stroke-width="{2.4 if j == rows else 1.1}"/>')
    s.append(f'<rect x="{f(x-4)}" y="{f(y+h+1)}" width="{f(w+8)}" height="4" fill="{CREAM}"/>')
    s.append(f'<rect x="{f(x-4)}" y="{f(y+h+5)}" width="{f(w+8)}" height="1.2" fill="{BRICK_D}"/>')
    return ''.join(s)

def loaf(cx, base, w, h, score=True):
    s = f'<path d="M{f(cx-w/2)} {f(base)}C{f(cx-w/2)} {f(base-h*1.3)} {f(cx+w/2)} {f(base-h*1.3)} {f(cx+w/2)} {f(base)}Z" fill="url(#bkl-crust)"/>'
    if score:
        s += f'<path d="M{f(cx-w*.28)} {f(base-h*.35)}Q{f(cx)} {f(base-h*1.05)} {f(cx+w*.3)} {f(base-h*.6)}" fill="none" stroke="#f3d79e" stroke-width=".9" stroke-linecap="round"/>'
    return s

def parlor(x, y, w, h, delay, sway):
    """A bakery window: old brick inside, two shelves of loaves, a globe pendant that sways."""
    s = [f'<rect x="{f(x-5)}" y="{f(y-8)}" width="{f(w+10)}" height="6" fill="{CREAM}"/>',
         f'<rect x="{f(x-2)}" y="{f(y-1)}" width="{f(w+4)}" height="{f(h+2)}" fill="{CREAM}"/>',
         f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" fill="url(#bkl-shop)"/>',
         f'<rect class="bkl-glow {d(delay)}" x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" fill="url(#bkl-lit)"/>']
    for k, sy in enumerate((y + h * .55, y + h * .86)):
        s.append(f'<rect x="{f(x+2)}" y="{f(sy)}" width="{f(w-4)}" height="2" fill="#5a3320"/>')
        n = 4 if k == 0 else 3
        for i in range(n):
            cx = x + w * (i + .5) / n + (1.5 if k else 0)
            s.append(loaf(cx, sy, 9 if k else 8, 5 if k else 4.2, score=(i + k) % 2 == 0))
    px = x + w / 2
    s.append(f'<g class="bkl-sway {d(sway)}"><path d="M{f(px)} {f(y)}V{f(y+12)}" stroke="#2a1a12" stroke-width=".8"/>'
             f'<circle cx="{f(px)}" cy="{f(y+16)}" r="9" fill="url(#bkl-halo)"/><circle cx="{f(px)}" cy="{f(y+16)}" r="4.2" fill="#fff4d6"/></g>')
    s.append(f'<path d="M{f(x+w/2)} {f(y)}V{f(y+h)}" stroke="{CREAM}" stroke-width="2"/>')
    s.append(f'<path d="M{f(x)} {f(y+h*.22)}H{f(x+w)}" stroke="{CREAM}" stroke-width="1.6"/>')
    # window box of plain greens (no lights)
    s.append(f'<rect x="{f(x-3)}" y="{f(y+h+1)}" width="{f(w+6)}" height="7" fill="#5b3a26"/>')
    for i in range(9):
        bx = x - 1 + (w + 2) * i / 8
        s.append(f'<circle cx="{f(bx)}" cy="{f(y+h+1)}" r="{3.6 if i % 2 else 3}" fill="{"#3e5a3a" if i % 2 else "#4c6c43"}"/>')
    return ''.join(s)

def lantern(x, y, delay):
    return (f'<circle class="bkl-flick {d(delay)}" cx="{f(x)}" cy="{f(y+5)}" r="15" fill="url(#bkl-halo)"/>'
            f'<path d="M{f(x-4)} {f(y)}H{f(x+4)}L{f(x+3.4)} {f(y+11)}H{f(x-3.4)}Z" fill="#ffe2a6" stroke="{IRON}" stroke-width="1.3"/>'
            f'<path d="M{f(x-5)} {f(y)}L{f(x)} {f(y-4)}L{f(x+5)} {f(y)}Z" fill="{IRON}"/><rect x="{f(x-1.5)}" y="{f(y+11)}" width="3" height="2" fill="{IRON}"/>')

def scene(sign=True):
    s = []
    s.append('<rect width="512" height="512" fill="url(#bkl-sky)"/>')
    # neighbours, a shade darker so the bakery stands out
    s.append(f'<rect x="56" y="20" width="96" height="402" fill="#5c3226"/><rect x="52" y="12" width="100" height="9" fill="#cfc3a8" opacity=".75"/>')
    s.append(f'<rect x="360" y="14" width="104" height="408" fill="#653628"/><rect x="360" y="6" width="108" height="9" fill="#cfc3a8" opacity=".75"/>')
    for (x, y, lit) in [(78, 32, 0), (116, 32, 1), (382, 28, 1), (420, 28, 0), (78, 86, 1), (116, 86, 0), (382, 80, 0), (420, 80, 1), (78, 140, 1), (116, 140, 0), (78, 214, 0), (116, 214, 1), (382, 134, 0), (420, 134, 1), (382, 210, 1), (420, 210, 0)]:
        s.append(f'<rect x="{x-2}" y="{y-6}" width="24" height="4" fill="{CREAM_D}" opacity=".8"/>'
                 f'<rect x="{x}" y="{y}" width="20" height="40" fill="{"#d9a560" if lit else "#2b1f1a"}" opacity="{.85 if lit else 1}"/>'
                 f'<path d="M{x+10} {y}V{y+40}M{x} {y+20}H{x+20}" stroke="#8d6a52" stroke-width="1.2"/>')
    # chimney and steam from the ovens
    s.append(f'<rect x="318" y="-28" width="18" height="26" fill="{BRICK_D}"/><rect x="315" y="-31" width="24" height="5" fill="#5e2e21"/>')
    for i in range(3):
        s.append(f'<path class="bkl-steam {d(i*2)}" d="M327 -34c-5-6 5-10 0-16c-5-6 5-10 0-16" fill="none" stroke="#e9e4dc" stroke-width="5" stroke-linecap="round"/>')
    # the bakery's front
    s.append(f'<rect x="150" y="-2" width="212" height="402" fill="url(#bkl-brick)"/>')
    s.append(f'<rect x="150" y="-2" width="212" height="402" fill="url(#bkl-coursing)" opacity=".5"/>')
    s.append(f'<rect x="144" y="-10" width="224" height="12" fill="{CREAM}"/><rect x="144" y="0" width="224" height="3" fill="{CREAM_D}"/>')
    s.append(''.join(f'<rect x="{150+i*9.5:.1f}" y="3" width="4" height="4" fill="{CREAM}"/>' for i in range(23)))
    for bx in (146, 254, 362):
        s.append(f'<path d="M{bx-4} 2h8v12q-4 4-8 0z" fill="{CREAM}"/>')
    for i, x in enumerate((168, 239, 310)):
        # two upper floors (Logan 2026-12-18: "it should be one story taller")
        # with a band of brick between them, like the hero (Logan 2026-12-18: "make brick seperation between the upper floors")
        s.append(window(x, 24, 34, 46, delay=i * 1.3 + .5))
        s.append(window(x, 116, 34, 46, delay=i * 1.7))
    # under the awning: the parlor floor
    s.append(f'<rect x="150" y="222" width="212" height="96" fill="url(#bkl-brick)"/>')
    # door: cream surround, the red door, kept shut (Logan 2026-12-18: "door closed"), a fanlight, the round plaque
    s.append(f'<rect x="160" y="228" width="64" height="6" fill="{CREAM}"/><rect x="162" y="234" width="6" height="82" fill="{CREAM}"/><rect x="216" y="234" width="6" height="82" fill="{CREAM}"/>')
    s.append(f'<rect x="168" y="234" width="48" height="10" fill="url(#bkl-lit2)"/><path d="M192 234V244M180 234V244M204 234V244" stroke="{CREAM}" stroke-width="1.2"/>')
    s.append(f'<rect x="168" y="244" width="48" height="2" fill="{CREAM}"/>')
    s.append(f'<rect x="170" y="246" width="44" height="70" fill="url(#bkl-lit2)"/><rect x="170" y="290" width="44" height="26" fill="#c98c4c" opacity=".5"/>')
    s.append('<g>'
             f'<rect x="170" y="246" width="44" height="70" fill="url(#bkl-door)"/>'
             f'<rect x="175" y="252" width="34" height="26" rx="1.5" fill="none" stroke="#c4403a" stroke-width="1.2"/>'
             f'<rect x="175" y="284" width="15" height="27" rx="1.5" fill="none" stroke="#c4403a" stroke-width="1.2"/><rect x="194" y="284" width="15" height="27" rx="1.5" fill="none" stroke="#c4403a" stroke-width="1.2"/>'
             f'<circle cx="192" cy="265" r="8.5" fill="{GREEN}" stroke="{BRASS}" stroke-width="1.6"/><path d="M187 268C187 261 197 261 197 268Z" fill="url(#bkl-crust)"/>'
             f'<circle cx="208" cy="286" r="1.8" fill="{BRASS}"/></g>')
    s.append(lantern(156, 254, 0) + lantern(228, 254, 1.3))
    s.append(parlor(238, 238, 48, 58, delay=.8, sway=0) + parlor(304, 238, 48, 58, delay=2.4, sway=1.1))
    # the awning, lettered, with its scalloped valance and brass piping
    s.append(f'<path d="M154 184H358L364 214H148Z" fill="url(#bkl-awn)"/><path d="M154 184H358" stroke="{CREAM}" stroke-width="2"/>')
    if sign:
        txt = 'font-family="Fraunces, Georgia, serif" font-weight="600" font-size="19.5" text-anchor="middle" letter-spacing=".2"'
        s.append(f'<text class="bkl-sign" x="256" y="206" {txt} fill="#ffd98f" filter="url(#bkl-blur)">Brownstone Kitchen</text>')
        s.append(f'<text x="256" y="206" {txt} fill="#fbf1da">Brownstone Kitchen</text>')
    s.append(f'<path d="M148 214H364" stroke="{BRASS}" stroke-width="1.4"/>')
    sc = ''.join(f'<path d="M{148+i*12:.0f} 214.6a6 6 0 0 0 12 0z" fill="{GREEN if i % 2 else GREEN_D}"/>' for i in range(18))
    s.append(sc)
    # stoop: brownstone cheek walls either side of the steps, iron railings, the basement shop window
    s.append(f'<rect x="150" y="318" width="212" height="82" fill="{BASE}"/><rect x="150" y="318" width="212" height="3" fill="{CREAM_D}"/>')
    s.append(f'<rect x="246" y="330" width="104" height="58" fill="{CREAM_D}"/><rect x="249" y="333" width="98" height="52" fill="url(#bkl-shop)"/>'
             f'<rect class="bkl-glow {d(3.1)}" x="249" y="333" width="98" height="52" fill="url(#bkl-lit)"/>')
    for k, sy in enumerate((356, 382)):
        s.append(f'<rect x="250" y="{sy}" width="96" height="2" fill="#5a3320"/>')
        for i in range(5 if k == 0 else 4):
            n = 5 if k == 0 else 4
            cx = 250 + 96 * (i + .5) / n
            s.append(loaf(cx, sy, 13 if k else 11, 6.5 if k else 5.5, score=(i + k) % 2 == 0))
    s.append(f'<path d="M298 333V385" stroke="{CREAM_D}" stroke-width="1.6"/>')
    steps = []
    for i in range(8):
        y = 316 + i * 10.5; ins = 10 - i * 1.5
        steps.append(f'<rect x="{f(166+ins-6)}" y="{f(y)}" width="{f(52-2*ins+12)}" height="10.5" fill="{"#9c5a3e" if i % 2 else "#8e4f36"}"/>'
                     f'<rect x="{f(166+ins-6)}" y="{f(y)}" width="{f(52-2*ins+12)}" height="2" fill="#c08a68"/>')
    s.append(''.join(steps))
    for side in (-1, 1):
        x0 = 192 + side * 30
        s.append(f'<path d="M{x0} 316L{x0+side*14} 400H{x0+side*24}L{x0+side*8} 316Z" fill="{BRICK_D}"/>'
                 f'<path d="M{x0} 314L{x0+side*14} 398" stroke="{CREAM_D}" stroke-width="3"/>'
                 f'<path d="M{x0+side*1} 300V314Q{x0+side*4} 360 {x0+side*14} 386" fill="none" stroke="{IRON}" stroke-width="2.4" stroke-linecap="round"/>'
                 f'<circle cx="{x0+side*14}" cy="384" r="3.5" fill="{IRON}"/>')
    # sidewalk and a lamp post
    s.append('<rect x="40" y="398" width="440" height="80" fill="#8d9096"/><path d="M40 399H480" stroke="#b9bcc0" stroke-width="2"/>')
    s.append(''.join(f'<path d="M{x} 400V478" stroke="#7a7d83" stroke-width="1.2"/>' for x in range(70, 480, 40)))
    s.append(f'<circle class="bkl-flick {d(.6)}" cx="392" cy="300" r="40" fill="url(#bkl-halo)"/>'
             f'<rect x="389" y="312" width="6" height="90" fill="{IRON}"/><rect x="386" y="396" width="12" height="6" fill="{IRON}"/>'
             f'<path d="M384 294h16l-3 18h-10z" fill="#ffe2a6" stroke="{IRON}" stroke-width="2.4"/><path d="M381 294l11-9 11 9z" fill="{IRON}"/><circle cx="392" cy="283" r="2" fill="{IRON}"/>')
    return ''.join(s)

DEFS = (
    '<linearGradient id="bkl-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16223b"/><stop offset=".6" stop-color="#34446a"/><stop offset="1" stop-color="#7b6478"/></linearGradient>'
    f'<linearGradient id="bkl-brick" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{BRICK}"/><stop offset="1" stop-color="{BRICK_D}"/></linearGradient>'
    '<pattern id="bkl-coursing" width="12" height="6" patternUnits="userSpaceOnUse"><path d="M0 5.5H12M3 0V3M9 3V6" stroke="#5e2c1f" stroke-width=".5" opacity=".45"/></pattern>'
    '<linearGradient id="bkl-room" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2c37c"/><stop offset="1" stop-color="#c98a4a"/></linearGradient>'
    '<linearGradient id="bkl-shop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3a866"/><stop offset="1" stop-color="#9c5a35"/></linearGradient>'
    '<radialGradient id="bkl-lit" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#fff1c8" stop-opacity=".85"/><stop offset="1" stop-color="#ffd58c" stop-opacity="0"/></radialGradient>'
    '<linearGradient id="bkl-lit2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3a3"/><stop offset="1" stop-color="#e5a35c"/></linearGradient>'
    '<radialGradient id="bkl-halo"><stop offset="0" stop-color="#ffdc94" stop-opacity=".75"/><stop offset="1" stop-color="#ffdc94" stop-opacity="0"/></radialGradient>'
    '<linearGradient id="bkl-door" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8c1f1d"/><stop offset=".5" stop-color="#b02c27"/><stop offset="1" stop-color="#861c1a"/></linearGradient>'
    f'<linearGradient id="bkl-awn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a5c45"/><stop offset="1" stop-color="{GREEN}"/></linearGradient>'
    '<radialGradient id="bkl-crust" cx="44%" cy="30%" r="75%"><stop offset="0" stop-color="#e9b46c"/><stop offset=".55" stop-color="#b86a2c"/><stop offset="1" stop-color="#76391a"/></radialGradient>'
    '<filter id="bkl-blur" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="2.6"/></filter>'
)

CSS = """.bkl-glow{animation:bkl-breathe 6s ease-in-out infinite alternate}
@keyframes bkl-breathe{from{opacity:.9}to{opacity:.35}}
.bkl-sign{animation:bkl-sign 7s ease-in-out infinite alternate}
@keyframes bkl-sign{from{opacity:.95}to{opacity:.3}}
.bkl-sway{transform-box:fill-box;transform-origin:50% 0;animation:bkl-sway 4.5s ease-in-out infinite alternate}
@keyframes bkl-sway{from{transform:rotate(-5deg)}to{transform:rotate(5deg)}}
.bkl-flick{animation:bkl-flick 3.2s steps(1,end) infinite}
@keyframes bkl-flick{0%{opacity:1}23%{opacity:.82}27%{opacity:1}61%{opacity:.9}64%{opacity:.72}68%{opacity:1}}
.bkl-steam{opacity:0;transform-box:fill-box;transform-origin:50% 100%;animation:bkl-steam 6s ease-out infinite}
@keyframes bkl-steam{0%{opacity:0;transform:translateY(6px) scale(.6)}25%{opacity:.5}100%{opacity:0;transform:translateY(-30px) scale(1.4)}}
@media (prefers-reduced-motion:reduce){.bkl-glow,.bkl-sign,.bkl-sway,.bkl-flick,.bkl-steam{animation:none}.bkl-steam{opacity:0}}
"""

def css():
    return CSS + ''.join(f'.bkl-d{n}{{animation-delay:{n / 10:g}s}}' for n in sorted(DELAYS)) + '\n'

def ring():
    return ('<circle cx="256" cy="256" r="252" fill="#b8893f"/><circle cx="256" cy="256" r="242" fill="#23402f"/>'
            '<circle cx="256" cy="256" r="233" fill="none" stroke="#d8b46a" stroke-width="2.5"/>'
            '<g font-family="Fraunces, Georgia, serif" font-weight="580" fill="#f3e6c4" letter-spacing="7" font-size="40">'
            '<text><textPath href="#bkl-top" startOffset="50%" text-anchor="middle">BROWNSTONE</textPath></text>'
            '<text><textPath href="#bkl-bot" startOffset="50%" text-anchor="middle" dominant-baseline="hanging">KITCHEN</textPath></text></g>'
            '<g fill="#d8b46a"><path d="M40 256l7-7 7 7-7 7z"/><path d="M458 256l7-7 7 7-7 7z"/></g>')

def svg(full=True):
    defs = DEFS + (f'<path id="bkl-top" d="M 66 256 A 190 190 0 0 1 446 256"/><path id="bkl-bot" d="M 62 256 A 194 194 0 0 0 450 256"/>' if full else '')
    r = R if full else 250
    defs += f'<clipPath id="bkl-disc"><circle cx="{C}" cy="{C}" r="{r}"/></clipPath>'
    # the mark (favicon) zooms in on the bakery so it reads at 32 px
    # the full logo steps back a little so the roof, the chimney's steam and the water tower show; the mark (favicon)
    # zooms in on the bakery so it reads at 32 px
    zoom = ' transform="translate(71.7 99.2) scale(.72)"' if full else ' transform="translate(256 262) scale(1.42) translate(-256 -262)"'
    body = (ring() if full else '') + f'<g clip-path="url(#bkl-disc)"><g{zoom}>{scene(sign=full)}</g></g>' + \
        f'<circle cx="{C}" cy="{C}" r="{r+1}" fill="none" stroke="#d8b46a" stroke-width="{3 if full else 10}"/>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img"><title>Brownstone Kitchen</title>'
            f'<style>{css()}</style><defs>{defs}</defs>{body}</svg>\n')

if __name__ == '__main__':
    (OUT / 'brownstone-kitchen-logo.svg').write_text(svg(True))
    (OUT / 'brownstone-kitchen-mark.svg').write_text(svg(False))
    # the same rules for the inline copy on the site (views/Logo.tsx strips the SVG's own <style>)
    (OUT / 'brownstone-kitchen-logo.css').write_text('/* made by scripts/logo.py: the logo\'s animation */\n' + css())
    print('wrote', OUT / 'brownstone-kitchen-logo.svg', OUT / 'brownstone-kitchen-mark.svg')
