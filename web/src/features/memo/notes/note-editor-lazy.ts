import { lazy } from 'react'

/** The note editor's code (Tiptap, its own chunk), fetched once: by the memo page ahead of time, or by the editor. */
export const loadNoteEditor = () => import('./NoteEditor')

/**
 * The note editor, loaded on first use (`RemarkField`, `WriteNoteDialog`). The memo page fetches its code when it opens
 * (E10 T1), so a dialog that opens later shows the editor at once instead of its frame: in WebKit the code arrived
 * about 300 ms after the dialog opened, and the swap under a click on the dialog's Submit lost the click (nightly,
 * `inbox.spec` Watching at 390 px).
 */
export const NoteEditor = lazy(loadNoteEditor)
