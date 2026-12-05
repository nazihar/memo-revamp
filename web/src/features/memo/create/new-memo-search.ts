/** What `/memos/new` keeps in its address: the memo it follows up, by id (redesign E05 T10, design §10.2). */
export interface NewMemoSearch {
  followsUp?: string
}

/** A memo id (a UUID); anything else is dropped, so no words ever ride in the address. */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseNewMemoSearch(search: Record<string, unknown>): NewMemoSearch {
  const followsUp = search.followsUp
  return typeof followsUp === 'string' && ID.test(followsUp) ? { followsUp } : {}
}
