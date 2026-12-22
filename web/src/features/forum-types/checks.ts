// The committee type's own checks of a draft (owner feedback 2026-12-19: one wording, timing and look for every form),
// run by the versioned editor on Save and on every change after it. Each problem is keyed by the field path the server
// uses, so it shows under the same field as the server's would, in the kit's words: "Required.", "Between 1 and 60.",
// "At most 60 characters.", "Already in use.". The server keeps the last word (it checks again on Save).
import type { IntlShape } from 'react-intl'
import type { VersionProblems } from '@/components/admin/version-problems'
import { all, atMost, between, formatFormError, formMessages, required, type FormError } from '@/components/ui/form'
import { templateProblems } from '@/features/meetings/agenda/template-checks'
import { ft } from './messages'
import { MAX_IDLE_MINUTES, MAX_REPLY_DAYS, MIN_IDLE_MINUTES, shownNumber, type TypeSettings } from './settings'

type Check = (field: { value: unknown }) => FormError | undefined

/** Each limit as the server has it (`ForumTypeChecks`, `ActionsPolicy`, `MinutesPolicy`, `NumberFormats`). */
const MAX_NAME = 200
const MAX_DESCRIPTION = 2000
const MAX_LABEL = 60
const MAX_NEUTRAL_TITLE = 100
const MAX_PART_TEXT = 20

const need = (...checks: Check[]) => all(required, ...checks)

/** The draft's problems by field path; empty when there are none. */
export function typeProblems(intl: IntlShape, s: TypeSettings): VersionProblems {
  const found: Record<string, string> = {}
  const check = (field: string, value: unknown, rule: Check) => {
    const problem = formatFormError(intl, rule({ value }))
    if (problem && !(field in found)) found[field] = problem
  }

  // Policy.
  check('name', s.name, need(atMost(MAX_NAME)))
  check('description', s.description, atMost(MAX_DESCRIPTION))
  check('retention.years', s.retentionYears, between(1, 100))
  s.memberAttributes.forEach((a, i) => {
    check(`memberAttributes[${String(i)}].label`, a.label, need(atMost(MAX_LABEL)))
  })

  // Quorum.
  const q = s.quorum
  if (q.basis === 'SEATS') check('quorum.seats', q.seats, need(between(1, 100)))
  const t = q.threshold
  if (t.kind === 'FRACTION') {
    check('quorum.threshold', t.numerator, need(between(1, 10)))
    check('quorum.threshold', t.denominator, need(between(1, 10)))
    if (t.numerator != null && t.denominator != null && t.numerator > t.denominator) {
      check('quorum.threshold', t.numerator, () => ft.fractionOrder)
    }
  }
  if (t.kind === 'COUNT') check('quorum.threshold.count', t.count, need(between(1, 100)))
  check('quorum.minimum', q.minimum, need(between(1, 100)))
  q.composition.forEach((c, i) => {
    if (!c.majority) check(`quorum.composition[${String(i)}].atLeast`, c.atLeast, need(between(1, 100)))
  })

  // Outcomes.
  s.outcomes.forEach((o, i) => {
    check(`outcomes[${String(i)}].label`, o.label, need(atMost(MAX_LABEL)))
  })

  // Terms and papers.
  check('termPolicy.termMonths', s.termMonths, between(1, 120))
  check('termPolicy.maxTerms', s.maxTerms, between(1, 20))
  s.reminderDays.forEach((d, i) => {
    const field = `termPolicy.reminderDays[${String(i)}]`
    check(field, d, need(between(1, 365)))
    if (d != null && s.reminderDays.slice(0, i).includes(d)) check(field, d, () => formMessages.taken)
  })
  check('submissionPolicy.deadlineWorkingDays', s.submissionPolicy.deadlineWorkingDays, need(between(0, 30)))
  check('submissionPolicy.triageWorkingDays', s.submissionPolicy.triageWorkingDays, need(between(1, 30)))

  // Meetings.
  const m = s.meetings
  check(
    'meetings.neutralTitle',
    m.neutralTitle,
    m.invitationTitle === 'NEUTRAL' ? need(atMost(MAX_NEUTRAL_TITLE)) : atMost(MAX_NEUTRAL_TITLE),
  )
  check('meetings.replyDeadlineWorkingDays', m.replyDeadlineWorkingDays, need(between(0, MAX_REPLY_DAYS)))

  // Minutes.
  const minutes = s.minutes
  check('minutes/circulationWorkingDays', shownNumber(minutes.circulationWorkingDays), need(between(1, 20)))
  check('minutes/draftWorkingDays', shownNumber(minutes.draftWorkingDays), need(between(1, 30)))
  minutes.resolutionNumbering.parts.forEach((part, i) => {
    const at = `minutes/resolutionNumbering/parts/${String(i)}`
    if (part.kind === 'TEXT') check(`${at}/text`, part.text ?? '', need(atMost(MAX_PART_TEXT)))
    if (part.kind === 'SEQUENCE') check(`${at}/digits`, shownNumber(part.digits), need(between(1, 9)))
  })

  // Actions: a rule given 0 is off.
  const a = s.actions
  check('actions/amberWorkingDays', shownNumber(a.amberWorkingDays), need(between(1, 60)))
  if (a.staleWorkingDays !== 0) {
    check('actions/staleWorkingDays', shownNumber(a.staleWorkingDays), need(between(5, 120)))
  }
  check('actions/defaultDueWorkingDays', shownNumber(a.defaultDueWorkingDays), need(between(1, 120)))
  if (a.updateRequestWorkingDays !== 0) {
    check('actions/updateRequestWorkingDays', shownNumber(a.updateRequestWorkingDays), need(between(1, 20)))
  }

  // The board book (Phase 5 E03): the idle minutes; the server also holds them to the organisation's sign-out.
  check('book/idleMinutes', shownNumber(s.book.idleMinutes), need(between(MIN_IDLE_MINUTES, MAX_IDLE_MINUTES)))

  // Review rooms (Phase 5 E09 T6, board R6): the longest stay and the reminder (0 is off).
  check('rooms/maxDays', shownNumber(s.rooms.maxDays), need(between(1, 90)))
  check('rooms/reminderHours', shownNumber(s.rooms.reminderHours), need(between(0, 168)))

  // The Agenda tab's standard agenda: its own checks, keyed by the same paths.
  for (const [field, problem] of Object.entries(templateProblems(intl, s.agenda))) {
    if (!(field in found)) found[field] = problem
  }
  return found
}
