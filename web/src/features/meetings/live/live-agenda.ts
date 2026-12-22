import { createContext, useContext } from 'react'
import type { IntlShape } from 'react-intl'
import type { ItemProgressResponse, MemberAgendaResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { itemTitle } from '../page/words'

/** An item the meeting can be moved to: the published agenda's items in order, sub-items after theirs, no breaks. */
export interface LiveItem {
  id: string
  /** "6", or the title when the item has no number ("item {ref}"). */
  ref: string
  title: string
}

/** The live meeting as the agenda's parts read it (Phase 5 E07 T6, board B8). */
export interface LiveAgenda {
  meetingId: string
  timeZone: string
  items: LiveItem[]
  /** The item in progress, from the register (`seq` is the next move's `If-Match`); null before the first move. */
  current: ItemProgressResponse | null
  /** The viewer moves the meeting on: a secretary, `forums.manage`, or the chair (or vice-chair) presiding, present. */
  presenter: boolean
  /** A presenter by a chair's seat (the server's `presentingAs`): the chair ("You chair this meeting…") or a vice-chair presiding. */
  chairing: 'CHAIR' | 'VICE_CHAIR' | null
  /**
   * The viewer would preside but is recused from the item in progress, so does not preside over it (the server's rule:
   * the next seat does); they preside again once the meeting moves on.
   */
  presidingRecused: boolean
  /** The move in [current] is the viewer's own (made from this page). */
  movedHere: boolean
  busy: boolean
  /** The viewer's last move was refused because someone else moved first (409 `PROGRESS_MOVED`). */
  stale: boolean
  /** Why the last move was refused otherwise, in words. */
  refusal: string | undefined
  /** Moves the meeting to [itemId]; answers whether the move was made (false when refused or already sending). */
  move: (itemId: string) => Promise<boolean>
  /** Members follow the meeting (on by default): the page goes to each new item until they scroll or open a paper. */
  following: boolean
  setFollowing: (on: boolean) => void
  /** "Go to it": the page goes to the item in progress and follows again. */
  goToCurrent: () => void
}

export const LiveAgendaContext = createContext<LiveAgenda | undefined>(undefined)

/** The live meeting, inside [LiveMeetingProvider] while a meeting runs; undefined elsewhere (a preview, a held meeting). */
export function useLiveAgenda(): LiveAgenda | undefined {
  return useContext(LiveAgendaContext)
}

/** The published agenda's items a meeting can be in, in order. */
export function liveItems(intl: IntlShape, agenda: MemberAgendaResponse): LiveItem[] {
  const out: LiveItem[] = []
  const add = (item: MemberItemResponse) => {
    if (item.kind !== 'BREAK') {
      const title = itemTitle(intl, item)
      out.push({ id: item.id, ref: item.number ?? title, title })
    }
    item.subItems.forEach(add)
  }
  for (const section of agenda.sections) section.items.forEach(add)
  return out
}

/** Where an agenda item is on the page, for following it. */
export function itemElement(itemId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-agenda-item="${CSS.escape(itemId)}"]`)
}

/** Takes the page to [itemId]'s card (smoothly unless reduced motion is asked for); answers the card. */
export function scrollToItem(itemId: string): HTMLElement | null {
  const element = itemElement(itemId)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // Not in jsdom; and some browsers' elements in print previews.
  if (typeof element?.scrollIntoView === 'function') {
    element.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
  }
  return element
}
