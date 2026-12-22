/**
 * Per-browser UI preferences. Only these keys may ever be written to Web Storage — no tokens, no personal data
 * (AGENTS.md §2; verified by the e2e storage-hygiene check). Access is wrapped: storage can be unavailable.
 * - `readingPane`: the Inbox's reading pane switch, at 1400 px and wider (redesign E04 research R5, T13);
 * - `nextTask`: "Open my next task after this" in the decision dialogs (E04 R5; E05 builds the dialog);
 * - `editorNote`: the note on saving in the document editors, put away with "Got it" (2026-12-12);
 * - `sharedNotes`: "Show notes shared with me on the pages" in the board book's Notes panel (`hidden` when off; Phase 5
 *   E04 T6);
 * - `directorIntro`: the director mode intro card on Home, put away with "Got it" (`seen`; Phase 5 E08 T3).
 */
export const PREFERENCE_KEYS = {
  theme: 'memo.theme',
  locale: 'memo.locale',
  sidebar: 'memo.sidebar',
  readingPane: 'memo.readingPane',
  nextTask: 'memo.nextTask',
  editorNote: 'memo.editorNote',
  sharedNotes: 'memo.sharedNotes',
  directorIntro: 'memo.directorIntro',
} as const

type PreferenceKey = (typeof PREFERENCE_KEYS)[keyof typeof PREFERENCE_KEYS]

export function readPreference(key: PreferenceKey): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writePreference(key: PreferenceKey, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Storage unavailable: the preference lasts for this page only.
  }
}

export function removePreference(key: PreferenceKey): void {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Storage unavailable: nothing was kept.
  }
}
