import { createContext } from 'react'

/**
 * The open modal popup a menu is opened inside (redesign E02 T2; first needed with the native `<dialog>`, Phase 4 E03 T9:
 * the paper actions of the agenda builder's item sheet). Menus opened inside a Dialog, Sheet or bottom sheet portal into
 * it rather than into the document body, so they stay inside the modal: above it, inside its focus trap, and outside the
 * part of the page Base UI hides from assistive technology.
 */
export const ModalLayer = createContext<HTMLElement | null>(null)

/**
 * Whether focus is nowhere a person put it: on the body, on an element no longer in the page, or on an open modal's
 * popup itself. Base UI moves focus to the popup when the focused control inside it is removed (a row the action
 * deleted), where the native `<dialog>` left it on the body; a page that puts focus somewhere sensible once a row has
 * gone checks this rather than `document.body` alone.
 */
export function focusLost(): boolean {
  const active = document.activeElement
  if (!active || active === document.body || !active.isConnected) return true
  return active.matches('[data-slot="dialog"], [data-slot="alert-dialog"], [data-slot="sheet"]')
}
