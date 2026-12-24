import { describe, expect, it } from 'vitest'
import { drawn, liftInk, plainPng, strokesBox } from './ink'

/** A picture [width] by [height] of [paper] grey, with a dark line of ink from (20, 30) to (79, 33). */
function picture(paper: number, ink = 30, alpha = 255) {
  const width = 100
  const height = 60
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const x = i % width
    const y = Math.floor(i / width)
    const dark = x >= 20 && x < 80 && y >= 30 && y < 34
    pixels.set(dark ? [ink, ink, ink + 60, 255] : [paper, paper, paper, alpha], i * 4)
  }
  return { pixels, width, height }
}

describe('a drawn signature', () => {
  it('is more than a dot', () => {
    expect(drawn([])).toBe(false)
    expect(drawn([[{ x: 5, y: 5 }]])).toBe(false)
    expect(
      drawn([
        [
          { x: 5, y: 5 },
          { x: 60, y: 9 },
        ],
      ]),
    ).toBe(true)
  })

  it('is cropped to its strokes and half their width', () => {
    expect(
      strokesBox(
        [
          [
            { x: 10, y: 20 },
            { x: 50, y: 40 },
          ],
        ],
        2,
      ),
    ).toEqual({ left: 8, top: 18, width: 44, height: 24 })
  })
})

describe('a photographed signature', () => {
  it.each([255, 200, 150])('loses its paper (%i) and keeps its ink, cropped to it', (paper) => {
    const p = picture(paper)
    expect(liftInk(p.pixels, p.width, p.height)).toEqual({ left: 20, top: 30, width: 60, height: 4 })
    expect(p.pixels[3]).toBe(0)
    const ink = (31 * p.width + 40) * 4
    expect([...p.pixels.slice(ink, ink + 4)]).toEqual([30, 30, 90, 255])
  })

  it('keeps the transparency it came with', () => {
    const p = picture(0, 30, 0)
    expect(liftInk(p.pixels, p.width, p.height)).toEqual({ left: 20, top: 30, width: 60, height: 4 })
    expect(p.pixels[3]).toBe(0)
  })

  it('is refused when there is no ink, or the picture is of something else', () => {
    const blank = picture(240, 240)
    blank.pixels.fill(240)
    expect(liftInk(blank.pixels, blank.width, blank.height)).toBeUndefined()
    const dark = picture(40, 10)
    expect(liftInk(dark.pixels, dark.width, dark.height)).toBeUndefined()
  })
})

describe('the file that is sent', () => {
  it('has the picture alone: no profile, no time, no text', () => {
    const chunk = (type: string, size: number) => {
      const bytes = new Uint8Array(12 + size)
      new DataView(bytes.buffer).setUint32(0, size)
      bytes.set(new TextEncoder().encode(type), 4)
      return [...bytes]
    }
    const png = new Uint8Array([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      ...chunk('IHDR', 13),
      ...chunk('iCCP', 9),
      ...chunk('eXIf', 4),
      ...chunk('IDAT', 5),
      ...chunk('tEXt', 3),
      ...chunk('IEND', 0),
    ])
    const text = new TextDecoder('latin1').decode(plainPng(png))
    expect(text.match(/IHDR|iCCP|eXIf|IDAT|tEXt|IEND/g)).toEqual(['IHDR', 'IDAT', 'IEND'])
    expect(plainPng(png)).toHaveLength(8 + 25 + 17 + 12)
  })
})
