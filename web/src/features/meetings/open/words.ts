import type { IntlShape } from 'react-intl'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import type { TermValues } from '@/features/terms/terms'
import { rm } from '../replies/messages'
import { meetingRefusal } from '../shared'
import { om } from './messages'

/** Whether the reader organises [m]. */
export const organises = (m: Pick<MeetingResponse, 'relation'>) => m.relation === 'ORGANISER'

/** "4 Jan": when something happened, on the reader's own clock. */
export const shortDay = (intl: IntlShape, at: string) => intl.formatDate(at, { day: 'numeric', month: 'short' })

/** "4 Jan 2027", on the meeting's clock. */
export const meetingDay = (intl: IntlShape, m: Pick<MeetingResponse, 'startsAt' | 'timeZone'>) =>
  intl.formatDate(m.startsAt, { day: 'numeric', month: 'short', year: 'numeric', timeZone: m.timeZone })

const REASONS = [
  'NOBODY_INVITED',
  'NOTHING_AGREED',
  'NOT_POSSIBLE',
  'NOT_INVITED',
  'PAPER_NOT_READABLE',
  'MEMO_WITHDRAWN',
] as const

/** A refused step of a meeting without a committee, in words. */
export function openRefusal(intl: IntlShape, terms: TermValues, problem: unknown): string {
  if (isProblem(problem)) {
    const code = problem.reason ?? problem.errors?.[0]?.code
    const known = REASONS.find((r) => r === code)
    if (code === 'RESEND_TOO_SOON') return intl.formatMessage(rm.RESEND_TOO_SOON)
    if (known) return intl.formatMessage(om[known])
  }
  return meetingRefusal(intl, terms, problem)
}
