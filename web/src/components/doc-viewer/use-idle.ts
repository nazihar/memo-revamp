import { useEffect, useRef } from 'react'

/** What counts as using the viewer (design §4.2): a pointer, a key, the wheel, a touch, or scrolling the pages. */
const INPUT = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const

/**
 * Calls [onIdle] once no input has come for [minutes] while [active] (the book viewer's idle close, Phase 5 E03 T5,
 * design §4.2). The time is measured from the clock, not counted by a timer, so a tab hidden that long (where browsers
 * slow timers down) closes the book as soon as it is seen again, or as its timer next runs.
 */
export function useIdle(minutes: number, active: boolean, onIdle: () => void): void {
  const latest = useRef(onIdle)
  useEffect(() => {
    latest.current = onIdle
  })
  useEffect(() => {
    if (!active) return
    const limit = minutes * 60_000
    let last = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    let done = false
    const check = () => {
      if (done) return
      const left = last + limit - Date.now()
      if (left <= 0) {
        done = true
        latest.current()
        return
      }
      clearTimeout(timer)
      timer = setTimeout(check, left)
    }
    const touch = () => {
      last = Date.now()
    }
    for (const type of INPUT) document.addEventListener(type, touch, { capture: true, passive: true })
    document.addEventListener('visibilitychange', check)
    timer = setTimeout(check, limit)
    return () => {
      done = true
      clearTimeout(timer)
      for (const type of INPUT) document.removeEventListener(type, touch, { capture: true })
      document.removeEventListener('visibilitychange', check)
    }
  }, [minutes, active])
}
