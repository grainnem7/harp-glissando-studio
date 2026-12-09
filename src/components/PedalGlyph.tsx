import { Letter, PEDAL_ORDER, Setting, settingToText } from '../theory/harp'
import { diagramGeometry, markSpan } from '../export/pedalDiagram'

interface PedalGlyphProps {
  setting: Setting
  /** Size of the drawing: roughly the gap between marks, in pixels. */
  unit?: number
  /** Pedals to draw in the accent colour, e.g. the ones that just changed. */
  highlight?: Letter[]
}

/** The standard pedal diagram as it appears in a score. Read-only. */
function PedalGlyph({ setting, unit = 9, highlight = [] }: PedalGlyphProps) {
  const g = diagramGeometry(unit)

  return (
    <svg
      className="pedal-glyph"
      width={g.width}
      height={g.height}
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="img"
      aria-label={`Pedal diagram: ${settingToText(setting)}`}
    >
      <g stroke="currentColor" strokeWidth={g.stroke} fill="none">
        <line x1={0} y1={g.lineY} x2={g.width} y2={g.lineY} />
        <line x1={g.dividerX} y1={g.lineY - g.markLength * 1.25} x2={g.dividerX} y2={g.lineY + g.markLength * 1.25} />
        {PEDAL_ORDER.map((letter, i) => {
          const [y1, y2] = markSpan(g, setting[letter])
          const changed = highlight.includes(letter)
          const width = g.markLength * 0.8
          return (
            <g key={letter}>
              {changed && (
                // The highlighter behind it, as on the pedals themselves and on the stave
                <rect
                  className="pedal-glyph-mark"
                  x={g.marks[i] - width / 2}
                  y={Math.min(y1, y2) - g.stroke}
                  width={width}
                  height={Math.abs(y2 - y1) + g.stroke * 2}
                  rx={1}
                />
              )}
              <line x1={g.marks[i]} x2={g.marks[i]} y1={y1} y2={y2} className={changed ? 'pedal-glyph-changed' : undefined} />
            </g>
          )
        })}
      </g>
    </svg>
  )
}

export default PedalGlyph
