/** The viewer's zoom: the page's width fits the window (the default), or a fixed scale (1 is 100 %). */
export type Zoom = 'fit' | number

/** The steps − and + move through, 50 % to 300 % (research R7). */
export const ZOOMS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const
export const ZOOM_MIN = ZOOMS[0]
export const ZOOM_MAX = ZOOMS[ZOOMS.length - 1] ?? 3

/** The next step above [scale] (from Fit width too, whatever it came to), or the largest. */
export function zoomIn(scale: number): number {
  return ZOOMS.find((step) => step > scale + 0.005) ?? ZOOM_MAX
}

/** The next step below [scale], or the smallest. */
export function zoomOut(scale: number): number {
  return [...ZOOMS].reverse().find((step) => step < scale - 0.005) ?? ZOOM_MIN
}
