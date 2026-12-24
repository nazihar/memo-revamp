/**
 * Turning what a person drew or photographed into the small transparent PNG the server keeps (ADR-0084). All of it runs
 * in the browser: the photo itself never leaves the device.
 */

export interface Point {
  x: number
  y: number
}
export type Stroke = Point[]

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** The ink a drawn signature has, as blue as a pen's; the same on every theme, because the page under it is white. */
export const INK = '#1e3a8a'
/** The saved picture at most (the server takes up to 1600 × 800 and 512 KB). */
const MAX_WIDTH = 1200
const MAX_HEIGHT = 500
/** Around the ink, so a stroke's end is not cut. */
const MARGIN = 4
/** Paper this much lighter than ink is taken away. */
const FAINT = 28
const SOLID = 90

/** A picture that holds no signature (`noInk`), or no picture (`unreadable`). */
export class InkError extends Error {
  readonly reason: 'noInk' | 'unreadable'
  constructor(reason: 'noInk' | 'unreadable') {
    super(reason)
    this.reason = reason
  }
}

/** The box around [strokes], with their half width; undefined when nothing was drawn. */
export function strokesBox(strokes: readonly Stroke[], half: number): Box | undefined {
  const all = strokes.flat()
  if (all.length === 0) return undefined
  const xs = all.map((p) => p.x)
  const ys = all.map((p) => p.y)
  const left = Math.min(...xs) - half
  const top = Math.min(...ys) - half
  return { left, top, width: Math.max(...xs) + half - left, height: Math.max(...ys) + half - top }
}

/** More than a dot: a signature is at least this long in one direction. */
export function drawn(strokes: readonly Stroke[]): boolean {
  const box = strokesBox(strokes, 0)
  return box !== undefined && Math.max(box.width, box.height) >= 16
}

/** Draws [strokes] as smooth pen lines. */
export function paint(context: CanvasRenderingContext2D, strokes: readonly Stroke[], width: number) {
  context.strokeStyle = INK
  context.fillStyle = INK
  context.lineWidth = width
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const stroke of strokes) {
    const first = stroke[0]
    if (!first) continue
    context.beginPath()
    if (stroke.length < 3) {
      context.arc(first.x, first.y, width / 2, 0, Math.PI * 2)
      context.fill()
      context.beginPath()
    }
    context.moveTo(first.x, first.y)
    // Curves through the middle of each pair of points, so a fast hand does not leave corners.
    stroke.slice(1).forEach((p, i) => {
      const before = stroke[i] ?? first
      context.quadraticCurveTo(before.x, before.y, (before.x + p.x) / 2, (before.y + p.y) / 2)
    })
    const last = stroke[stroke.length - 1] ?? first
    context.lineTo(last.x, last.y)
    context.stroke()
  }
}

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new InkError('unreadable')
  return context
}

/** The drawn signature as a picture, cropped to its ink. */
export function drawnPicture(strokes: readonly Stroke[], width: number): HTMLCanvasElement {
  const box = strokesBox(strokes, width / 2)
  if (!box || !drawn(strokes)) throw new InkError('noInk')
  const scale = Math.min(4, (MAX_WIDTH - MARGIN * 2) / box.width, (MAX_HEIGHT - MARGIN * 2) / box.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(16, Math.ceil(box.width * scale) + MARGIN * 2)
  canvas.height = Math.max(16, Math.ceil(box.height * scale) + MARGIN * 2)
  const context = contextOf(canvas)
  context.translate(MARGIN, MARGIN)
  context.scale(scale, scale)
  context.translate(-box.left, -box.top)
  paint(context, strokes, width)
  return canvas
}

/**
 * Takes the paper away from [pixels] (RGBA, changed in place): what is as light as the paper becomes clear, ink stays with
 * soft edges. A picture that is already transparent keeps its own. Returns the box around the ink, undefined when there is
 * none, or when most of the picture is dark (a photo of something else).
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
  const transparent = clear > count * 0.2
  let left = width
  let top = height
  let right = -1
  let bottom = -1
  let ink = 0
  for (let i = 0; i < count; i++) {
    const at = i * 4
    const darker = paper - (light[i] ?? 255)
    const share = Math.min(1, Math.max(0, (darker - FAINT) / (SOLID - FAINT)))
    if (!transparent) pixels[at + 3] = Math.round(share * 255)
    if (share < 0.5) continue
    ink++
    const x = i % width
    const y = (i - x) / width
    if (x < left) left = x
    if (x > right) right = x
    if (y < top) top = y
    if (y > bottom) bottom = y
  }
  if (ink < 20 || ink > count * 0.4 || paper < 90) return undefined
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

/** The signature in a photo or scan: its paper taken away and cropped to the ink. */
export async function photographedPicture(file: Blob): Promise<HTMLCanvasElement> {
  let image: ImageBitmap
  try {
    image = await createImageBitmap(file)
  } catch {
    throw new InkError('unreadable')
  }
  try {
    const shrink = Math.min(1, 1600 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * shrink))
    canvas.height = Math.max(1, Math.round(image.height * shrink))
    const context = contextOf(canvas)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    const box = liftInk(pixels.data, canvas.width, canvas.height)
    if (!box) throw new InkError('noInk')
    context.putImageData(pixels, 0, 0)
    const scale = Math.min(1, (MAX_WIDTH - MARGIN * 2) / box.width, (MAX_HEIGHT - MARGIN * 2) / box.height)
    const result = document.createElement('canvas')
    result.width = Math.max(16, Math.ceil(box.width * scale) + MARGIN * 2)
    result.height = Math.max(16, Math.ceil(box.height * scale) + MARGIN * 2)
    contextOf(result).drawImage(
      canvas,
      box.left,
      box.top,
      box.width,
      box.height,
      MARGIN,
      MARGIN,
      box.width * scale,
      box.height * scale,
    )
    return result
  } finally {
    image.close()
  }
}

const KEPT = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'])

/** A PNG with its picture only: what a browser adds (its colour profile, the time) is left out, as the server asks. */
export function plainPng(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const parts = [bytes.subarray(0, 8)]
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let at = 8; at + 12 <= bytes.length;) {
    const end = at + 12 + view.getUint32(at)
    if (KEPT.has(String.fromCharCode(...bytes.subarray(at + 4, at + 8)))) parts.push(bytes.subarray(at, end))
    at = end
  }
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let to = 0
  for (const part of parts) {
    all.set(part, to)
    to += part.length
  }
  return all
}

/** [canvas] as the file that is sent. */
export async function pngOf(canvas: HTMLCanvasElement): Promise<File> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png')
  })
  if (!blob) throw new InkError('unreadable')
  return new File([plainPng(new Uint8Array(await blob.arrayBuffer()))], 'signature.png', { type: 'image/png' })
}
