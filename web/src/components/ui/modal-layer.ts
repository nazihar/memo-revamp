import { createContext } from 'react'

/**
 * The open modal popup a menu is opened inside (redesign E02 T2; first needed with the native `<dialog>`, Phase 4 E03 T9:
 * the paper actions of the agenda builder's item sheet). Menus opened inside a Dialog, Sheet or bottom sheet portal into
 * it rather than into the document body, so they stay inside the modal: above it, inside its focus trap, and outside the
 * part of the page Base UI hides from assistive technology.
 */
export const ModalLayer = createContext<HTMLElement | null>(null)
