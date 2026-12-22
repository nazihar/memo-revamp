import type { BookLineResponse, BookSearchResponse } from '@/api/generated/types.gen'
import type { OutlineEntry } from './DocOutline'

/**
 * The rules behind the book viewer's Search, Print and Download (Phase 5 E03 T6, boards B3 and B4, design §4.4): what
 * the reader's search holds, which pages a print covers, and the print-only container the pages are drawn into.
 */

// ----------------------------------------------------------------------------------------------------------- search

/** What the reader's search holds while the viewer is open (kept when the panel closes, cleared with a new copy). */
export interface BookSearch {
  /** The words in the field. */
  q: string
  /** The words last searched for, and what the server answered. */
  asked?: string | undefined
  result?: BookSearchResponse | undefined
  /** The result chosen last (its index in the hits). */
  chosen?: number | undefined
  busy?: boolean | undefined
  error?: 'length' | 'tooMany' | 'failed' | undefined
}

export const NO_SEARCH: BookSearch = { q: '' }

/** The words to mark on the pages: those of a search that found something. */
export function markable(search: BookSearch): string | undefined {
  return search.asked && search.result?.hits?.length ? search.asked : undefined
}

// ------------------------------------------------------------------------------------------------------------ print

/** The pages one print may cover (`log/plan.md` Q3; the server refuses more with 422 `PAGE_RANGE`). */
export const MAX_PRINT_PAGES = 300

/** The agenda item whose pages hold [page], for "This item": its number, title and pages. */
export interface ItemPages {
  number: string
  title?: string | undefined
  from: number
  to: number
}

/** The bookmark title of item [number] ("5. Credit line renewal for Meghna Agro"), without its number. */
function titleOf(entries: readonly OutlineEntry[], number: string): string | undefined {
  const prefix = `${number}. `
  for (const entry of entries) {
    if (entry.title.startsWith(prefix)) return entry.title.slice(prefix.length).trim() || undefined
    const inner = titleOf(entry.items, number)
    if (inner) return inner
  }
  return undefined
}

/**
 * The item in view at [page], from the copy's items map: the line with pages whose range holds the page (the one that
 * starts last when lines nest), titled from the copy's bookmarks. None on the cover, the contents or a section page.
 */
export function itemAt(
  items: readonly BookLineResponse[],
  page: number,
  entries: readonly OutlineEntry[] = [],
): ItemPages | undefined {
  let found: ItemPages | undefined
  for (const line of items) {
    const first = line.firstPage ?? 0
    const pages = line.pages ?? 0
    if (!line.number || first < 1 || pages < 1) continue
    const last = first + pages - 1
    if (page < first || page > last) continue
    if (!found || first > found.from) found = { number: line.number, from: first, to: last }
  }
  if (found) found.title = titleOf(entries, found.number)
  return found
}

/** What to print: the item in view, pages from–to, or the whole book (offered only up to [MAX_PRINT_PAGES] pages). */
export type PrintChoice = 'item' | 'pages' | 'whole'

/** Whether pages [from]–[to] may be printed from a copy of [pages] pages: within it, in order, at most 300. */
export function rangeOk(from: number, to: number, pages: number): boolean {
  return (
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= 1 &&
    to <= pages &&
    from <= to &&
    to - from + 1 <= MAX_PRINT_PAGES
  )
}

/** The pages [choice] covers, or undefined when they may not be printed (the dialog says why). */
export function rangeOf(
  choice: PrintChoice,
  given: { item?: ItemPages | undefined; from: number; to: number; pages: number },
): { from: number; to: number } | undefined {
  const range =
    choice === 'item'
      ? given.item && { from: given.item.from, to: given.item.to }
      : choice === 'whole'
        ? { from: 1, to: given.pages }
        : { from: given.from, to: given.to }
  return range && rangeOk(range.from, range.to, given.pages) ? range : undefined
}

/** On `<html>` while the book viewer is open: the browser's own print shows a sentence, never the pages. */
export const BOOK_OPEN = 'book-open'
/** On `<html>` while the viewer's Print has its pages ready: the print shows them, and nothing else. */
export const BOOK_PRINTING = 'book-printing'

/**
 * Draws pages [from]–[to] with [draw] (JPEG `data:` URLs) into [out], the print-only container, telling [onDone] how
 * many are ready. Stops (and empties it) once [signal] aborts; a page that cannot be drawn throws, also emptied.
 */
export async function preparePages(
  out: HTMLElement,
  draw: (page: number) => Promise<string>,
  range: { from: number; to: number },
  signal: AbortSignal,
  onDone: (done: number) => void,
): Promise<boolean> {
  emptyPrint(out)
  const stopped = () => signal.aborted
  try {
    for (let page = range.from; page <= range.to; page += 1) {
      if (stopped()) break
      const url = await draw(page)
      if (stopped()) break
      const image = out.ownerDocument.createElement('img')
      image.alt = ''
      image.src = url
      // Decoded before the print dialog opens, so no page prints blank.
      if (typeof image.decode === 'function') await image.decode().catch(() => undefined)
      out.append(image)
      onDone(page - range.from + 1)
    }
  } catch (error) {
    emptyPrint(out)
    throw error
  }
  if (stopped()) {
    emptyPrint(out)
    return false
  }
  return true
}

/** Removes the drawn pages: nothing of the book stays in the page after printing (design §1.3). */
export function emptyPrint(out: HTMLElement | null | undefined): void {
  out?.replaceChildren()
  out?.ownerDocument.documentElement.classList.remove(BOOK_PRINTING)
}

// --------------------------------------------------------------------------------------------------------- download

/** The copy's download (E03 T4): an attachment the server records before it streams. */
export function downloadUrl(meetingId: string, copyId: string): string {
  return `/api/v1/meetings/${encodeURIComponent(meetingId)}/book/copies/${encodeURIComponent(copyId)}/download`
}

/** The downloaded file's name, as the server gives it: no title or name in it (owner's answer 9). */
export function downloadName(revision: number): string {
  return `board-book-revision-${String(revision)}.pdf`
}
