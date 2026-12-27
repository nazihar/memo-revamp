import type { IntlShape } from 'react-intl'
import type { FirstItemRequest } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import type { AppForm } from '@/components/ui/form'
import type { Picked } from '@/features/org/PeoplePicker'
import type { TermValues } from '@/features/terms/terms'
import { meetingFieldProblems, meetingValues, onMeetingFields, type MeetingFormValues } from '../form'
import { sm, smv } from './messages'

export type Purpose = NonNullable<FirstItemRequest['purpose']>

/** A first agenda item: what it is called and what it is for. */
export interface FirstItem {
  key: string
  title: string
  purpose: Purpose
  /** It is this memo: its papers come with it, and its subject is its title (ADR-0086). */
  memoId?: string
}

/** What the page opens with when a memo is taken to a new meeting (memo board 1): nothing is typed twice. */
export interface FromMemo {
  memoId: string
  subject: string
  people: Picked[]
}

/** The page's form: a meeting's own fields, the committee (`''` for none) and the first agenda items. */
export interface ScheduleValues extends MeetingFormValues {
  forumId: string
  items: FirstItem[]
  /** An item typed but not added yet: it goes with the others when the form is sent. */
  typing: { title: string; purpose: Purpose } | null
}

export type ScheduleForm = AppForm<ScheduleValues>

/** The longest title a meeting takes (the server's limit). */
const MAX_TITLE = 200

/** The title a new meeting starts with when a memo is taken to it: the memo's subject. */
export const titleOf = (memo: FromMemo): string => memo.subject.slice(0, MAX_TITLE)

export function scheduleValues(forumId: string, memo?: FromMemo): ScheduleValues {
  const empty = { ...meetingValues(), forumId, items: [], typing: null }
  if (!memo) return empty
  return {
    ...empty,
    title: titleOf(memo),
    guests: memo.people,
    items: [{ key: memo.memoId, title: memo.subject, purpose: 'DISCUSSION', memoId: memo.memoId }],
  }
}

/** The items to send, the one still being typed included. */
export function itemsBody(values: ScheduleValues): FirstItemRequest[] {
  const typing: Omit<FirstItem, 'key'>[] = values.typing ? [values.typing] : []
  return [...values.items, ...typing]
    .filter((item) => item.title.trim())
    .map(({ title, purpose, memoId }) => (memoId ? { memoId, purpose } : { title: title.trim(), purpose }))
}

/**
 * The server's field problems in words on the form's fields. The people it refuses come at their place in the list
 * ("people[2]"): they are named at the one field that holds them all.
 */
export function scheduleProblems(
  intl: IntlShape,
  terms: TermValues,
  problem: unknown,
  values: ScheduleValues,
): Record<string, string> {
  const fields = onMeetingFields(meetingFieldProblems(intl, terms, problem), values.otherDay)
  const errors = isProblem(problem) ? (problem.errors ?? []) : []
  const refused = (code: string) =>
    intl.formatList(
      errors.flatMap((e) => {
        const at = /^people\[(\d+)\]$/.exec(e.field)?.[1]
        const name = at === undefined || e.code !== code ? undefined : values.guests[Number(at)]?.label
        return name ? [name] : []
      }),
    )
  const people = errors.filter((e) => e.field.startsWith('people'))
  if (!people.length) return fields
  const others = Object.fromEntries(Object.entries(fields).filter(([field]) => !field.startsWith('people')))
  const notCleared = refused('CLASSIFICATION')
  const unknown = refused('unknown')
  const words = [
    ...(notCleared ? [intl.formatMessage(smv.notCleared, { names: notCleared })] : []),
    ...(unknown ? [intl.formatMessage(smv.unknownPeople, { names: unknown })] : []),
    ...(people.some((e) => e.code === 'ORGANISER') ? [intl.formatMessage(sm.organiserInvited)] : []),
    ...(people.some((e) => e.code === 'TOO_MANY') ? [intl.formatMessage(sm.tooManyPeople)] : []),
  ]
  return { ...others, guests: words.join(' ') }
}

/** The same form as the shared meeting fields take it: they read and write only a meeting's own values, all of them here. */
export function asMeetingForm(form: ScheduleForm): AppForm<MeetingFormValues> {
  return form as unknown as AppForm<MeetingFormValues>
}
