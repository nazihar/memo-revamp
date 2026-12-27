import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/** "Take to a meeting" and "Send to a committee" (memos and meetings together, ADR-0086). */
export const tm = defineMessages({
  action: { id: 'memoPage.meeting.action', defaultMessage: 'Take to a meeting' },
  actionHint: { id: 'memoPage.meeting.action.hint', defaultMessage: 'Its approvals carry on' },
  message: { id: 'memoPage.meeting.committee.message', defaultMessage: 'A word to the secretary' },
  send: { id: 'memoPage.meeting.committee.send', defaultMessage: 'Send' },
  choose: { id: 'memoPage.meeting.choose', defaultMessage: 'Choose…' },
  notSubmitted: {
    id: 'memoPage.meeting.committee.notSubmitted',
    defaultMessage: 'This memo cannot be sent now. Look at where it stands, then try again.',
  },
})

/** Texts that name the committee in the organisation's words (ADR-0032). */
export const tmt = defineMessages<{
  title: TermValues
  lead: TermValues
  committee: TermValues
  hint: TermValues
  sent: TermValues
  alreadyThere: TermValues
  gone: TermValues
  loadFailed: TermValues
  search: TermValues
  searchEmpty: TermValues
}>({
  title: { id: 'memoPage.meeting.committee.title', defaultMessage: 'Send to a {forum}' },
  lead: {
    id: 'memoPage.meeting.committee.lead',
    defaultMessage:
      'For discussion: the secretary of the {forum} receives the memo and puts it on an agenda. The approvals carry on.',
  },
  committee: { id: 'memoPage.meeting.committee.field', defaultMessage: '{Forum}' },
  hint: { id: 'memoPage.meeting.committee.hint', defaultMessage: 'All {forums} within your level.' },
  sent: { id: 'memoPage.meeting.committee.sent', defaultMessage: 'Sent to the {forum}.' },
  alreadyThere: {
    id: 'memoPage.meeting.committee.alreadyThere',
    defaultMessage: '{forumGender, select, other {This {forum} already has the memo.}}',
  },
  gone: {
    id: 'memoPage.meeting.committee.gone',
    defaultMessage: '{forumGender, select, other {This {forum} cannot be chosen now. Choose another.}}',
  },
  loadFailed: { id: 'memoPage.meeting.committee.loadFailed', defaultMessage: 'The {forums} could not be loaded.' },
  search: { id: 'memoPage.meeting.committee.search', defaultMessage: 'Search {forums}' },
  searchEmpty: { id: 'memoPage.meeting.committee.searchEmpty', defaultMessage: 'No {forums} match.' },
})

/** Texts with values. */
export const tmv = defineMessages<{ nameWithCode: { name: string; code: string } }>({
  nameWithCode: { id: 'memoPage.meeting.committee.nameWithCode', defaultMessage: '{name} ({code})' },
})
