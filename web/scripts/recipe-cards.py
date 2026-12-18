"""Baker's Education recipe cards: one printable PDF per lesson (half-letter, 5.5 x 8.5 in), from the lesson copy.

Logan 2026-12-18: "recipe cards as pdf's" for every lesson. The copy lives in src/content/starter.ts; dump it first:
  node --experimental-strip-types -e "import('./src/content/starter.ts').then(m=>require('fs').writeFileSync('/tmp/courses.json',JSON.stringify(m.courses)))"
  python3 scripts/recipe-cards.py /tmp/courses.json public/cards
Fonts: Fraunces and Archivo (SIL Open Font License) in scripts/fonts. Needs reportlab.
"""
import json, sys, os
from reportlab.lib.pagesizes import inch
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle, KeepTogether

HERE = os.path.dirname(os.path.abspath(__file__))
for n in ('fraunces-400', 'fraunces-600', 'archivo-400', 'archivo-600'):
    pdfmetrics.registerFont(TTFont(n, os.path.join(HERE, 'fonts', n + '.ttf')))
INK, INK2, CRUST, DILL, OAT, PAPER, LINE, LOAF = (HexColor(c) for c in ('#33221c', '#6e5f55', '#8a4f27', '#40613a', '#e6dccb', '#f9f5ed', '#dccfbd', '#c08238'))
W, H = 5.5 * inch, 8.5 * inch
M = 0.42 * inch

S = lambda name, **k: ParagraphStyle(name, **k)
kick = S('k', fontName='archivo-600', fontSize=7.2, leading=9, textColor=CRUST, spaceAfter=3)
title = S('t', fontName='fraunces-600', fontSize=21, leading=23, textColor=INK, spaceAfter=5)
lead = S('l', fontName='fraunces-400', fontSize=10, leading=13.2, textColor=INK2, spaceAfter=8)
h2 = S('h', fontName='fraunces-600', fontSize=11.5, leading=14, textColor=DILL, spaceBefore=6, spaceAfter=4)
body = S('b', fontName='archivo-400', fontSize=8.6, leading=11.6, textColor=INK, spaceAfter=4)
stepk = S('sk', fontName='archivo-600', fontSize=8, leading=11, textColor=CRUST)
tip = S('tp', fontName='archivo-400', fontSize=8, leading=10.8, textColor=INK)

def esc(t): return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

def deco(c, doc):
    c.saveState()
    c.setFillColor(PAPER); c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setFillColor(DILL); c.rect(0, H - 0.3 * inch, W, 0.3 * inch, stroke=0, fill=1)
    c.setFillColor(PAPER); c.setFont('fraunces-600', 9); c.drawString(M, H - 0.2 * inch, 'Brownstone Kitchen')
    c.setFont('archivo-400', 7); c.drawRightString(W - M, H - 0.2 * inch, "Baker’s Education · Recipe card")
    c.setStrokeColor(LINE); c.setLineWidth(.6); c.line(M, 0.45 * inch, W - M, 0.45 * inch)
    c.setFillColor(INK2); c.setFont('archivo-400', 6.8)
    c.drawString(M, 0.3 * inch, f'{doc.course} · lesson {doc.n}')
    c.drawRightString(W - M, 0.3 * inch, f'brownstonekitchen.com/#starter-{doc.lid}  ·  page {doc.page}')
    c.restoreState()

def grid(rows, kw=1.05 * inch, shade=True):
    t = Table([[Paragraph(esc(k), stepk), Paragraph(esc(v), body)] for k, v in rows], colWidths=[kw, W - 2 * M - kw])
    st = [('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 5), ('RIGHTPADDING', (0, 0), (-1, -1), 5),
          ('TOPPADDING', (0, 0), (-1, -1), 4), ('BOTTOMPADDING', (0, 0), (-1, -1), 1), ('LINEBELOW', (0, 0), (-1, -1), .5, LINE)]
    return t if not shade else (t.setStyle(TableStyle(st)) or t)

def card(course, n, lesson, out):
    doc = BaseDocTemplate(out, pagesize=(W, H), leftMargin=M, rightMargin=M, topMargin=0.5 * inch, bottomMargin=0.6 * inch,
                          title=f"{lesson['title']} · Brownstone Kitchen recipe card", author='Brownstone Kitchen', subject=course['title'])
    doc.course, doc.n, doc.lid = course['title'], n, lesson['id']
    doc.addPageTemplates([PageTemplate('p', [Frame(M, 0.6 * inch, W - 2 * M, H - 1.1 * inch, id='f', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)], onPage=deco)])
    f = [Paragraph(esc(f"{course['title'].upper()} · LESSON {n} OF {len(course['lessons'])} · ABOUT {lesson['minutes']} MIN"), kick),
         Paragraph(esc(lesson['title']), title), Paragraph(esc(lesson['lead']), lead)]
    for b in lesson['blocks']:
        part = [Paragraph(esc(b['h']), h2)]
        part += [Paragraph(esc(p), body) for p in b.get('p', [])]
        if b.get('steps'):
            numbered = [(f"{i + 1}. {k}", v) for i, (k, v) in enumerate(b['steps'])]
            part.append(grid(numbered))
        if b.get('table'): part.append(grid(b['table'], kw=1.6 * inch))
        if b.get('list'): part += [Paragraph('<font color="#c08238">●</font>&nbsp;&nbsp;' + esc(x), body) for x in b['list']]
        f.append(KeepTogether(part[:3]) if len(part) > 1 else part[0]); f += part[3:]
    if lesson.get('facts'):
        box = Table([[Paragraph('Worth knowing', S('wk', parent=h2, spaceBefore=0, textColor=CRUST))]] + [[Paragraph('·&nbsp; ' + esc(x), tip)] for x in lesson['facts']],
                    colWidths=[W - 2 * M])
        box.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), OAT), ('LEFTPADDING', (0, 0), (-1, -1), 9), ('RIGHTPADDING', (0, 0), (-1, -1), 9),
                                 ('TOPPADDING', (0, 0), (0, 0), 7), ('BOTTOMPADDING', (0, -1), (-1, -1), 8), ('TOPPADDING', (0, 1), (-1, -1), 1)]))
        f += [Spacer(1, 8), KeepTogether([box])]
    doc.build(f)

if __name__ == '__main__':
    courses, outdir = json.load(open(sys.argv[1], encoding='utf-8')), sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    for c in courses:
        for i, l in enumerate(c['lessons']):
            card(c, i + 1, l, os.path.join(outdir, l['id'] + '.pdf'))
    print('cards:', sum(len(c['lessons']) for c in courses))
