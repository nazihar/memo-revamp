import type { IntlShape } from 'react-intl'
import { isProblem } from '@/api/http'
import { between, formatFormError, formMessages, type FormError } from '@/components/ui/form'
import type { TermValues } from '@/features/terms/terms'
import { allItems, type Draft } from './draft'
import { ap, apt, apv } from './messages'

/** Refusals of the agenda endpoints that have their own sentence (design E03 §3, as built in T2–T4). */
const REASONS = [
  'FROZEN',
  'NO_AGENDA',
  'ONE_LEVEL',
  'ONE_PLACEMENT',
  'SUBMISSION_STATE',
  'CHAIR_AGREEMENT_REQUIRED',
  'NOTHING_TO_PUBLISH',
  'MEETING_NOT_SCHEDULED',
  'SECTION_NOT_EMPTY',
  'ALREADY_IN_PACK',
  'WRONG_KIND',
  'AGENDA_STARTED',
  'ALREADY_AGREED',
  'NOT_REQUIRED',
  'WRONG_STATE',
  'ALREADY_THERE',
  'MEMO_WITHDRAWN',
  'MEMO_CLOSED',
  'MEMO_NOT_SHARED',
] as const

/** One sentence for a refused change: a known reason, a lost race (412), no right, too many changes, or a failure. */
export function agendaRefusal(intl: IntlShape, terms: TermValues, problem: unknown, draft?: Draft): string {
  if (!isProblem(problem)) return intl.formatMessage(ap.failed)
  const reason = problem.reason
  if (reason === 'PAPER_DEADLINE_PASSED') return intl.formatMessage(apt.PAPER_DEADLINE_PASSED, terms)
  if (reason === 'NO_CHAIR') return intl.formatMessage(apt.NO_CHAIR, terms)
  if (reason === 'PAPER_NOT_READABLE') {
    const ids = (problem as { paperIds?: string[] }).paperIds ?? []
    const titles = draft
      ? allItems(draft)
          .flatMap((i) => i.papers)
          .filter((p) => ids.includes(p.id))
          .map((p) => p.title)
      : []
    return intl.formatMessage(apv.PAPER_NOT_READABLE, { titles: intl.formatList(titles), count: titles.length })
  }
  if (reason === 'RECUSED') return intl.formatMessage(ap.RECUSED)
  const known = REASONS.find((r) => r === reason)
  if (known) return intl.formatMessage(ap[known])
  if (problem.status === 412) return intl.formatMessage(ap.conflict)
  if (problem.status === 403) return intl.formatMessage(ap.forbidden)
  if (problem.status === 429) return intl.formatMessage(ap.rateLimited)
  if (problem.status === 404) return intl.formatMessage(ap.notFound)
  if (problem.errors?.length)
    return problem.errors.map((e) => fieldText(intl, terms, e.field, e.code, e.message)).join(' ')
  return intl.formatMessage(ap.failed)
}

function fieldText(
  intl: IntlShape,
  terms: TermValues,
  field: string,
  code: string | undefined,
  fallback: string,
): string {
  const byField: Record<string, string | undefined> = {
    'minutes:RANGE': formatFormError(intl, { ...formMessages.between, values: { min: 0, max: MAX_MINUTES } }),
    'minutes:ONE_LEVEL': intl.formatMessage(ap.minutesSubItem),
    'restrictedTo:RESTRICTION_AUDIENCE': intl.formatMessage(ap.restrictionAudience),
    'restrictedTo:CLASSIFICATION': intl.formatMessage(ap.notCleared),
    'attendees:CLASSIFICATION': intl.formatMessage(ap.notCleared),
    'attendees:unknown': intl.formatMessage(ap.unknownPerson),
    'classificationId:CLASSIFICATION': intl.formatMessage(ap.levelRange),
    'presenters:FORMAT': intl.formatMessage(ap.presenterFormat),
    'standingKind:duplicate': intl.formatMessage(ap.standingDuplicate),
    'meetingId:unknown': intl.formatMessage(ap.copyUnknown),
    'meetingId:SAME_MEETING': intl.formatMessage(ap.copySame),
    'meetingId:NO_AGENDA': intl.formatMessage(ap.copyNoAgenda),
    'sectionId:REQUIRED': intl.formatMessage(ap.sectionFirst),
    'submissionId:CLASSIFICATION': intl.formatMessage(ap.submissionAbove),
    'fileId:unknown': intl.formatMessage(ap.fileUnknown),
    'fileId:TOO_MANY': intl.formatMessage(ap.tooManyPapers),
    'as:NOT_IN_AUDIENCE': intl.formatMessage(apt.notInAudience, terms),
  }
  const byCode: Record<string, string | undefined> = {
    REQUIRED: intl.formatMessage(formMessages.required),
    LENGTH: tooLong(intl, fallback),
    RANGE: intl.formatMessage(ap.range),
    TOO_MANY: intl.formatMessage(ap.tooMany),
    NOTE_REQUIRED: intl.formatMessage(formMessages.required),
    CLASSIFICATION: intl.formatMessage(ap.notCleared),
  }
  return byField[`${field}:${code ?? ''}`] ?? byCode[code ?? ''] ?? fallback
}

/**
 * The server's "LENGTH" in the kit's words ("At most 300 characters."), its limit read from the server's own sentence
 * ("1 to 300 characters."); the client checks the same limits first, so this is rarely seen.
 */
function tooLong(intl: IntlShape, fallback: string): string {
  const max = /(\d[\d,]*) characters/.exec(fallback)?.[1]
  return max
    ? (formatFormError(intl, { ...formMessages.atMost, values: { max: Number(max.replace(/,/g, '')) } }) ?? fallback)
    : fallback
}

/** The longest an item may take, in minutes (the server's `AgendaLimits.MAX_MINUTES`). */
export const MAX_MINUTES = 600

/**
 * A whole number from [min] to [max] typed as text, for the minutes and position fields: "Between 0 and 600." for
 * anything else (a fraction too), as the server takes whole numbers only. An empty value passes (that is `required`'s).
 */
export function wholeBetween(min: number, max: number) {
  const inRange = between(min, max)
  return ({ value }: { value: unknown }): FormError | undefined => {
    const text = typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''
    return text !== '' && !/^\d+$/.test(text) ? inRange({ value: Number.NaN }) : inRange({ value: text })
  }
}

/** Field problems in words, by field, for the forms (the first problem of a field is the one shown). */
export function agendaFieldProblems(intl: IntlShape, terms: TermValues, problem: unknown): Record<string, string> {
  if (!isProblem(problem) || !problem.errors?.length) return {}
  const found: Record<string, string> = {}
  for (const e of problem.errors) found[e.field] ??= fieldText(intl, terms, e.field, e.code, e.message)
  return found
}
