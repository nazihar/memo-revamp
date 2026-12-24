import { useCallback, useSyncExternalStore } from 'react'

/** Below 640 px: the phone layouts (Rules §6: lists, not tables; NOTES: 25 rows per batch). Tailwind's `sm` is 640. */
export const PHONE_QUERY = '(max-width: 639.98px)'

/** Whether [query] matches now; follows the window as it changes. False where there is no `matchMedia`. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => undefined
      const media = window.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => {
        media.removeEventListener('change', onChange)
      }
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => false,
  )
}

/** Whether the window is phone-sized (below 640 px). */
export function usePhone(): boolean {
  return useMediaQuery(PHONE_QUERY)
}

/** Below 860 px the sidebar is a drawer (Rules §5; the `shell` breakpoint in index.css is the same width). */
export const SHELL_DRAWER_QUERY = '(max-width: 859.98px)'

/** 1400 px and wider: room for My tasks' reading pane beside its 380 px list (redesign E04 design §7). */
export const WIDE_QUERY = '(min-width: 1400px)'

/**
 * Too narrow for the words of a viewer's buttons (feature updates, item 10): under 1,024 px, or under 1,180 px on a
 * touch screen, whose buttons are larger.
 */
export const VIEWER_NARROW_QUERY = '(max-width: 1023.98px), (pointer: coarse) and (max-width: 1179.98px)'

/** From 1280 px: the open agenda item has room beside the agenda (feature updates, item 30). Tailwind's `xl`. */
export const BESIDE_QUERY = '(min-width: 1280px)'
