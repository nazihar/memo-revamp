import { useSyncExternalStore } from 'react'

/** The phone layout (Rules §5: below 640 px), the width the `touch:` variant and Tailwind's `sm` start at (index.css). */
export const PHONE_QUERY = '(width < 40rem)'

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', onChange)
  return () => {
    query.removeEventListener('change', onChange)
  }
}

/**
 * Whether the window is phone-sized now; follows resizes and rotation. Dialogs and row menus open as bottom sheets on
 * phones (Rules §6, redesign E02 T2).
 */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  )
}
