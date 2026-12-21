import { FRAME } from './frame'
import { colourOf } from './colours'
import type { Mark } from './use-annotations'

/**
 * Print with my notes (Phase 5 E04 T6, board A6, design §4): the reader's own marks drawn into each printed page's
 * image, and a last page, "My notes", that lists what the notes say. Notes shared with the reader are never printed.
 * - Highlights are filled in their colour, multiplied with the page so the words show through.
 * - Drawings are stroked in their ink, smoothed through the midpoints as on screen.
 * - Each mark with words (a note, or a highlight with a note) gets a number in a circle by it; the "My notes" page lists
 *   the numbers in page order: "1 · page 14 · “Security cover: 104%”: Ask when the new valuation was done."
 */

/** One line of "My notes". */
export interface NotesLine {
  n: number
  page: number
  text: string
  quote?: string | undefined
}

/** What a print with notes draws: the marks on [from]–[to], their numbers, and the last page's lines. */
export interface NotesPrint {
  byPage: Map<number, Mark[]>
  numbers: Map<string, number>
  lines: NotesLine[]
}

/** The reader's [marks] on pages [from]–[to], numbered in page order where they carry words. */
export function notesPrint(marks: readonly Mark[], from: number, to: number): NotesPrint {
  const inRange = marks
    .filter((m) => m.page >= from && m.page <= to)
    .sort((a, b) => a.page - b.page || a.id.localeCompare(b.id))
  const byPage = new Map<number, Mark[]>()
  const numbers = new Map<string, number>()
  const lines: NotesLine[] = []
  for (const mark of inRange) {
    const list = byPage.get(mark.page)
    if (list) list.push(mark)
    else byPage.set(mark.page, [mark])
    if (mark.text) {
      const n = lines.length + 1
      numbers.set(mark.id, n)
      lines.push({ n, page: mark.page, text: mark.text, quote: mark.quote })
    }
  }
  return { byPage, numbers, lines }
}

/** Where a mark's number goes: a note's point, a highlight's first line (its start). */
function numberAt(mark: Mark): [number, number] | undefined {
  if (mark.point) return mark.point
  const first = mark.rects?.[0]
  return first ? [first[0], first[1]] : undefined
}

/** Something drawable with its size (an image, decoded). */
export interface Picture {
  width: number
  height: number
  source: CanvasImageSource
}

/** Loads a `data:` URL as a picture. */
export async function loadPicture(url: string): Promise<Picture> {
  const image = new Image()
  image.src = url
  if (typeof image.decode === 'function') await image.decode()
  return { width: image.naturalWidth, height: image.naturalHeight, source: image }
}

/** A stroke's path through its points' midpoints, as `strokePath` draws it on screen. */
function strokeOn(ctx: CanvasRenderingContext2D, points: readonly number[], sx: number, sy: number): void {
  const xy: [number, number][] = []
  for (let i = 0; i + 1 < points.length; i += 2) xy.push([(points[i] ?? 0) * sx, (points[i + 1] ?? 0) * sy])
  const first = xy[0]
  if (!first) return
  ctx.beginPath()
  ctx.moveTo(first[0], first[1])
  if (xy.length === 1) ctx.lineTo(first[0] + 0.01, first[1])
  for (let i = 1; i < xy.length - 1; i += 1) {
    const [x, y] = xy[i] ?? first
    const [nx, ny] = xy[i + 1] ?? first
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2)
  }
  if (xy.length > 1) {
    const last = xy[xy.length - 1] ?? first
    ctx.lineTo(last[0], last[1])
  }
  ctx.stroke()
}

/**
 * Page image [url] with [marks] drawn on it (their [numbers] in circles), as a JPEG `data:` URL. Without a canvas to
 * draw on, the page as it was.
 */
export async function drawMarks(
  url: string,
  marks: readonly Mark[],
  numbers: ReadonlyMap<string, number>,
  load: (url: string) => Promise<Picture> = loadPicture,
): Promise<string> {
  if (!marks.length) return url
  const picture = await load(url)
  if (!picture.width || !picture.height) return url
  const canvas = document.createElement('canvas')
  try {
    canvas.width = picture.width
    canvas.height = picture.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return url
    const w = picture.width
    const h = picture.height
    const sx = w / FRAME
    const sy = h / FRAME
    ctx.drawImage(picture.source, 0, 0, w, h)
    // Highlights under the words.
    ctx.globalCompositeOperation = 'multiply'
    for (const mark of marks) {
      if (mark.type !== 'HIGHLIGHT') continue
      ctx.fillStyle = colourOf(mark.colour).fill
      for (const [x, y, rw, rh] of mark.rects ?? []) ctx.fillRect(x * sx, y * sy, rw * sx, rh * sy)
    }
    ctx.globalCompositeOperation = 'source-over'
    // Drawings over them, their width in the frame's unit across the page.
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const mark of marks) {
      if (mark.type !== 'INK') continue
      ctx.strokeStyle = colourOf(mark.colour).ink
      for (const stroke of mark.strokes ?? []) {
        ctx.lineWidth = stroke.width * sx
        strokeOn(ctx, stroke.points, sx, sy)
      }
    }
    // Each note's number, in a circle of its colour.
    const radius = Math.max(8, Math.round(w / 70))
    ctx.font = `bold ${String(Math.round(radius * 1.1))}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const mark of marks) {
      const n = numbers.get(mark.id)
      const at = numberAt(mark)
      if (n === undefined || !at) continue
      const { fill, ink } = colourOf(mark.colour)
      const cx = Math.min(Math.max(at[0] * sx, radius), w - radius)
      const cy = Math.min(Math.max(at[1] * sy, radius), h - radius)
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.fillStyle = fill
      ctx.fill()
      ctx.lineWidth = Math.max(1.5, radius / 6)
      ctx.strokeStyle = ink
      ctx.stroke()
      ctx.fillStyle = '#111827'
      ctx.fillText(String(n), cx, cy)
    }
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

/**
 * The last printed page, "My notes": [head] (the book and its revision), then each line. Built as elements (never
 * as HTML), so a note's words are text only.
 */
export function notesPage(doc: Document, title: string, head: string, lines: readonly string[]): HTMLElement {
  const page = doc.createElement('section')
  page.className = 'book-print-notes'
  const meta = doc.createElement('p')
  meta.className = 'book-print-notes-head'
  meta.textContent = head
  const heading = doc.createElement('h1')
  heading.textContent = title
  const list = doc.createElement('ol')
  for (const line of lines) {
    const item = doc.createElement('li')
    item.dir = 'auto'
    item.textContent = line
    list.append(item)
  }
  page.append(meta, heading, list)
  return page
}
