/** The longest words a list can be filtered by (the queries' `q`, 1–200). */
export const MAX_WORDS = 200

/**
 * A tab's filter words, from the fragment (`#q=Meghna`). The fragment is never sent to a server, so the words stay
 * out of access logs (AGENTS.md §3.4), while reload, back/forward and links still work.
 */
export function wordsOf(hash: string): string | undefined {
  const q = new URLSearchParams(hash.replace(/^#/, '')).get('q')?.trim().slice(0, MAX_WORDS).trim()
  return q === '' ? undefined : q
}

/** The fragment (without "#") that holds the words [q]; empty when there are none. */
export function wordsHash(q: string | undefined): string {
  const clean = q?.trim().slice(0, MAX_WORDS).trim()
  return clean ? `q=${encodeURIComponent(clean)}` : ''
}
