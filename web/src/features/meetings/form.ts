import type { IntlShape } from 'react-intl'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { formatFormError, formMessages } from '@/components/ui/form'
import type { Picked } from '@/features/org/PeoplePicker'
import type { TermValues } from '@/features/terms/terms'
import { mm, mmt } from './messages'
import type { MeetingMode } from './shared'
import { joinLocal, ORGANISATION_ZONE, splitLocal } from './time'

/** The date, times and zone as the form holds them (local to the zone; the server resolves them). */
export interface TimesValue {
  date: string
  from: string
  to: string
  otherDay: boolean
  endDate: string
  zone: string
}

/** The form's times: the meeting's own, or empty with the organisation's zone for a new meeting. */
export function timesOf(m?: Pick<MeetingResponse, 'localStartsAt' | 'localEndsAt' | 'timeZone'>): TimesValue {
  if (!m) return { date: '', from: '', to: '', otherDay: false, endDate: '', zone: ORGANISATION_ZONE }
  const start = splitLocal(m.localStartsAt)
  const end = splitLocal(m.localEndsAt)
  return {
    date: start.date,
    from: start.time,
    to: end.time,
    otherDay: end.date !== start.date,
    endDate: end.date,
    zone: m.timeZone,
  }
}

/** The local start and end and the zone, as the API takes them (no zone: the organisation's). */
export function timesBody(v: TimesValue): { startsAt: string; endsAt: string; timeZone?: string } {
  return {
    startsAt: joinLocal(v.date, v.from),
    endsAt: joinLocal(v.otherDay && v.endDate ? v.endDate : v.date, v.to),
    ...(v.zone ? { timeZone: v.zone } : {}),
  }
}

/** The place as the form holds it. */
export interface PlaceValue {
  mode: MeetingMode
  location: string
  joinUrl: string
  joinDetails: string
}

export function placeOf(m?: Pick<MeetingResponse, 'mode' | 'location' | 'joinUrl' | 'joinDetails'>): PlaceValue {
  return {
    mode: m?.mode ?? 'IN_PERSON',
    location: m?.location ?? '',
    joinUrl: m?.joinUrl ?? '',
    joinDetails: m?.joinDetails ?? '',
  }
}

/** The place for the API: only what the mode uses, blanks left out. */
export function placeBody(v: PlaceValue): Pick<MeetingResponse, 'mode' | 'location' | 'joinUrl' | 'joinDetails'> {
  const inPerson = v.mode !== 'ONLINE'
  const online = v.mode !== 'IN_PERSON'
  return {
    mode: v.mode,
    location: inPerson && v.location.trim() ? v.location.trim() : null,
    joinUrl: online && v.joinUrl.trim() ? v.joinUrl.trim() : null,
    joinDetails: online && v.joinDetails.trim() ? v.joinDetails.trim() : null,
  }
}

/**
 * Everything a meeting form holds (the sheet, the settings, the new times, cancelling, a guest), one TanStack form
 * (redesign E02 T6c): the times and place flat, so each is its own field with its own message. A dialog renders only
 * the fields it needs; the others keep their starting values.
 */
export interface MeetingFormValues extends TimesValue, PlaceValue {
  kind: MeetingResponse['kind']
  title: string
  classificationId: string
  reason: string
  /** A guest to add (Add a guest). */
  person: Picked | undefined
  note: string
  /** The guests chosen in the sheet, added once the meeting exists. */
  guests: Picked[]
}

/** The form's starting values: the meeting's own, or a new meeting's. */
export function meetingValues(
  m?: Pick<
    MeetingResponse,
    'kind' | 'title' | 'classificationId' | 'localStartsAt' | 'localEndsAt' | 'timeZone' | 'mode' | 'location'
  > &
    Pick<MeetingResponse, 'joinUrl' | 'joinDetails'>,
): MeetingFormValues {
  return {
    kind: m?.kind ?? 'ORDINARY',
    title: m?.title ?? '',
    ...timesOf(m),
    ...placeOf(m),
    classificationId: m?.classificationId ?? '',
    reason: '',
    person: undefined,
    note: '',
    guests: [],
  }
}

/**
 * The server's field problems (in words, `meetingFieldProblems`) on the form's own fields: the start is "From", the end
 * "To" (or the end date on another day), the zone "Time zone", the guest "Person". Others keep their names; a field
 * the form does not show goes to the "Not done" alert.
 */
export function onMeetingFields(found: Record<string, string>, otherDay: boolean): Record<string, string> {
  const names: Record<string, string> = {
    startsAt: 'from',
    endsAt: otherDay ? 'endDate' : 'to',
    timeZone: 'zone',
    userId: 'person',
  }
  const out: Record<string, string> = {}
  for (const [field, message] of Object.entries(found)) out[names[field] ?? field] ??= message
  return out
}

/** The server's length limits of the meeting forms' texts (`MeetingFields` in MeetingRules.kt), by field. */
const MEETING_LIMITS: Record<string, number> = {
  title: 200,
  location: 500,
  joinUrl: 2000,
  joinDetails: 1000,
  reason: 500,
  note: 200,
}

/** Field problems of the meeting forms in words, beside their fields (`UNKNOWN_LOCAL_TIME` at the time it is about). */
export function meetingFieldProblems(intl: IntlShape, terms: TermValues, problem: unknown): Record<string, string> {
  if (!isProblem(problem) || !problem.errors?.length) return {}
  const byCode: Record<string, string> = {
    UNKNOWN_LOCAL_TIME: intl.formatMessage(mm.UNKNOWN_LOCAL_TIME),
    UNKNOWN_ZONE: intl.formatMessage(mm.UNKNOWN_ZONE),
    END_BEFORE_START: intl.formatMessage(mm.END_BEFORE_START),
    TOO_LONG: intl.formatMessage(mm.TOO_LONG),
    LINK_NOT_HTTPS: intl.formatMessage(formMessages.webAddress),
    LINK_CREDENTIALS: intl.formatMessage(mm.linkCredentials),
    FORMAT: intl.formatMessage(formMessages.webAddress),
    REQUIRED: intl.formatMessage(formMessages.required),
    REASON_REQUIRED: intl.formatMessage(formMessages.required),
  }
  const byField: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(MEETING_LIMITS).map(([field, max]) => [
        `${field}:LENGTH`,
        formatFormError(intl, { ...formMessages.atMost, values: { max } }) ?? '',
      ]),
    ),
    'classificationId:CLASSIFICATION': intl.formatMessage(mmt.CLASSIFICATION, terms),
    'classificationId:unknown': intl.formatMessage(mm.unknownLevel),
    'userId:CLASSIFICATION': intl.formatMessage(mm.guestNotCleared),
    'userId:unknown': intl.formatMessage(mm.unknownPerson),
    'userId:TOO_MANY': intl.formatMessage(mm.tooManyPeople),
  }
  const found: Record<string, string> = {}
  for (const e of problem.errors) {
    // The first problem of a field is the one shown.
    found[e.field] ??= byField[`${e.field}:${e.code ?? ''}`] ?? byCode[e.code ?? ''] ?? e.message
  }
  return found
}
