import { LEFT_FOOT, RIGHT_FOOT, Setting, settingToText } from '../theory/harp'

/**
 * The standard harp pedal diagram, as printed in scores: a horizontal line
 * with one short vertical mark per pedal. A mark above the line is flat
 * (pedal up), across the line is natural, below is sharp (pedal down). A
 * longer vertical stroke separates the left foot (D C B) from the right
 * (E F G A).
 */

export interface DiagramGeometry {
  width: number
  height: number
  lineY: number
  /** x of each pedal mark, in pedal order D C B E F G A. */
  marks: number[]
  dividerX: number
  markLength: number
  stroke: number
}

export function diagramGeometry(unit = 10): DiagramGeometry {
  const gap = unit * 1.6
  const pad = unit * 0.9
  const markLength = unit * 1.5
  const marks: number[] = []
  let x = pad
  LEFT_FOOT.forEach(() => {
    marks.push(x)
    x += gap
  })
  const dividerX = x - gap / 2 + gap * 0.5
  x += gap * 0.5
  RIGHT_FOOT.forEach(() => {
    marks.push(x)
    x += gap
  })
  const width = x - gap + pad
  const height = markLength * 2 + unit * 1.2
  return { width, height, lineY: height / 2, marks, dividerX: dividerX - gap * 0.25, markLength, stroke: Math.max(1.5, unit * 0.22) }
}

/** Top and bottom of a pedal mark for a position. */
export function markSpan(geometry: DiagramGeometry, position: Setting[keyof Setting]): [number, number] {
  const { lineY, markLength } = geometry
  if (position === 'flat') return [lineY - markLength, lineY]
  if (position === 'sharp') return [lineY, lineY + markLength]
  return [lineY - markLength / 2, lineY + markLength / 2]
}

/** A standalone SVG of the diagram, for pasting into a score. */
export function pedalDiagramSvg(setting: Setting, options: { unit?: number; color?: string } = {}): string {
  const geometry = diagramGeometry(options.unit ?? 16)
  const color = options.color ?? '#000000'
  const order = [...LEFT_FOOT, ...RIGHT_FOOT]
  const round = (n: number) => Math.round(n * 100) / 100

  const marks = order.map((letter, i) => {
    const [y1, y2] = markSpan(geometry, setting[letter])
    return `<line x1="${round(geometry.marks[i])}" y1="${round(y1)}" x2="${round(geometry.marks[i])}" y2="${round(y2)}"/>`
  }).join('')

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(geometry.width)}" height="${round(geometry.height)}" viewBox="0 0 ${round(geometry.width)} ${round(geometry.height)}" role="img">`,
    `<title>Harp pedal diagram: ${settingToText(setting)}</title>`,
    `<g stroke="${color}" stroke-width="${round(geometry.stroke)}" stroke-linecap="butt" fill="none">`,
    `<line x1="0" y1="${round(geometry.lineY)}" x2="${round(geometry.width)}" y2="${round(geometry.lineY)}"/>`,
    `<line x1="${round(geometry.dividerX)}" y1="${round(geometry.lineY - geometry.markLength * 1.25)}" x2="${round(geometry.dividerX)}" y2="${round(geometry.lineY + geometry.markLength * 1.25)}"/>`,
    marks,
    '</g></svg>'
  ].join('')
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const fileStem = (setting: Setting) =>
  `harp-pedals-${settingToText(setting).replace(/♭/g, 'b').replace(/♯/g, 's').replace(/♮/g, 'n').replace(/[^A-Za-z]+/g, '-')}`

export function downloadDiagramSvg(setting: Setting) {
  download(new Blob([pedalDiagramSvg(setting)], { type: 'image/svg+xml' }), `${fileStem(setting)}.svg`)
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

/**
 * A PNG with its resolution written in, so that a program it is placed in knows how large it is meant to be
 * (without it, 586 pixels come in as some 15 cm). The size goes in a "pHYs" entry straight after the header.
 */
export async function withResolution(png: Blob, dotsPerInch: number): Promise<Blob> {
  const bytes = new Uint8Array(await png.arrayBuffer())
  // Eight bytes of signature, then the header: four of length, four of name, thirteen of data, four of checksum
  const after = 8 + 4 + 4 + 13 + 4
  if (bytes.length < after || String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR') return png
  const perMetre = Math.round(dotsPerInch / 0.0254)
  const entry = new Uint8Array(4 + 4 + 9 + 4)
  const view = new DataView(entry.buffer)
  view.setUint32(0, 9)
  entry.set([0x70, 0x48, 0x59, 0x73], 4)
  view.setUint32(8, perMetre)
  view.setUint32(12, perMetre)
  entry[16] = 1
  let crc = 0xffffffff
  for (const byte of entry.slice(4, 17)) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  view.setUint32(17, (crc ^ 0xffffffff) >>> 0)
  return new Blob([bytes.slice(0, after), entry, bytes.slice(after)], { type: 'image/png' })
}

/** The diagram as a PNG with a transparent background, large enough to print cleanly: at 600 dots to the inch it is the size it has in a part. */
function diagramPng(setting: Setting): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const svg = pedalDiagramSvg(setting, { unit: 48 })
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      canvas.getContext('2d')?.drawImage(image, 0, 0)
      canvas.toBlob(blob => (blob ? resolve(withResolution(blob, 600)) : reject(new Error('Could not render the diagram'))), 'image/png')
    }
    image.onerror = () => reject(new Error('Could not render the diagram'))
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

/**
 * Put the diagram on the clipboard as an image, ready to paste into notation
 * software. Returns 'copied', or 'downloaded' where the browser cannot copy
 * images and the PNG was saved as a file instead.
 */
export async function copyDiagramImage(setting: Setting): Promise<'copied' | 'downloaded'> {
  const png = diagramPng(setting)
  try {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw new Error('unsupported')
    // Passing the promise keeps Safari's "must be inside a user gesture" rule satisfied
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    return 'copied'
  } catch {
    download(await png, `${fileStem(setting)}.png`)
    return 'downloaded'
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** Offer some text to the user as a file to save. */
export function downloadText(text: string, fileName: string, type = 'application/vnd.recordare.musicxml+xml') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
