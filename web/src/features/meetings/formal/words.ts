import type { IntlShape } from 'react-intl'
import type { CommitteeTermsResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import type { Refusal } from '@/components/ui/form'
import type { TermValues } from '@/features/terms/terms'
import { meetingFieldProblems, onMeetingFields } from '../form'
import { meetingRefusal } from '../shared'
import { fm, fmt, fmv } from './messages'

const KNOWN = ['ALREADY_ASKED', 'ANSWERED', 'NOT_ASKED'] as const

/** A refused request or answer in words, on the form's own fields where it is about one. */
export function formalRefusal(intl: IntlShape, terms: TermValues, problem: unknown, otherDay = false): Refusal {
  if (isProblem(problem)) {
    const known = KNOWN.find((r) => r === problem.reason)
    if (known) return intl.formatMessage(fm[known])
    if (problem.reason === 'NO_SECRETARY') return { fields: { forumId: intl.formatMessage(fmt.noSecretary, terms) } }
    if (problem.errors?.some((e) => e.field === 'forumId')) {
      return { fields: { forumId: intl.formatMessage(fmt.gone, terms) } }
    }
    const fields = onMeetingFields(meetingFieldProblems(intl, terms, problem), otherDay)
    if (Object.keys(fields).length) return { fields }
  }
  return meetingRefusal(intl, terms, problem)
}

/** Why items stay behind, a sentence each. */
export const staysBehindWords = (intl: IntlShape, items: CommitteeTermsResponse['items']) =>
  items.flatMap(({ title, staysBehind }) =>
    staysBehind
      ? [intl.formatMessage(staysBehind === 'MEMO_NOT_SUBMITTED' ? fmv.notSubmitted : fmv.nobodyLeft, { title })]
      : [],
  )
