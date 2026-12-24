import type { MemoSignatureView, SignaturePlaceRequest } from '@/api/generated/types.gen'

/** A place on the page: its page from 0, and the block's top left corner as shares of the page. */
export interface Place {
  page: number
  x: number
  y: number
}
export type Places = ReadonlyMap<string, Place>

/** The block's size in points, as the final PDF draws it (`SignatureArt.kt`). */
const BLOCK = { width: 170, height: 80 }

/** [place] moved as little as needed for the whole block to be on its page, whose size is in points. */
export function inside(place: Place, size: { width: number; height: number }): Place {
  const most = (block: number, page: number) => Math.max(0, 1 - block / page)
  return {
    page: place.page,
    x: Math.min(Math.max(place.x, 0), most(BLOCK.width, size.width)),
    y: Math.min(Math.max(place.y, 0), most(BLOCK.height, size.height)),
  }
}

/** The place of a block whose signing line is where the pointer is. */
export function under(at: Place, size: { width: number; height: number }): Place {
  return inside({ page: at.page, x: at.x - BLOCK.width / 2 / size.width, y: at.y - 20 / size.height }, size)
}

const STEP = 0.01
const STRIDE = 0.05

/** Where an arrow key moves a place; undefined for any other key. */
export function keyMove(key: string, shift: boolean): { x: number; y: number } | undefined {
  const by = shift ? STRIDE : STEP
  switch (key) {
    case 'ArrowLeft':
      return { x: -by, y: 0 }
    case 'ArrowRight':
      return { x: by, y: 0 }
    case 'ArrowUp':
      return { x: 0, y: -by }
    case 'ArrowDown':
      return { x: 0, y: by }
    default:
      return undefined
  }
}

/** The places the author chose; the template's own are not among them, so they stay with the template. */
export function chosenPlaces(signatures: readonly MemoSignatureView[]): Places {
  return new Map(
    signatures.flatMap((s) => (s.chosen && s.spot ? [[s.slot, { page: s.spot.page, x: s.spot.x, y: s.spot.y }]] : [])),
  )
}

export function placesRequest(places: Places): SignaturePlaceRequest[] {
  return [...places].map(([slot, p]) => ({ slot, ...p }))
}

/** The next signature without a place after [slot], in the route's order, then from its start. */
export function nextUnplaced(
  signatures: readonly MemoSignatureView[],
  placed: (slot: string) => boolean,
  slot: string | undefined,
): string | undefined {
  const from = signatures.findIndex((s) => s.slot === slot) + 1
  return [...signatures.slice(from), ...signatures.slice(0, from)].find((s) => s.slot !== slot && !placed(s.slot))?.slot
}
