import { Link, useNavigate } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { PHONE_QUERY, usePhone } from '@/lib/use-media-query'
import { sbm } from './search-messages'

// The palette (Base UI Autocomplete in the kit's Dialog) loads when first wanted: pointing at the button, focusing it,
// or a shortcut. Only the button is on the page from the start (E03 design §5, §11).
const loadPalette = () => import('./SearchPalette')
const SearchPalette = lazy(loadPalette)

/** Apple keyboards say ⌘ (the Home board: `isMac ? '⌘K' : 'Ctrl K'`). */
function isApple(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent)
}

/** Keys typed in a field, the note editor or another text control stay there. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]') !== null)
  )
}

/** An open modal: the kit's dialogs and sheets are in the document only while open (ui/dialog). */
const MODAL_OPEN = '[data-slot="dialog"], [data-slot="alert-dialog"], [data-slot="sheet"]'

/** ⌘K or Ctrl K, and "/" (flow H1, as on many sites with search). */
function isShortcut(e: KeyboardEvent): boolean {
  if (e.altKey || e.shiftKey) return false
  if (e.key === '/') return !e.ctrlKey && !e.metaKey
  return e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)
}

/**
 * The top bar's search (E03 T3, research Q2): the "Search memos… ⌘K" button, which opens the search palette; on phones
 * a search icon that goes to the Search page (the Phone board). ⌘K, Ctrl K and "/" open the palette, or the Search page
 * on a phone, unless focus is in a field or the editor, or a modal is open. Escape closes it and focus comes back here.
 */
export function SearchButton() {
  const intl = useIntl()
  const navigate = useNavigate()
  const phone = usePhone()
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [wanted, setWanted] = useState(false)
  const [apple] = useState(isApple)

  const preload = useCallback(() => {
    void loadPalette()
  }, [])
  const show = useCallback(() => {
    setWanted(true)
    setOpen(true)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || !isShortcut(e) || isTyping(e.target)) return
      if (document.querySelector(MODAL_OPEN)) return
      e.preventDefault()
      if (window.matchMedia(PHONE_QUERY).matches) {
        void navigate({ to: '/search', search: {} })
        return
      }
      // Focus comes back to the button when the palette closes, wherever it was when the shortcut was pressed.
      button.current?.focus()
      show()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [navigate, show])

  const shortcut = intl.formatMessage(sbm.shortcut, { apple: String(apple) })
  return (
    <>
      {phone ? (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(sbm.label)}
            render={<Link to="/search" search={{}} />}
          >
            <Search aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <button
          ref={button}
          type="button"
          aria-haspopup="dialog"
          aria-keyshortcuts={apple ? 'Meta+K /' : 'Control+K /'}
          onPointerEnter={preload}
          onFocus={preload}
          onClick={show}
          className="flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border bg-background ps-2.5 pe-1.5 text-sm text-muted-foreground shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring touch:h-11"
        >
          <Search aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-start">{intl.formatMessage(sbm.button)}</span>
          <kbd
            aria-hidden="true"
            className="shrink-0 rounded border bg-muted px-1.5 font-mono text-[11px] leading-4 text-muted-foreground"
          >
            {shortcut}
          </kbd>
        </button>
      )}
      {wanted ? (
        <Suspense fallback={null}>
          <SearchPalette open={open} onOpenChange={setOpen} />
        </Suspense>
      ) : null}
    </>
  )
}
