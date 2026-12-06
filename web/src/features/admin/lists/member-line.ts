import type { IntlShape } from 'react-intl'
import { memberMessages as m, memberValues as mv } from './lists-messages'

export interface Member {
  kind: 'person' | 'position'
  id: string
  name: string
  /** Who holds the position now (positions). */
  holder?: string | null
  /** The person's job title: the title of the position they hold today (people). */
  title?: string | null
  /** The position has nobody in it; known only when the viewer may read the directory. */
  vacant?: boolean
  /** The picker's line for a member added in this dialog ("Credit · Nusrat Jahan"), until it is saved. */
  note?: string | undefined
}

/** The member's second line: "Position · Nusrat Jahan holds it now", "Position · Vacant", "Person · Auditor". */
export function memberLine(intl: IntlShape, member: Member): string {
  if (member.kind === 'position') {
    if (member.holder) return intl.formatMessage(mv.position, { holder: member.holder })
    const kind = intl.formatMessage(m.position)
    if (member.vacant) return `${kind} · ${intl.formatMessage(m.vacant)}`
    return member.note ? `${kind} · ${member.note}` : kind
  }
  if (member.title) return intl.formatMessage(mv.person, { title: member.title })
  const kind = intl.formatMessage(m.person)
  return member.note ? `${kind} · ${member.note}` : kind
}
