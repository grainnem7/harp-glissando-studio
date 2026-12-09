"""Build the small font that supplies flat, natural and sharp signs in running text.

The signs in most text fonts (and in music fonts, which are drawn for staves four
times the size) have hairline strokes. At the size of a string label those are
less than half a pixel wide, and the screen renders them as faint, coloured
lines. These are drawn for text: every stroke is at least a full pixel at 13px.

Usage: python makeAccidentals.py <out-dir>      (writes accidentals-400.woff2, accidentals-700.woff2, preview.html)
"""
import sys, os
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UPM = 1000


def poly(pen, points):
    pen.moveTo(points[0])
    for p in points[1:]:
        pen.lineTo(p)
    pen.closePath()


def rect(pen, x0, y0, x1, y1):
    poly(pen, [(x0, y0), (x0, y1), (x1, y1), (x1, y0)])  # clockwise, y upwards


def bar(pen, x0, x1, centre, rise, thick):
    """A slanted bar, rising to the right."""
    poly(pen, [(x0, centre - rise / 2 - thick / 2), (x0, centre - rise / 2 + thick / 2),
               (x1, centre + rise / 2 + thick / 2), (x1, centre + rise / 2 - thick / 2)])


def sharp(thin, thick):
    pen = TTGlyphPen(None)
    left, right = 150, 318
    rect(pen, left, -150, left + thin, 660)
    rect(pen, right, -110, right + thin, 700)
    bar(pen, 55, 325 + thin + 95, 140, 80, thick)
    bar(pen, 55, 325 + thin + 95, 410, 80, thick)
    return pen.glyph(), 520 + thin


def natural(thin, thick):
    pen = TTGlyphPen(None)
    left, right = 80, 300
    rise = 62
    low, high = 135, 405
    rect(pen, left, low - rise / 2 - thick / 2, left + thin, 700)
    rect(pen, right, -150, right + thin, high + rise / 2 + thick / 2)
    bar(pen, left, right + thin, low, rise, thick)
    bar(pen, left, right + thin, high, rise, thick)
    return pen.glyph(), 380 + thin + 20


def flat(thin, thick):
    pen = TTGlyphPen(None)
    x = 80
    rect(pen, x, -20, x + thin, 720)
    # The bowl: out from the stem, over the top, down the right side to a point at the foot of the stem
    pen.moveTo((x + thin, 268))
    pen.qCurveTo((x + 95, 392), (x + 208, 372))
    pen.qCurveTo((x + 300, 345), (x + 268, 222))
    pen.qCurveTo((x + 235, 95), (x, -34))
    pen.lineTo((x, 70))
    pen.lineTo((x + thin, 70))
    pen.closePath()
    # Its counter, cut the other way round
    wall = thick * 0.82
    top = thin * 0.9
    inner = [
        (x + thin, 60 + thin * 0.2),
        ((x + 232 - wall, 118), (x + 268 - wall, 226)),
        ((x + 292 - wall, 318 - top), (x + 205 - wall * 0.35, 340 - top)),
        ((x + 112, 352 - top), (x + thin, 205)),
    ]
    pen.moveTo(inner[0])
    for control, point in inner[1:]:
        pen.qCurveTo(control, point)
    pen.closePath()
    return pen.glyph(), 395 + thin * 0.3


def build(weight, thin, thick, path):
    glyphs = {'.notdef': TTGlyphPen(None).glyph()}
    metrics = {'.notdef': (500, 0)}
    for name, maker in (('flat', flat), ('natural', natural), ('sharp', sharp)):
        glyph, advance = maker(thin, thick)
        glyphs[name] = glyph
        metrics[name] = (int(round(advance)), 0)
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap({0x266D: 'flat', 0x266E: 'natural', 0x266F: 'sharp'})
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({name: (adv, glyphs[name].xMin if hasattr(glyphs[name], 'xMin') and glyphs[name].numberOfContours else 0) for name, (adv, _) in metrics.items()})
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({'familyName': 'Harp Lab Accidentals', 'styleName': 'Bold' if weight >= 600 else 'Regular'})
    fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200, usWeightClass=weight)
    fb.setupPost()
    fb.font.flavor = 'woff2'
    fb.save(path)


out = sys.argv[1]
os.makedirs(out, exist_ok=True)
build(400, 70, 108, os.path.join(out, 'accidentals-400.woff2'))
build(700, 98, 146, os.path.join(out, 'accidentals-700.woff2'))
sample = 'E♭ major · C minor &nbsp; F♯ G♮ A♭ B♭ C♯ &nbsp; D♮ C♮ B♭ | E♭ F♮ G♮ A♭'
html = ['<!doctype html><meta charset="utf-8"><style>',
        "@font-face{font-family:Acc;font-weight:400;src:url('accidentals-400.woff2') format('woff2');unicode-range:U+266D-266F}",
        "@font-face{font-family:Acc;font-weight:700;src:url('accidentals-700.woff2') format('woff2');unicode-range:U+266D-266F}",
        "body{margin:24px;background:#fff;color:#14161a;font-family:Acc,Georgia,serif}.d{background:#17191d;color:#eceef2;padding:12px;margin-top:12px}",
        '</style>']
for block in ('', 'd'):
    html.append(f'<div class="{block}">')
    for size, weight in ((13, 400), (13, 700), (16, 400), (16, 700), (22, 700), (72, 400), (72, 700)):
        html.append(f'<p style="font-size:{size}px;font-weight:{weight};margin:6px 0">{sample if size < 60 else "E♭ F♯ G♮"}</p>')
    html.append('</div>')
open(os.path.join(out, 'preview.html'), 'w', encoding='utf-8').write('\n'.join(html))
print('built')
