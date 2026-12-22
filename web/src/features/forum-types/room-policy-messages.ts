import { defineMessages, type NoMessageValues } from 'react-intl'

/**
 * The committee type's Review rooms tab (Phase 5 E09 T6, board R6; ADR-0083): under `roomPolicy`, a catalogue part that
 * loads with the committee-type pages.
 */
export const rpm = defineMessages<{
  tab: NoMessageValues
  title: NoMessageValues
  lead: NoMessageValues
  maxDays: NoMessageValues
  maxDaysAfter: NoMessageValues
  maxDaysHint: NoMessageValues
  days: NoMessageValues
  reminder: NoMessageValues
  reminderBefore: NoMessageValues
  reminderHint: NoMessageValues
  hours: NoMessageValues
  stepUp: NoMessageValues
  stepUpCheck: NoMessageValues
  stepUpHint: NoMessageValues
  keeps: NoMessageValues
}>({
  tab: { id: 'roomPolicy.tab', defaultMessage: 'Review rooms' },
  title: { id: 'roomPolicy.title', defaultMessage: 'Review rooms' },
  lead: {
    id: 'roomPolicy.lead',
    defaultMessage:
      'Invited people read papers and sign off on each matter by a deadline. A sign-off is advice to the committee, not a vote.',
  },
  maxDays: { id: 'roomPolicy.maxDays', defaultMessage: 'Longest a room stays open' },
  maxDaysAfter: { id: 'roomPolicy.maxDaysAfter', defaultMessage: 'days after it opens' },
  maxDaysHint: { id: 'roomPolicy.maxDaysHint', defaultMessage: '1 to 90 days. Extending a room cannot go beyond it.' },
  days: { id: 'roomPolicy.days', defaultMessage: 'Days' },
  reminder: { id: 'roomPolicy.reminder', defaultMessage: 'Reminder' },
  reminderBefore: { id: 'roomPolicy.reminderBefore', defaultMessage: 'hours before it closes' },
  reminderHint: {
    id: 'roomPolicy.reminderHint',
    defaultMessage:
      '0 to 168; 0 sends no reminder. It goes to invitees with a matter pending. The secretary can also remind by hand, at most once an hour.',
  },
  hours: { id: 'roomPolicy.hours', defaultMessage: 'Hours before it closes' },
  stepUp: { id: 'roomPolicy.stepUp', defaultMessage: 'Confirming it is you' },
  stepUpCheck: { id: 'roomPolicy.stepUpCheck', defaultMessage: 'Signing off needs a fresh second factor' },
  stepUpHint: {
    id: 'roomPolicy.stepUpHint',
    defaultMessage: 'Invitees enter their authenticator code if they have not in the last 30 minutes.',
  },
  keeps: { id: 'roomPolicy.keeps', defaultMessage: 'A room keeps the rules it opened with.' },
})

export const rpv = defineMessages<{
  inWords: { days: number; hours: number; stepUp: string }
  example: { opened: string; closes: string; reminds: string; latest: string; reminder: string }
}>({
  inWords: {
    id: 'roomPolicy.v.inWords',
    defaultMessage:
      'A room stays open for at most {days, plural, one {# day} other {# days}}. {hours, plural, =0 {No reminder goes by itself.} one {Invitees with a matter pending are reminded # hour before it closes.} other {Invitees with a matter pending are reminded # hours before it closes.}} {stepUp, select, yes {Signing off asks for a fresh second factor.} other {Signing off asks for no second factor.}}',
  },
  example: {
    id: 'roomPolicy.v.example',
    defaultMessage:
      'Opened {opened} to close {closes}{reminder, select, yes { → reminders on {reminds}} other {}}; it can be extended up to {latest}.',
  },
})
