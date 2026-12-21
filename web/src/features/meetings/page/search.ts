/** The meeting page's tabs, for the officers and the committee's chair or vice-chair. */
export const MEETING_TABS = ['agenda', 'attendance', 'decisions', 'replies', 'declarations'] as const
export type MeetingTab = (typeof MEETING_TABS)[number]

/**
 * The book viewer's panels the address may open (Phase 5 E03 T5): "See what changed" opens What changed; E03 T6 adds
 * Search (never with words: those travel only in the search's POST body); E04 T5 adds Notes.
 */
export const BOOK_PANELS = ['bookmarks', 'changes', 'info', 'search', 'notes'] as const
export type BookPanelName = (typeof BOOK_PANELS)[number]

/** The reader's current copy, whichever it is when the viewer opens (`?copy=mine`, the notice's link). */
export const MY_COPY = 'mine'

/**
 * What the meeting page's address carries: the revision being read and the paper open in the viewer (flow P), the
 * board book open in the viewer (`book`, a book's id: the book without a reader's name), the reader's own copy
 * (`copy`: `mine` for their current copy, or a copy's id for an earlier version; Phase 5 E03 T5) or someone's book
 * (`as`, the person's id; Phase 5 E01 T5), and the tab chosen when it is not the one the page opens on, so a reload,
 * Back and a change of language keep it. With `copy`, the place the book opens at (`item`, an agenda item's id, or
 * `page`) and a panel open beside the pages (`panel`).
 */
export interface MeetingSearch {
  paper?: string
  revision?: number
  book?: string
  copy?: string
  item?: string
  page?: number
  panel?: BookPanelName
  as?: string
  tab?: MeetingTab
  /** The full app's frame for a page that opts in to director mode (E08 T5: a chair's Open in the full app). */
  frame?: 'full'
}

/** An id the address may carry: the server checks it anyway. */
const ID = /^[0-9A-Za-z-]{1,64}$/

/** A positive whole number the address carries as text or as a number. */
function positive(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : undefined
}

/**
 * `?paper=`, `?revision=`, one of `?book=`, `?copy=` (with `?item=` or else `?page=`, and `?panel=`) and `?as=`, and
 * `?tab=` as the page reads them; anything else is dropped (the server checks the paper, the book and the copy anyway).
 */
export function meetingSearch(search: Record<string, unknown>): MeetingSearch {
  const found: MeetingSearch = {}
  if (typeof search.paper === 'string' && ID.test(search.paper)) found.paper = search.paper
  if (typeof search.book === 'string' && ID.test(search.book)) found.book = search.book
  else if (typeof search.copy === 'string' && ID.test(search.copy)) {
    found.copy = search.copy
    const page = positive(search.page)
    if (typeof search.item === 'string' && ID.test(search.item)) found.item = search.item
    else if (page !== undefined) found.page = page
    const panel = BOOK_PANELS.find((p) => p === search.panel)
    if (panel) found.panel = panel
  } else if (typeof search.as === 'string' && ID.test(search.as)) found.as = search.as
  const revision = positive(search.revision)
  if (revision !== undefined) found.revision = revision
  const tab = MEETING_TABS.find((t) => t === search.tab)
  if (tab) found.tab = tab
  if (search.frame === 'full') found.frame = 'full'
  return found
}

/** [search] with the tab [tab], or with none (the tab the page opens on). */
export function withTab(search: MeetingSearch, tab: MeetingTab | undefined): MeetingSearch {
  const { paper, revision, frame } = search
  return {
    ...(paper === undefined ? {} : { paper }),
    ...(revision === undefined ? {} : { revision }),
    ...(tab === undefined ? {} : { tab }),
    ...(frame === undefined ? {} : { frame }),
  }
}

/** The tab part of [search] (and the frame asked for), kept by the addresses that change the paper or the revision. */
export function keepTab(search: MeetingSearch): Pick<MeetingSearch, 'tab' | 'frame'> {
  return {
    ...(search.tab === undefined ? {} : { tab: search.tab }),
    ...(search.frame === undefined ? {} : { frame: search.frame }),
  }
}
