/**
 * The annotation frame (Phase 5 E04, ADR-0081): integers 0–10,000 across the page as shown (its crop box after
 * `/Rotate`), origin at the top left, y down. PDF.js's `PageViewport` is that page as shown (its `rotation` is the
 * page's own `/Rotate`), so a frame point is a fraction of the viewport's width and height, at any zoom, and a page
 * frame on screen (`DocPages`) is the viewport at the zoom's scale.
 *
 * Highlights are drawn in an SVG whose user unit is the frame's along x (`viewBox 0 0 10000 {10000·h/w}`), so ink
 * widths (in the frame's unit, relative to the shown width) and rectangles scale with the page and never stretch.
 */

/** The frame's extent on each axis. */
export const FRAME = 10_000

/** A frame point [x, y]; a rectangle [x, y, w, h]. */
export type FramePoint = [number, number]
export type FrameRect = [number, number, number, number]

/** The page as shown, at some scale: PDF.js's viewport (only its size matters here). */
export interface ViewSize {
  width: number
  height: number
}

/** A whole frame coordinate: rounded and kept within 0–10,000. */
export function clampFrame(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(Math.max(Math.round(value), 0), FRAME)
}

/** Frame point → the viewport's pixels (its top left is 0, 0). */
export function toViewport([x, y]: readonly number[], view: ViewSize): FramePoint {
  return [((x ?? 0) / FRAME) * view.width, ((y ?? 0) / FRAME) * view.height]
}

/** The viewport's pixels → a frame point (rounded, within the page). */
export function toFrame(px: number, py: number, view: ViewSize): FramePoint {
  return [clampFrame((px / view.width) * FRAME), clampFrame((py / view.height) * FRAME)]
}

/** The SVG height, in frame units along x, of a page shown [view.width] by [view.height]. */
export function svgHeight(view: ViewSize): number {
  return view.width > 0 ? (FRAME * view.height) / view.width : FRAME
}

/** A frame y in the SVG's units (x is the frame's own). */
export function svgY(y: number, view: ViewSize): number {
  return (y / FRAME) * svgHeight(view)
}

/** A rectangle on screen (a client rect), as the frame of a page drawn at [page] on screen; undefined off the page. */
export function rectToFrame(
  rect: { left: number; top: number; width: number; height: number },
  page: { left: number; top: number; width: number; height: number },
): FrameRect | undefined {
  if (rect.width <= 0 || rect.height <= 0 || page.width <= 0 || page.height <= 0) return undefined
  const left = Math.max(rect.left, page.left)
  const top = Math.max(rect.top, page.top)
  const right = Math.min(rect.left + rect.width, page.left + page.width)
  const bottom = Math.min(rect.top + rect.height, page.top + page.height)
  if (right - left < 0.5 || bottom - top < 0.5) return undefined
  const view = { width: page.width, height: page.height }
  const [x0, y0] = toFrame(left - page.left, top - page.top, view)
  const [x1, y1] = toFrame(right - page.left, bottom - page.top, view)
  if (x1 <= x0 || y1 <= y0) return undefined
  return [x0, y0, x1 - x0, y1 - y0]
}

/** At most this many rectangles in one highlight (design §1.1). */
export const MAX_RECTS = 200

/**
 * Rectangles of a text selection merged into one a line: the text layer gives a rectangle for each run of words (and
 * some for their elements); those that share most of their height and touch or nearly touch become one, so a line is
 * drawn once, without darker seams where the runs overlap.
 */
export function mergeRects(rects: readonly FrameRect[]): FrameRect[] {
  const sorted = [...rects].sort((a, b) => a[1] - b[1] || a[0] - b[0])
  const lines: FrameRect[] = []
  for (const rect of sorted) {
    const [x, y, w, h] = rect
    const line = lines.find((l) => {
      const overlap = Math.min(l[1] + l[3], y + h) - Math.max(l[1], y)
      if (overlap < Math.min(l[3], h) * 0.5) return false
      const gap = Math.max(l[0], x) - Math.min(l[0] + l[2], x + w)
      return gap <= Math.max(Math.min(l[3], h) * 0.6, 1)
    })
    if (!line) {
      lines.push([x, y, w, h])
      continue
    }
    const left = Math.min(line[0], x)
    const top = Math.min(line[1], y)
    const right = Math.max(line[0] + line[2], x + w)
    const bottom = Math.max(line[1] + line[3], y + h)
    line[0] = left
    line[1] = top
    line[2] = right - left
    line[3] = bottom - top
  }
  return lines.slice(0, MAX_RECTS)
}

/** Whether frame point [p] is on rectangle [r] (with [pad] frame units around it). */
export function onRect(p: readonly number[], r: readonly number[], pad = 0): boolean {
  const [x = 0, y = 0] = p
  const [rx = 0, ry = 0, rw = 0, rh = 0] = r
  return x >= rx - pad && x <= rx + rw + pad && y >= ry - pad && y <= ry + rh + pad
}

/** How far an arrow key moves a note: 1 % of the page, 5 % with Shift. */
export const NUDGE = 100
export const NUDGE_FAR = 500

/** [point] moved by an arrow key [key] ([far] with Shift), kept on the page; undefined for any other key. */
export function nudged(point: FramePoint, key: string, far: boolean): FramePoint | undefined {
  const step = far ? NUDGE_FAR : NUDGE
  const [x, y] = point
  const keep = (n: number) => Math.min(Math.max(n, 0), FRAME)
  if (key === 'ArrowLeft') return [keep(x - step), y]
  if (key === 'ArrowRight') return [keep(x + step), y]
  if (key === 'ArrowUp') return [x, keep(y - step)]
  if (key === 'ArrowDown') return [x, keep(y + step)]
  return undefined
}
