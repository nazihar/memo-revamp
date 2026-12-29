import { describe, expect, it } from 'vitest'
import { liftInk } from './find-ink'
import { drawn, plainPng, strokesBox } from './ink'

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

/** A larger photo: white paper, and [draw] sets the lightness of the points it is asked for. */
function photo(draw: (x: number, y: number) => number | undefined, paper = 230) {
  const width = 800
  const height = 600
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const x = i % width
    const value = draw(x, (i - x) / width) ?? paper
    pixels.set([value, value, value, 255], i * 4)
  }
  return liftInk(pixels, width, height)
}
const inside = (x: number, y: number, left: number, top: number, width: number, height: number) =>
  x >= left && x < left + width && y >= top && y < top + height
/** A stroke from (300, 250) to (499, 257) with a tall one through it: its box is 200 by 80. */
const stroke = (x: number, y: number) => inside(x, y, 300, 250, 200, 8) || inside(x, y, 340, 210, 8, 80)
const signature = { left: 300, top: 210, width: 200, height: 80 }

describe('the automatic crop', () => {
  it.each<[string, (x: number, y: number) => number | undefined]>([
    ['specks', (x, y) => (inside(x, y, 60, 50, 3, 3) || inside(x, y, 700, 540, 5, 5) ? 40 : undefined)],
    ['a dark table on two sides of the paper', (x, y) => (x > 720 || y > 540 ? 50 : undefined)],
    ['the table all around the paper', (x, y) => (inside(x, y, 50, 40, 700, 520) ? undefined : 60)],
    ['a dark corner', (x, y) => (x + y < 150 ? 40 : undefined)],
    ['a shadow with a hard edge', (x, y) => (x + y / 3 > 640 ? 165 : undefined)],
    ['a shadow that grows over the paper', (x) => 230 - Math.round(x / 8)],
    ['the thin edge of another sheet', (_, y) => (y > 500 && y < 503 ? 150 : undefined)],
    ['printed words further down', (x, y) => (y > 400 && y < 412 && x > 100 && x % 10 < 5 ? 40 : undefined)],
  ])('leaves out %s', (_, around) => {
    expect(photo((x, y) => (stroke(x, y) ? 30 : around(x, y)))).toEqual(signature)
  })

  it('keeps separate letters, an underline and a dot', () => {
    const more = (x: number, y: number) =>
      inside(x, y, 540, 220, 60, 60) || inside(x, y, 300, 310, 300, 5) || inside(x, y, 420, 200, 7, 7)
    expect(photo((x, y) => (stroke(x, y) || more(x, y) ? 30 : undefined))).toEqual({
      left: 300,
      top: 200,
      width: 300,
      height: 115,
    })
  })

  it('keeps a signature that the edge of the picture cuts', () => {
    expect(photo((x, y) => (inside(x, y, 0, 250, 500, 8) || inside(x, y, 340, 0, 8, 400) ? 30 : undefined))).toEqual({
      left: 0,
      top: 0,
      width: 500,
      height: 400,
    })
  })

  it('finds nothing where there is only dust', () => {
    expect(photo((x, y) => (inside(x, y, 60, 50, 6, 6) ? 30 : undefined))).toBeUndefined()
  })

  it('finds nothing where only the table is dark', () => {
    expect(photo((x) => (x > 700 ? 50 : undefined))).toBeUndefined()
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
