import { clampFrame, mergeRects, rectToFrame, svgY, type FrameRect, type ViewSize } from './frame'
import type { PageView } from '../page-views'
import type { Stroke } from './use-annotations'

/**
 * The annotation tools' geometry (Phase 5 E04 T5, board A1): a text selection as each page's highlight rectangles
 * (from the text layer's client rects), a search match as one, and ink strokes from pointer events, drawn with
 * midpoint smoothing.
 */

/** The words a highlight keeps: at most 1,000 characters, its white space as one space. */
export const MAX_QUOTE = 1000

/** A highlight to make on one page: its rectangles and its words. */
export interface PageHighlight {
  page: number
  rects: FrameRect[]
  quote: string
}

/** [text] with its runs of white space as one space, trimmed and cut to [MAX_QUOTE] characters. */
export function quoteOf(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= MAX_QUOTE) return flat
  // Cut within the limit, never through a surrogate pair.
  const cut = flat.slice(0, MAX_QUOTE)
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut
}

/** A range's client rectangles as a page's frame rectangles, merged a line. */
export function rangeRects(range: Range, frame: HTMLElement): FrameRect[] {
  const box = frame.getBoundingClientRect()
  const found: FrameRect[] = []
  for (const rect of Array.from(range.getClientRects())) {
    const inFrame = rectToFrame(rect, box)
    if (inFrame) found.push(inFrame)
  }
  return mergeRects(found)
}

/**
 * The selection's words on each page drawn: the part of [range] within each page's text layer, as its rectangles and
 * words. Pages it does not reach, or where it covers no words, give nothing.
 */
export function selectionHighlights(range: Range, views: Iterable<PageView>): PageHighlight[] {
  const found: PageHighlight[] = []
  for (const view of views) {
    const { layer } = view
    if (!range.intersectsNode(layer)) continue
    const part = layer.ownerDocument.createRange()
    part.selectNodeContents(layer)
    if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) {
      part.setStart(range.startContainer, range.startOffset)
    }
    if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) {
      part.setEnd(range.endContainer, range.endOffset)
    }
    const quote = quoteOf(part.toString())
    const rects = rangeRects(part, view.frame)
    if (quote && rects.length) found.push({ page: view.page, rects, quote })
  }
  return found.sort((a, b) => a.page - b.page)
}

/** The page whose text layer holds [node], among the pages drawn. */
export function viewOf(node: Node | null, views: Iterable<PageView>): PageView | undefined {
  if (!node) return undefined
  for (const view of views) if (view.layer.contains(node)) return view
  return undefined
}

// ------------------------------------------------------------------------------------------------------------- ink

/** A pen's width in frame units (a 10,000th of the page's shown width): about 2.5 px on a page 800 px wide. */
export const INK_WIDTH = 30
/** Points closer than this to the last one are skipped (frame units). */
export const INK_STEP = 12
/** At most this many points (x, y pairs) in a stroke, and strokes in one drawing (design §1.1). */
export const MAX_POINTS = 4000
export const MAX_STROKES = 200
/** A drawing's strokes stay under this many characters of JSON (the body's limit is 64 KiB). */
export const MAX_INK_JSON = 56_000

/** A stroke being drawn: its points as x, y pairs in the frame, kept apart by [INK_STEP]. */
export class StrokeRecorder {
  readonly points: number[] = []

  /** Adds a point given in the page's pixels; false once the stroke is full. */
  add(px: number, py: number, view: ViewSize): boolean {
    const x = clampFrame((px / view.width) * 10_000)
    const y = clampFrame((py / view.height) * 10_000)
    const n = this.points.length
    if (n >= MAX_POINTS * 2) return false
    if (n >= 2) {
      const dx = x - (this.points[n - 2] ?? 0)
      const dy = y - (this.points[n - 1] ?? 0)
      if (dx * dx + dy * dy < INK_STEP * INK_STEP) return true
    }
    this.points.push(x, y)
    return true
  }

  stroke(width = INK_WIDTH): Stroke {
    return { width, points: [...this.points] }
  }
}

/** Whether [strokes] plus [next] still fit in one drawing. */
export function fitsInDrawing(strokes: readonly Stroke[], next: Stroke): boolean {
  if (strokes.length + 1 > MAX_STROKES) return false
  return JSON.stringify([...strokes, next]).length <= MAX_INK_JSON
}

/**
 * An SVG path for a stroke, in the layer's units (x in frame units, y scaled to the page's shape): straight to the
 * first midpoint, then a quadratic curve through each point to the next midpoint, then straight to the last point.
 * A single point is a dot (a zero-length line with round caps).
 */
export function strokePath(points: readonly number[], view: ViewSize): string {
  const xy: [number, number][] = []
  for (let i = 0; i + 1 < points.length; i += 2) xy.push([points[i] ?? 0, svgY(points[i + 1] ?? 0, view)])
  const f = (n: number) => String(Math.round(n * 10) / 10)
  const first = xy[0]
  if (!first) return ''
  if (xy.length === 1) return `M${f(first[0])} ${f(first[1])}l0 0.01`
  if (xy.length === 2) {
    const [, b] = xy
    return `M${f(first[0])} ${f(first[1])}L${f(b?.[0] ?? 0)} ${f(b?.[1] ?? 0)}`
  }
  let d = `M${f(first[0])} ${f(first[1])}`
  for (let i = 1; i < xy.length - 1; i += 1) {
    const [x, y] = xy[i] ?? [0, 0]
    const [nx, ny] = xy[i + 1] ?? [0, 0]
    d += `Q${f(x)} ${f(y)} ${f((x + nx) / 2)} ${f((y + ny) / 2)}`
  }
  const last = xy[xy.length - 1] ?? [0, 0]
  return `${d}L${f(last[0])} ${f(last[1])}`
}

/** A drawing's bounds in the frame (for choosing it on the page), or undefined without points. */
export function inkBounds(strokes: readonly Stroke[]): FrameRect | undefined {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const s of strokes) {
    for (let i = 0; i + 1 < s.points.length; i += 2) {
      const x = s.points[i] ?? 0
      const y = s.points[i + 1] ?? 0
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  }
  return Number.isFinite(x0) ? [x0, y0, x1 - x0, y1 - y0] : undefined
}
