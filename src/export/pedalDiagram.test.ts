import { describe, expect, it } from 'vitest'
import { crc32 } from 'node:zlib'
import { withResolution } from './pedalDiagram'

describe('a saved diagram says how large it is', () => {
  it('writes the resolution straight after the header of the PNG, with a sound checksum', async () => {
    // The start of any PNG: its signature and a header for a picture 586 by 202; then something standing for the rest
    const header = [0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 2, 74, 0, 0, 0, 202, 8, 6, 0, 0, 0, 1, 2, 3, 4]
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...header, 9, 9, 9])
    const out = new Uint8Array(await (await withResolution(new Blob([png]), 600)).arrayBuffer())

    expect(out.length).toBe(png.length + 21)
    expect([...out.slice(0, 33)]).toEqual([...png.slice(0, 33)])
    expect(String.fromCharCode(...out.slice(37, 41))).toBe('pHYs')
    const view = new DataView(out.buffer)
    // 600 dots to the inch is 23622 to the metre, both ways, and the unit is the metre
    expect(view.getUint32(33)).toBe(9)
    expect(view.getUint32(41)).toBe(23622)
    expect(view.getUint32(45)).toBe(23622)
    expect(out[49]).toBe(1)
    expect(view.getUint32(50)).toBe(crc32(out.slice(37, 50)))
    expect([...out.slice(54)]).toEqual([9, 9, 9])
  })

  it('leaves alone what is not a PNG', async () => {
    const other = new Blob([new Uint8Array([1, 2, 3])])
    expect(await withResolution(other, 600)).toBe(other)
  })
})
