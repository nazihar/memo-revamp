/**
 * Turning what a person drew or photographed into the small transparent PNG the server keeps (ADR-0084). All of it runs
 * in the browser: the photo itself never leaves the device.
 */

import { LEAST_INK, liftInk } from './find-ink'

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
/** A photo is read at most this large, so a signature that is a small part of it stays sharp. */
const MAX_PHOTO = 2400

/** A picture that holds no signature (`noInk`), a frame with nothing in it (`emptyFrame`), or no picture (`unreadable`). */
export class InkError extends Error {
  readonly reason: 'noInk' | 'emptyFrame' | 'unreadable'
  constructor(reason: 'noInk' | 'emptyFrame' | 'unreadable') {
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

/** What was found in a photo or scan: the whole picture without its paper, and the frame around the signature. */
export interface Found {
  picture: HTMLCanvasElement
  frame: Box
}

/** [box] with a little room around it, inside a picture of [width] by [height]. */
function roomy(box: Box, width: number, height: number): Box {
  const room = Math.max(MARGIN, Math.round(Math.max(box.width, box.height) * 0.02))
  const left = Math.max(0, box.left - room)
  const top = Math.max(0, box.top - room)
  return {
    left,
    top,
    width: Math.min(width, box.left + box.width + room) - left,
    height: Math.min(height, box.top + box.height + room) - top,
  }
}

/** The signature in a photo or scan: its paper taken away, and where the signature is. */
export async function photographedSignature(file: Blob): Promise<Found> {
  let image: ImageBitmap
  try {
    image = await createImageBitmap(file)
  } catch {
    throw new InkError('unreadable')
  }
  try {
    const shrink = Math.min(1, MAX_PHOTO / Math.max(image.width, image.height))
    const picture = document.createElement('canvas')
    picture.width = Math.max(1, Math.round(image.width * shrink))
    picture.height = Math.max(1, Math.round(image.height * shrink))
    const context = contextOf(picture)
    context.drawImage(image, 0, 0, picture.width, picture.height)
    const pixels = context.getImageData(0, 0, picture.width, picture.height)
    const box = liftInk(pixels.data, picture.width, picture.height)
    if (!box) throw new InkError('noInk')
    context.putImageData(pixels, 0, 0)
    return { picture, frame: roomy(box, picture.width, picture.height) }
  } finally {
    image.close()
  }
}

/** What is inside [frame] of [picture], as it is saved; refused when there is no ink in it. */
export function croppedPicture(picture: HTMLCanvasElement, frame: Box): HTMLCanvasElement {
  const { data } = contextOf(picture).getImageData(frame.left, frame.top, frame.width, frame.height)
  let ink = 0
  for (let at = 3; at < data.length; at += 4) if ((data[at] ?? 0) > 127) ink++
  if (ink < LEAST_INK) throw new InkError('emptyFrame')
  const scale = Math.min(1, (MAX_WIDTH - MARGIN * 2) / frame.width, (MAX_HEIGHT - MARGIN * 2) / frame.height)
  const width = frame.width * scale
  const height = frame.height * scale
  const result = document.createElement('canvas')
  result.width = Math.max(16, Math.ceil(width) + MARGIN * 2)
  result.height = Math.max(16, Math.ceil(height) + MARGIN * 2)
  contextOf(result).drawImage(picture, frame.left, frame.top, frame.width, frame.height, MARGIN, MARGIN, width, height)
  return result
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
