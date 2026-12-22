import { useEffect } from 'react'

/** The viewer's zoom: the page's width fits the window (the default), or a fixed scale (1 is 100 %). */
export type Zoom = 'fit' | number

/** The steps − and + move through, 50 % to 400 % (research R7; 400 % since E04 T5, where marks must hold at it). */
export const ZOOMS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4] as const
export const ZOOM_MIN = ZOOMS[0]
export const ZOOM_MAX = ZOOMS[ZOOMS.length - 1] ?? 4

/** The next step above [scale] (from Fit width too, whatever it came to), or the largest. */
export function zoomIn(scale: number): number {
  return ZOOMS.find((step) => step > scale + 0.005) ?? ZOOM_MAX
}

/** The next step below [scale], or the smallest. */
export function zoomOut(scale: number): number {
  return [...ZOOMS].reverse().find((step) => step < scale - 0.005) ?? ZOOM_MIN
}

/**
 * The zoom keys anywhere in a viewer (a modal: the focus cannot be elsewhere while it is open): + and − step, 0 fits.
 * In the capture phase: the dialog's focus handling stops some keys on their way up. Not while [covered] says a dialog
 * over the viewer has the keys.
 */
export function useZoomKeys(scale: number, setZoom: (zoom: Zoom) => void, covered?: () => boolean): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (typing(event.target) || covered?.()) return
      if (event.key === '+' || event.key === '=') setZoom(zoomIn(scale))
      else if (event.key === '-' || event.key === '−') setZoom(zoomOut(scale))
      else if (event.key === '0') setZoom('fit')
      else return
      event.preventDefault()
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
    }
  }, [scale, setZoom, covered])
}

/** Whether a key went to a field that uses it (the search, a page number): the viewer's keys leave it alone. */
export function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}
