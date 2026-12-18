// The address of My meetings (`/me/meetings`): apart from the page, so the route reads it without the page's code.

/** The page's two tabs: the meetings still to come or under way, and those of the last 30 days. */
export type MyMeetingsTab = 'coming' | 'past'

/** What the address holds: the tab (Coming up without it), a committee, and "Waiting for your reply" (Coming up). */
export interface MyMeetingsSearch {
  tab?: 'past'
  committee?: string
  waiting?: true
}

/** Reads the query string: anything else is left out. */
export function parseMyMeetingsSearch(search: Record<string, unknown>): MyMeetingsSearch {
  const out: MyMeetingsSearch = {}
  if (search.tab === 'past') out.tab = 'past'
  if (typeof search.committee === 'string' && search.committee) out.committee = search.committee
  if (search.waiting === true || search.waiting === 'true' || search.waiting === 1) out.waiting = true
  return out
}
