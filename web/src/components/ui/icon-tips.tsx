// The icon-only buttons' tooltips (feature updates, item 9): one tooltip for the page, on whichever icon-only button is
// pointed at or has the keyboard's focus. It repeats the button's own name (ADR-0071: Base UI's tooltip is visual only),
// so nothing is added for screen readers. One listener in place of a tooltip around each button: the buttons stay as
// they are, and Base UI's tooltip loads the first time one is needed, not with the first page (NFR P5).
import { lazy, Suspense, useEffect, useState } from 'react'

const IconTip = lazy(() => import('./icon-tip'))

/** Rest on a button this long before its name shows; the keyboard's focus waits as long. */
const OPEN_MS = 400
/** The pointer may cross the gap to the tooltip, which stays while it is pointed at (WCAG 1.4.13). */
const CLOSE_MS = 120

/** The icon-only button at [target] that should show its name now. */
function buttonAt(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null
  const button = target.closest<HTMLElement>('[data-icon-tip]')
  // An open menu or popover says what the button is; a tooltip over it would only cover it.
  if (!button?.getAttribute('aria-label') || button.getAttribute('aria-expanded') === 'true') return null
  return button
}

/** Mounted once, beside the router's outlet. */
export function IconTips() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  useEffect(() => {
    let timer = 0
    // What the pointer or the focus is on; undefined once the tooltip was closed or is itself pointed at.
    let current: HTMLElement | null | undefined = null
    const go = (next: HTMLElement | null, wait: number) => {
      if (next === current) return
      current = next
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        setAnchor(next?.isConnected ? next : null)
      }, wait)
    }
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      if (event.target instanceof Element && event.target.closest('[data-icon-tip-popup]')) {
        // On the tooltip itself: keep it.
        window.clearTimeout(timer)
        current = undefined
        return
      }
      const button = buttonAt(event.target)
      go(button, button ? OPEN_MS : CLOSE_MS)
    }
    const focus = (event: FocusEvent) => {
      const button = buttonAt(event.target)
      go(button?.matches(':focus-visible') ? button : null, button ? OPEN_MS : CLOSE_MS)
    }
    const close = () => {
      window.clearTimeout(timer)
      current = undefined
      setAnchor(null)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') close()
    }
    document.addEventListener('pointerover', over)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', close)
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('scroll', close, { capture: true, passive: true })
    document.addEventListener('keydown', key, true)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointerover', over)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', close)
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('scroll', close, { capture: true })
      document.removeEventListener('keydown', key, true)
    }
  }, [])
  const label = anchor?.isConnected ? anchor.getAttribute('aria-label') : null
  if (!anchor || !label) return null
  return (
    <Suspense fallback={null}>
      <IconTip anchor={anchor} label={label} />
    </Suspense>
  )
}
