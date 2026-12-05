import { useEffect, useEffectEvent, useState } from 'react'
import { PREFERENCE_KEYS, readPreference, removePreference, writePreference } from '@/lib/preferences'
import { useMediaQuery, WIDE_QUERY } from '@/lib/use-media-query'

/**
 * The Reading pane switch (redesign E04 design §7): off by default, remembered per browser as `memo.readingPane`
 * ("on"; nothing when off). [shown] is whether the pane is in use: only at 1400 px and wider; narrower windows and
 * phones open a memo as its page whatever the switch says.
 */
export function useReadingPane(): { wide: boolean; on: boolean; shown: boolean; choose: (on: boolean) => void } {
  const wide = useMediaQuery(WIDE_QUERY)
  const [on, setOn] = useState(() => readPreference(PREFERENCE_KEYS.readingPane) === 'on')
  const choose = (next: boolean) => {
    setOn(next)
    if (next) writePreference(PREFERENCE_KEYS.readingPane, 'on')
    else removePreference(PREFERENCE_KEYS.readingPane)
  }
  return { wide, on, shown: wide && on, choose }
}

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
 * The reading pane's keys (design §7): J and K move the selection down and up anywhere on the page; Enter opens the
 * selected memo's full page when nothing else has the focus (in the list, `PaneList` handles ↑, ↓ and Enter itself).
 * None of them act with a modifier key, while typing in a field or a menu, or under an open modal: the same guard as
 * the top bar's "/" (E03 T3) and the memo page's J and K (E05 T13).
 */
export function usePaneKeys({
  onNext,
  onPrevious,
  onOpen,
}: {
  onNext: () => void
  onPrevious: () => void
  onOpen: () => void
}) {
  const press = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (isTyping(e.target) || document.querySelector(MODAL_OPEN)) return
    const key = e.key.toLowerCase()
    if (key === 'j') onNext()
    else if (key === 'k') onPrevious()
    else if (key === 'enter' && (e.target === document.body || e.target === document.documentElement)) onOpen()
    else return
    e.preventDefault()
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
