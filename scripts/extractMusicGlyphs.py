"""Print the outlines of the music symbols the staves need, as SVG path data, from the bundled Noto Music font.

Usage: python glyphs.py <font.woff> <out.ts>
"""
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

WANTED = {
    'trebleClef': 0x1D11E,
    'bassClef': 0x1D122,
    'wholeNote': 0x1D15D,
    'flat': 0x266D,
    'natural': 0x266E,
    'sharp': 0x266F,
    'noteheadBlack': 0x1D158,
    'brace': 0x1D114,
}

font = TTFont(sys.argv[1])
cmap = font.getBestCmap()
glyphs = font.getGlyphSet()
upm = font['head'].unitsPerEm
lines = [
    '/**',
    ' * Outlines of the music symbols drawn on the staves, taken from Noto Music',
    ' * (SIL Open Font License) by scripts/ or the tool that made this file, so that',
    ' * notation looks the same in every browser whether or not a music font loads.',
    ' * Coordinates are font units, y upwards, origin on the baseline.',
    ' */',
    f'export const GLYPH_UNITS = {upm}',
    '',
    'export interface Glyph {',
    '  d: string',
    '  /** Ink bounds in font units: left, bottom, right, top. */',
    '  box: [number, number, number, number]',
    '  advance: number',
    '}',
    '',
    'export const GLYPHS = {',
]
for name, code in WANTED.items():
    glyph_name = cmap.get(code)
    if glyph_name is None:
        print('missing', name, hex(code))
        continue
    pen = SVGPathPen(glyphs, lambda v: str(int(round(v))))
    glyphs[glyph_name].draw(pen)
    bounds = BoundsPen(glyphs)
    glyphs[glyph_name].draw(bounds)
    box = [int(round(v)) for v in bounds.bounds]
    advance = font['hmtx'][glyph_name][0]
    print(name, glyph_name, 'box', box, 'advance', advance, 'path length', len(pen.getCommands()))
    lines.append(f"  {name}: {{ d: '{pen.getCommands()}', box: [{box[0]}, {box[1]}, {box[2]}, {box[3]}], advance: {advance} }},")
lines.append('} satisfies Record<string, Glyph>')
lines.append('')
open(sys.argv[2], 'w', encoding='utf-8', newline='\n').write('\n'.join(lines))
print('units per em', upm)
