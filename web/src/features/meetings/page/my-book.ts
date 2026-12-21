import { useQuery } from '@tanstack/react-query'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { getMyBookOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { CopyDetailResponse, MyBookResponse } from '@/api/generated/types.gen'
import { keepTab, MY_COPY, type BookPanelName } from './search'

/**
 * The reader's own board book (Phase 5 E03 T5, design §4.1): the "Your board book" card on the meeting page, the book
 * viewer on their copy, and the way other pages open it at an item or a page (E07 follows the meeting with it, E08
 * opens it from director mode).
 */

/** While the viewer is open, `mine` is asked again this often, for a newer copy or a withdrawn one (design §4.1). */
export const ASK_MS = 60_000
/** While the reader's copy is being prepared, the viewer asks again this often (design §1.3). */
export const PREPARING_MS = 10_000

export type BookPolicy = Required<NonNullable<MyBookResponse['policy']>>

/** The policy when the server gives none, and its bounds (E03 design §1.1). */
export const DEFAULT_POLICY: BookPolicy = { members: 'PRINT', idleMinutes: 15 }
export const IDLE_MIN = 5
export const IDLE_MAX = 60

/** The meeting's book policy as the viewer applies it: the idle limit within 5–60 minutes. */
export function policyOf(mine: MyBookResponse | undefined): BookPolicy {
  const minutes = mine?.policy?.idleMinutes
  return {
    members: mine?.policy?.members ?? DEFAULT_POLICY.members,
    idleMinutes:
      minutes !== undefined && Number.isFinite(minutes)
        ? Math.min(Math.max(Math.round(minutes), IDLE_MIN), IDLE_MAX)
        : DEFAULT_POLICY.idleMinutes,
  }
}

/**
 * The caller's book of [meetingId] (`GET …/book/mine`): NONE, PREPARING or READY with their current copy, their
 * earlier versions and the policy. Asked again every [every] ms when given.
 */
export function useMyBook(
  meetingId: string,
  options: {
    enabled?: boolean
    every?: number | false | ((answer: MyBookResponse | undefined) => number | false)
  } = {},
) {
  const { enabled = true, every = false } = options
  return useQuery({
    ...getMyBookOptions({ path: { meetingId } }),
    enabled,
    refetchInterval: typeof every === 'function' ? (query) => every(query.state.data) : every,
    refetchIntervalInBackground: true,
  })
}

/** Whether [copyId] is still the caller's to read: their current copy, or an earlier version still served to them. */
export function served(mine: MyBookResponse, copyId: string): boolean {
  if (mine.state === 'READY' && mine.copy?.copyId === copyId) return true
  return (mine.versions ?? []).some((v) => v.copyId === copyId)
}

/** Where the viewer goes in a copy: an item's first page, or a page (clamped to the copy's pages). */
export interface BookPlace {
  item?: string
  page?: number
}

/**
 * The page [at] means in [copy]: an item's first page from the items map, or the page asked for within 1..pages.
 * An item the copy carries without papers opens at the contents (page 2, after the cover) with its number in
 * [noPapers], to say so; an item the copy does not carry (or not as this id) opens at page 1.
 */
export function placeOf(copy: CopyDetailResponse, at: BookPlace): { page: number; noPapers?: string } {
  const pages = Math.max(copy.pages ?? 1, 1)
  const clamp = (page: number) => Math.min(Math.max(Math.trunc(page), 1), pages)
  if (at.item) {
    const line = (copy.items ?? []).find((l) => l.itemId === at.item)
    if (!line) return { page: 1 }
    if (line.firstPage) return { page: clamp(line.firstPage) }
    return { page: clamp(2), noPapers: line.number ?? '' }
  }
  return { page: at.page ? clamp(at.page) : 1 }
}

/** The numbers of the items changed since the reader's previous version, in book order, each once. */
export function changedNumbers(copy: CopyDetailResponse | null | undefined): string[] {
  return [...new Set((copy?.changes?.items ?? []).map((i) => i.number).filter((n): n is string => Boolean(n)))]
}

/** Who opened the viewer from this page (so closing it goes back) rather than a link or a reload (closing replaces). */
let pushedHere = false

/** The open viewer, for [useBookViewer]'s `goToItem` (E07): one at a time, the meeting page's. */
let openViewer: { goToItem: (itemId: string) => void; goToPage: (page: number) => void } | undefined

/** Called by the viewer as it opens and closes: what `goToItem` and `goToPage` move while it is open. */
export function registerViewer(viewer: typeof openViewer): () => void {
  openViewer = viewer
  return () => {
    if (openViewer === viewer) openViewer = undefined
  }
}

/**
 * The reader's book viewer from anywhere on the meeting page (design §4.1, for E07 and E08):
 * - `open({item, page, panel, copy})` puts `?copy=mine` (or a copy's id) in the address, with the place and the panel;
 *   from the page it pushes the address, so Back closes the viewer; while it is open it replaces it (another version);
 * - `goToItem(itemId)` and `goToPage(page)` move the open viewer there, or open it there;
 * - `close()` goes back when this page opened it, else takes the book out of the address.
 */
export function useBookViewer() {
  const router = useRouter()
  const navigate = useNavigate({ from: '/meetings/$meetingId' })
  const search = useSearch({ from: '/_shell/_signedIn/meetings/$meetingId' })
  const open = (to: BookPlace & { copy?: string; panel?: BookPanelName } = {}) => {
    const replace = search.copy !== undefined
    if (!replace) pushedHere = true
    void navigate({
      search: {
        ...keepTab(search),
        copy: to.copy ?? MY_COPY,
        ...(to.item ? { item: to.item } : to.page ? { page: to.page } : {}),
        ...(to.panel ? { panel: to.panel } : {}),
      },
      replace,
    })
  }
  return {
    open,
    goToItem: (itemId: string) => {
      if (openViewer) openViewer.goToItem(itemId)
      else open({ item: itemId })
    },
    goToPage: (page: number) => {
      if (openViewer) openViewer.goToPage(page)
      else open({ page })
    },
    close: () => {
      if (pushedHere) {
        pushedHere = false
        router.history.back()
      } else {
        void navigate({ search: keepTab(search), replace: true })
      }
    },
  }
}

/** The address closed the viewer some other way (the browser's Back): the next close starts afresh. */
export function viewerGone(): void {
  pushedHere = false
}
