import { describe, expect, it } from 'vitest'
import {
  clampFrame,
  FRAME,
  mergeRects,
  nudged,
  rectToFrame,
  svgHeight,
  svgY,
  toFrame,
  toViewport,
  type FrameRect,
} from './frame'
import { fitsInDrawing, inkBounds, MAX_QUOTE, quoteOf, StrokeRecorder, strokePath } from './tools'

/**
 * The annotation frame against PDF.js's own `PageViewport` (Phase 5 E04 T5, test plan): a frame point drawn on a page
 * shown at any zoom and rotation lands on the PDF user-space point ADR-0081's table gives (the table T4's export and
 * the director app use), and back. The page is a real PDF opened by PDF.js (its legacy build, no worker), with a crop
 * box off the origin and `/Rotate` 0, 90, 180 and 270. Then the geometry helpers: client rects to frame rects, lines
 * merged, the SVG's units, the arrow keys, ink strokes and the quote.
 */

const CROP = [36, 72, 576, 760] as const

/** A one-page PDF with [CROP] as its crop box and [rotate] as its `/Rotate`. */
function onePage(rotate: number): Uint8Array {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /CropBox [${CROP.join(' ')}] /Rotate ${String(rotate)} >>`,
  ]
  let out = '%PDF-1.7\n'
  const offsets: number[] = []
  objects.forEach((o, i) => {
    offsets.push(out.length)
    out += `${String(i + 1)} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  out += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`
  return new TextEncoder().encode(out)
}

/** ADR-0081's table: a frame point to PDF user space, for the crop box and rotation. */
function userSpace(x: number, y: number, rotate: number): [number, number] {
  const [x0, y0, x1, y1] = CROP
  const w = x1 - x0
  const h = y1 - y0
  const u = x / FRAME
  const v = y / FRAME
  if (rotate === 90) return [x0 + v * w, y0 + u * h]
  if (rotate === 180) return [x1 - u * w, y0 + v * h]
  if (rotate === 270) return [x1 - v * w, y1 - u * h]
  return [x0 + u * w, y1 - v * h]
}

const POINTS: [number, number][] = [
  [0, 0],
  [10_000, 0],
  [0, 10_000],
  [10_000, 10_000],
  [2500, 7300],
  [9400, 500],
]

describe('the frame and PDF.js’s viewport, per rotation (ADR-0081)', () => {
  for (const rotate of [0, 90, 180, 270]) {
    it(`/Rotate ${String(rotate)}: frame → viewport → user space is the ADR's table, at 50 %, 100 % and 400 %`, async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
      const task = pdfjs.getDocument({ data: onePage(rotate) })
      const doc = await task.promise
      try {
        const page = await doc.getPage(1)
        const upright = page.getViewport({ scale: 1 })
        // The page as shown: a quarter turn swaps the crop box's sides.
        const quarter = rotate % 180 === 90
        expect([upright.width, upright.height]).toEqual(quarter ? [688, 540] : [540, 688])
        for (const scale of [0.5, 1, 4]) {
          const viewport = page.getViewport({ scale })
          for (const [x, y] of POINTS) {
            const [px, py] = toViewport([x, y], viewport)
            const [ux, uy] = viewport.convertToPdfPoint(px, py) as [number, number]
            const [ex, ey] = userSpace(x, y, rotate)
            expect(ux).toBeCloseTo(ex, 6)
            expect(uy).toBeCloseTo(ey, 6)
            // And back: user space → the viewport → the same frame point.
            const [bx, by] = viewport.convertToViewportPoint(ex, ey) as [number, number]
            expect(toFrame(bx, by, viewport)).toEqual([x, y])
          }
        }
      } finally {
        await task.destroy()
      }
    })
  }

  it('is the same frame point at every zoom', () => {
    const page = { width: 540, height: 688 }
    for (const scale of [0.5, 0.67, 1, 2.5, 4]) {
      const shown = { width: page.width * scale, height: page.height * scale }
      const [px, py] = toViewport([2500, 7300], shown)
      expect(toFrame(px, py, shown)).toEqual([2500, 7300])
    }
  })
})

describe('the frame’s helpers', () => {
  it('keeps coordinates whole and on the page', () => {
    expect(clampFrame(-3)).toBe(0)
    expect(clampFrame(10_000.4)).toBe(10_000)
    expect(clampFrame(12.5)).toBe(13)
    expect(clampFrame(Number.NaN)).toBe(0)
  })

  it('turns a client rect into the frame of the page under it, cut to the page', () => {
    const page = { left: 100, top: 50, width: 500, height: 800 }
    expect(rectToFrame({ left: 150, top: 130, width: 100, height: 16 }, page)).toEqual([1000, 1000, 2000, 200])
    // Past the page's right edge: cut there.
    expect(rectToFrame({ left: 550, top: 130, width: 100, height: 16 }, page)).toEqual([9000, 1000, 1000, 200])
    // Off the page, or empty.
    expect(rectToFrame({ left: 700, top: 130, width: 100, height: 16 }, page)).toBeUndefined()
    expect(rectToFrame({ left: 150, top: 130, width: 0, height: 16 }, page)).toBeUndefined()
  })

  it('merges the runs of a line into one rectangle, and keeps lines apart', () => {
    const runs: FrameRect[] = [
      [1000, 1000, 2000, 200],
      [3050, 1005, 1500, 190],
      [2900, 1000, 300, 200],
      [1000, 1300, 4000, 200],
    ]
    expect(mergeRects(runs)).toEqual([
      [1000, 1000, 3550, 200],
      [1000, 1300, 4000, 200],
    ])
    expect(mergeRects(Array.from({ length: 300 }, (_, i): FrameRect => [0, i * 30, 100, 20]))).toHaveLength(200)
  })

  it('draws in units of the shown width, so nothing stretches', () => {
    const shown = { width: 595, height: 842 }
    expect(svgHeight(shown)).toBeCloseTo((10_000 * 842) / 595, 6)
    expect(svgY(10_000, shown)).toBeCloseTo(svgHeight(shown), 6)
    expect(svgY(5000, shown)).toBeCloseTo(svgHeight(shown) / 2, 6)
  })

  it('moves a note by 1 % a key, 5 % with Shift, and keeps it on the page', () => {
    expect(nudged([9400, 500], 'ArrowLeft', false)).toEqual([9300, 500])
    expect(nudged([9400, 500], 'ArrowDown', true)).toEqual([9400, 1000])
    expect(nudged([9950, 50], 'ArrowRight', false)).toEqual([10_000, 50])
    expect(nudged([9950, 50], 'ArrowUp', true)).toEqual([9950, 0])
    expect(nudged([9950, 50], 'Enter', false)).toBeUndefined()
  })
})

describe('ink and words', () => {
  it('records a stroke in the frame, skipping points too close together', () => {
    const recorder = new StrokeRecorder()
    const shown = { width: 500, height: 1000 }
    recorder.add(50, 100, shown)
    recorder.add(50.2, 100.2, shown)
    recorder.add(60, 120, shown)
    expect(recorder.stroke()).toEqual({ width: 30, points: [1000, 1000, 1200, 1200] })
  })

  it('draws a stroke as curves through the midpoints, a dot for one point', () => {
    const shown = { width: 10_000, height: 10_000 }
    expect(strokePath([0, 0], shown)).toBe('M0 0l0 0.01')
    expect(strokePath([0, 0, 100, 0], shown)).toBe('M0 0L100 0')
    expect(strokePath([0, 0, 100, 0, 100, 100], shown)).toBe('M0 0Q100 0 100 50L100 100')
    expect(inkBounds([{ width: 30, points: [10, 20, 110, 220] }])).toEqual([10, 20, 100, 200])
  })

  it('starts a new drawing past 200 strokes or 56 KB of points', () => {
    const small = { width: 30, points: [1, 2, 3, 4] }
    expect(
      fitsInDrawing(
        Array.from({ length: 199 }, () => small),
        small,
      ),
    ).toBe(true)
    expect(
      fitsInDrawing(
        Array.from({ length: 200 }, () => small),
        small,
      ),
    ).toBe(false)
    const big = { width: 30, points: Array.from({ length: 8000 }, () => 9999) }
    expect(fitsInDrawing([big], big)).toBe(false)
  })

  it('keeps a highlight’s words as one line of at most 1,000 characters', () => {
    expect(quoteOf('  Security   cover:\n104%  ')).toBe('Security cover: 104%')
    expect(quoteOf('x'.repeat(1500))).toHaveLength(MAX_QUOTE)
    // Never cut through a pair: the emoji at the limit goes whole.
    expect(quoteOf(`${'x'.repeat(999)}😀`)).toBe('x'.repeat(999))
  })
})
