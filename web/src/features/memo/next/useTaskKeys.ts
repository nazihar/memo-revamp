import { useEffect, useEffectEvent } from 'react'

/** Keys typed in a field, the note editor, a list box or a menu stay there. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest(
        'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="listbox"], [role="menu"]',
      ) !== null)
  )
}

/** An open modal: the kit's dialogs and sheets are in the document only while open (ui/dialog). */
const MODAL_OPEN = '[data-slot="dialog"], [data-slot="alert-dialog"], [data-slot="sheet"]'

/**
 * J opens the next task and K the previous one (design §8, as in mail apps), only with no modifier key, outside text
 * fields and menus, and with no modal open: the same guard as the top bar's "/" (E03) and E04's reading pane. A key
 * with nothing to open does nothing.
 */
export function useTaskKeys({
  onNext,
  onPrevious,
}: {
  onNext?: (() => void) | undefined
  onPrevious?: (() => void) | undefined
}) {
  const press = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const key = e.key.toLowerCase()
    if (key !== 'j' && key !== 'k') return
    if (isTyping(e.target) || document.querySelector(MODAL_OPEN)) return
    const go = key === 'j' ? onNext : onPrevious
    if (!go) return
    e.preventDefault()
    go()
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      press(e)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [])
}
