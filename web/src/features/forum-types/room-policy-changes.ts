import { defineMessages, type IntlShape } from 'react-intl'
import type { Change } from './changes'
import { shownNumber, type TypeSettings } from './settings'

/**
 * The review-room policy's lines in the changes view (Phase 5 E09 T6, board R6). The ids are under
 * `forumTypes.changes`, so they load with the committee-type pages.
 */
const frc = defineMessages({
  maxDays: { id: 'forumTypes.changes.roomsMaxDays', defaultMessage: 'Review rooms: longest a room stays open' },
  reminder: { id: 'forumTypes.changes.roomsReminder', defaultMessage: 'Review rooms: reminder' },
  reminderOff: { id: 'forumTypes.changes.roomsReminder.off', defaultMessage: 'Off' },
  stepUp: {
    id: 'forumTypes.changes.roomsStepUp',
    defaultMessage: 'Review rooms: signing off needs a fresh second factor',
  },
})

const frcv = defineMessages<{ days: { days: number }; hours: { hours: number } }>({
  days: {
    id: 'forumTypes.changes.roomsMaxDays.value',
    defaultMessage: '{days, plural, one {# day} other {# days}} after it opens',
  },
  hours: {
    id: 'forumTypes.changes.roomsReminder.value',
    defaultMessage: '{hours, plural, one {# hour} other {# hours}} before it closes',
  },
})

/** The room policy's lines: the longest stay, the reminder and the second factor. */
export function roomChanges(
  intl: IntlShape,
  before: TypeSettings,
  after: TypeSettings,
  yesNo: (value: boolean) => string,
  changes: Change[],
) {
  const scalar = (id: string, what: string, x: string, y: string) => {
    if (x !== y) changes.push({ id, what, before: x, after: y })
  }
  const days = (s: TypeSettings) => intl.formatMessage(frcv.days, { days: shownNumber(s.rooms.maxDays) ?? 0 })
  scalar('roomsMaxDays', intl.formatMessage(frc.maxDays), days(before), days(after))
  const reminder = (s: TypeSettings) =>
    s.rooms.reminderHours === 0
      ? intl.formatMessage(frc.reminderOff)
      : intl.formatMessage(frcv.hours, { hours: shownNumber(s.rooms.reminderHours) ?? 0 })
  scalar('roomsReminder', intl.formatMessage(frc.reminder), reminder(before), reminder(after))
  scalar(
    'roomsStepUp',
    intl.formatMessage(frc.stepUp),
    yesNo(before.rooms.stepUpToSignOff),
    yesNo(after.rooms.stepUpToSignOff),
  )
}
