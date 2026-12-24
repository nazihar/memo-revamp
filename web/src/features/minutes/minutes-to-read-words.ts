import { defineMessages, type IntlShape } from 'react-intl'
import type { MeetingSummaryResponse } from '@/api/generated/types.gen'

/** Texts of "Minutes to read" in "My meetings" (flow AF1): their own small catalogue part, `minutesToRead`. */
export const tm = defineMessages({
  title: { id: 'minutesToRead.title', defaultMessage: 'Minutes to read' },
  REVIEW: { id: 'minutesToRead.review', defaultMessage: 'Draft minutes ready for your review' },
  CONFIRM: { id: 'minutesToRead.confirm', defaultMessage: 'Minutes ready for your approval' },
  COMMENT: { id: 'minutesToRead.comment', defaultMessage: 'Draft minutes: your comments are asked' },
  READ: { id: 'minutesToRead.read', defaultMessage: 'Draft minutes to read' },
  colMeeting: { id: 'minutesToRead.col.meeting', defaultMessage: 'Meeting' },
  colDate: { id: 'minutesToRead.col.date', defaultMessage: 'Date' },
  colAsked: { id: 'minutesToRead.col.asked', defaultMessage: 'What is asked' },
  open: { id: 'minutesToRead.open', defaultMessage: 'Open the minutes' },
})

export const tmv = defineMessages<{ openNamed: { name: string } }>({
  openNamed: { id: 'minutesToRead.openNamed', defaultMessage: 'Open the minutes of {name}' },
})

export type Action = keyof Pick<typeof tm, 'REVIEW' | 'CONFIRM' | 'COMMENT' | 'READ'>
export const ACTIONS: Action[] = ['REVIEW', 'CONFIRM', 'COMMENT', 'READ']

/** What the viewer has to do with a meeting's minutes, when it is something before their approval. */
export function actionOf(m: MeetingSummaryResponse): Action | undefined {
  const action = ACTIONS.find((a) => a === m.minutes?.myAction)
  if (!action) return undefined
  // Approved minutes stay readable from the meeting page; they are not "to read" any more.
  return action === 'READ' && m.minutes?.state === 'APPROVED' ? undefined : action
}

/** What the viewer is asked to do with [m]'s minutes, in words ("Draft minutes: your comments are asked"), if anything. */
export function minutesWords(intl: IntlShape, m: MeetingSummaryResponse): string | undefined {
  const action = actionOf(m)
  return action ? intl.formatMessage(tm[action]) : undefined
}
