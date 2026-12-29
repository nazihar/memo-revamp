import type { Box } from './ink'

/**
 * Finding a signature in a photo or scan: the paper is taken away, shadows with it, and of what is dark only the
 * signature counts, not specks, the table beside the paper or the paper's edge.
 */

/** Paper this much lighter than ink is taken away; between the two, a stroke's soft edge. */
const FAINT = 28
const SOLID = 90
const HALF = (FAINT + SOLID) / 2
/** Fewer dark points than this are no signature. */
export const LEAST_INK = 20

/** Dark points that touch each other. */
interface Blob {
  left: number
  top: number
  right: number
  bottom: number
  count: number
  /** How dark it is altogether, dark points counting for much more than grey ones. */
  weight: number
  darkness: number
  /** Points on the picture's own edge. */
  onEdge: number
}

/**
 * How light the paper is at each point, so a shadow over a part of it is taken for paper too. What is much darker than
 * the rest of the paper is not paper: the table, or a block full of ink.
 */
function paperAround(
  light: Uint8Array,
  width: number,
  height: number,
  paper: number,
): (x: number, y: number) => number {
  const size = Math.max(24, Math.ceil(Math.max(width, height) / 16))
  const across = Math.ceil(width / size)
  const down = Math.ceil(height / size)
  const blocks = new Float32Array(across * down)
  const histogram = new Uint32Array(256)
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across; column++) {
      histogram.fill(0)
      let count = 0
      for (let y = row * size; y < Math.min(height, (row + 1) * size); y++) {
        for (let x = column * size; x < Math.min(width, (column + 1) * size); x++) {
          const value = light[y * width + x] ?? 0
          histogram[value] = (histogram[value] ?? 0) + 1
          count++
        }
      }
      // Lighter than three quarters of the block, so strokes in it do not count.
      let value = 255
      for (let sum = histogram[255] ?? 0; value > 0 && sum < count / 4; sum += histogram[value] ?? 0) value--
      blocks[row * across + column] = value < paper * 0.6 ? paper : value
    }
  }
  // Between the middles of four blocks, so no block's border shows.
  const place = (at: number, last: number): [number, number, number] => {
    const middle = Math.min(last, Math.max(0, (at + 0.5) / size - 0.5))
    const before = Math.floor(middle)
    return [before, Math.min(last, before + 1), middle - before]
  }
  const columns = Array.from({ length: width }, (_, x) => place(x, across - 1))
  const rows = Array.from({ length: height }, (_, y) => place(y, down - 1))
  return (x, y) => {
    const [x0, x1, dx] = columns[x] ?? [0, 0, 0]
    const [y0, y1, dy] = rows[y] ?? [0, 0, 0]
    const at = (row: number, column: number) => blocks[row * across + column] ?? paper
    return (at(y0, x0) * (1 - dx) + at(y0, x1) * dx) * (1 - dy) + (at(y1, x0) * (1 - dx) + at(y1, x1) * dx) * dy
  }
}

/** The dark points of a picture ([darker] than its paper by [HALF] or more), by what touches. Empties [darker]. */
function blobsOf(darker: Uint8Array, width: number, height: number): Blob[] {
  const blobs: Blob[] = []
  const waiting: number[] = []
  for (let start = 0; start < darker.length; start++) {
    if ((darker[start] ?? 0) < HALF) continue
    const blob = { left: width, top: height, right: 0, bottom: 0, count: 0, weight: 0, darkness: 0, onEdge: 0 }
    const take = (at: number) => {
      const value = darker[at] ?? 0
      if (value < HALF) return
      darker[at] = 0
      waiting.push(at)
      blob.count++
      blob.darkness += value
      blob.weight += value * value
    }
    take(start)
    for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
      const x = at % width
      const y = (at - x) / width
      blob.left = Math.min(blob.left, x)
      blob.right = Math.max(blob.right, x)
      blob.top = Math.min(blob.top, y)
      blob.bottom = Math.max(blob.bottom, y)
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) blob.onEdge++
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) take(ny * width + nx)
      }
    }
    blob.darkness /= blob.count
    blobs.push(blob)
  }
  return blobs
}

/** The table or a dark corner: it lies along the picture's edge, which a stroke cut off by the edge does not. */
function besidePaper(blob: Blob, width: number, height: number): boolean {
  const side = Math.max(width, height)
  const area = (blob.right - blob.left + 1) * (blob.bottom - blob.top + 1)
  return blob.onEdge > side * 0.1 && (blob.count > area * 0.35 || blob.onEdge > side)
}

/** The box around the signature among [all]: its heaviest part, the parts beside it, and the dots close to those. */
function signatureAmong(all: readonly Blob[], width: number, height: number): Box | undefined {
  const candidates = all.filter((blob) => !besidePaper(blob, width, height))
  const main = candidates.reduce<Blob | undefined>((a, b) => (a && a.weight >= b.weight ? a : b), undefined)
  if (!main) return undefined
  const extent = (b: Blob) => Math.max(b.right - b.left, b.bottom - b.top) + 1
  // Neither a speck of dust nor the soft edge of a shadow.
  const parts = candidates.filter(
    (b) => b !== main && b.count >= Math.max(6, main.count * 0.002) && b.darkness >= main.darkness * 0.5,
  )
  let { left, top, right, bottom, count } = main
  const height0 = Math.max(bottom - top + 1, (right - left + 1) / 4)
  const near = (b: Blob, sideways: number, upright: number) =>
    Math.max(b.left - right, left - b.right) <= sideways * height0 &&
    Math.max(b.top - bottom, top - b.bottom) <= upright * height0
  const add = (blobs: readonly Blob[]) => {
    for (const b of blobs) {
      left = Math.min(left, b.left)
      right = Math.max(right, b.right)
      top = Math.min(top, b.top)
      bottom = Math.max(bottom, b.bottom)
      count += b.count
    }
  }
  // Separate letters and an underline, one after the other.
  let large = parts.filter((b) => extent(b) >= height0 * 0.3)
  for (;;) {
    const beside = large.filter((b) => near(b, 1, 0.5))
    if (beside.length === 0) break
    add(beside)
    large = large.filter((b) => !beside.includes(b))
  }
  // Dots: only beside what is there, never from one to the next, or a printed text would come along.
  add(parts.filter((b) => extent(b) < height0 * 0.3 && near(b, 0.25, 0.25)))
  // Dust on an empty page is no signature either.
  const long = Math.max(right - left, bottom - top) + 1
  if (count < LEAST_INK || long < Math.max(width, height) * 0.03 || count > width * height * 0.4) return undefined
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

/**
 * Takes the paper away from [pixels] (RGBA, changed in place): what is as light as the paper becomes clear, ink stays with
 * soft edges. A picture that is already transparent keeps its own. Returns the box around the signature, undefined when
 * there is none, or when most of the picture is dark (a photo of something else).
 */
export function liftInk(pixels: Uint8ClampedArray, width: number, height: number): Box | undefined {
  const count = width * height
  const light = new Uint8Array(count)
  const histogram = new Uint32Array(256)
  let clear = 0
  for (let i = 0; i < count; i++) {
    const at = i * 4
    const alpha = (pixels[at + 3] ?? 0) / 255
    if (alpha < 0.05) clear++
    // As it would look on white paper.
    const value = Math.round(
      255 - alpha * (255 - (0.299 * (pixels[at] ?? 0) + 0.587 * (pixels[at + 1] ?? 0) + 0.114 * (pixels[at + 2] ?? 0))),
    )
    light[i] = value
    histogram[value] = (histogram[value] ?? 0) + 1
  }
  // The paper: the lightness most of the picture has (its median), so a grey photo works too.
  let paper = 255
  for (let sum = 0, v = 255; v >= 0; v--) {
    sum += histogram[v] ?? 0
    if (sum >= count / 2) {
      paper = v
      break
    }
  }
  if (paper < 90) return undefined
  const transparent = clear > count * 0.2
  const paperAt = transparent ? () => paper : paperAround(light, width, height, paper)
  // `light` holds how much darker than its paper each point is from here on.
  for (let i = 0; i < count; i++) {
    const x = i % width
    const darker = Math.max(0, paperAt(x, (i - x) / width) - (light[i] ?? 255))
    light[i] = darker
    if (!transparent) pixels[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (darker - FAINT) / (SOLID - FAINT))) * 255)
  }
  return signatureAmong(blobsOf(light, width, height), width, height)
}
