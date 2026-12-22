import type { AgendaDraftResponse, MeetingGuestResponse, MemberResponse } from '@/api/generated/types.gen'
import type { Person } from './useAgenda'

/**
 * The meeting's audience by name (the agenda builder's restrictions, presenters and Preview as; the meeting page's "See
 * someone's book", Phase 5 E01 T5): the committee's members in office, the guests, and the people attending an item.
 */
export function audienceOf(
  members: readonly MemberResponse[] | undefined,
  guests: readonly MeetingGuestResponse[],
  sections: AgendaDraftResponse['sections'] | undefined,
): Person[] {
  const people = new Map<string, Person>()
  for (const m of members ?? []) {
    if (m.person && m.state === 'IN_OFFICE') people.set(m.person.id, { id: m.person.id, name: m.person.name })
  }
  for (const g of guests) people.set(g.userId, { id: g.userId, name: g.name })
  for (const s of sections ?? []) {
    for (const i of s.items.flatMap((x) => [x, ...x.subItems])) {
      for (const a of i.attendees) people.set(a.id, a)
    }
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name))
}
