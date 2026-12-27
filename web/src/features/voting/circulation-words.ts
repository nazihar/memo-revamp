import type { MeetingResponse } from '@/api/generated/types.gen'

/** A circulation's name: its number once it has one, else its title, else its committee. */
export function circulationName(m: Pick<MeetingResponse, 'label' | 'title' | 'forumName'>): string {
  return m.label ?? m.title ?? m.forumName ?? ''
}
