import { useEffect, useRef } from 'react'

/**
 * The box around a field that is locked while the server checks (which takes the focus off it): once the check is over
 * the focus goes back to the field, so a refused code can be typed again at once.
 */
export function useRefocus(busy: boolean) {
  const box = useRef<HTMLDivElement>(null)
  const wasBusy = useRef(false)
  useEffect(() => {
    if (wasBusy.current && !busy && box.current && !box.current.contains(document.activeElement)) {
      box.current.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus()
    }
    wasBusy.current = busy
  }, [busy])
  return box
}
