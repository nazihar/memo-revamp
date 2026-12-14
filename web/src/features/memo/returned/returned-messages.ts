import { defineMessages } from 'react-intl'

/*
 * The words of the initiator's page while the memo is back with them (the `Returned` board, 2026-12-13): why it came
 * back, the Changed and Not changed marks, the attachments row, the round's timeline and the phone's Resubmit bar. The
 * `memoPage` catalogue part, which loads under `/memos`.
 */

export const rtm = defineMessages({
  why: { id: 'memoPage.returned.why', defaultMessage: 'Why it came back' },
  changed: { id: 'memoPage.returned.changed', defaultMessage: 'Changed' },
  notChanged: { id: 'memoPage.returned.notChanged', defaultMessage: 'Not changed' },
  notChangedYet: { id: 'memoPage.returned.notChangedYet', defaultMessage: 'Not changed yet' },
  attachments: { id: 'memoPage.returned.attachments', defaultMessage: 'Attachments' },
  addFile: { id: 'memoPage.returned.addFile', defaultMessage: 'Add file' },
  remarkAtTop: { id: 'memoPage.returned.remarkAtTop', defaultMessage: 'The remark is at the top of the page.' },
  phoneUpload: {
    id: 'memoPage.returned.phoneUpload',
    defaultMessage: 'Editing in the browser needs a computer; on a phone you can upload a new version.',
  },
  nothingYet: { id: 'memoPage.returned.nothingYet', defaultMessage: 'Nothing changed yet. You can still resubmit.' },
  withdrawHint: {
    id: 'memoPage.returned.withdraw.hint',
    defaultMessage: 'Ends the approval for good, instead of resubmitting.',
  },
})

export const rtmv = defineMessages<{
  returnedToYou: { name: string; position: string }
  returnedToYouName: { name: string }
  stepOf: { n: number; m: number }
  onVersion: { version: number }
  attachmentsLine: { count: number; added: number }
  roundAsItWent: { round: number }
  whenResubmitted: { next: number; round: number; name: string }
  whenResubmittedNoName: { next: number; round: number }
  detailsNone: { classification: string }
}>({
  returnedToYou: { id: 'memoPage.returned.toYou', defaultMessage: 'Returned to you by {name}, {position}' },
  returnedToYouName: { id: 'memoPage.returned.toYou.name', defaultMessage: 'Returned to you by {name}' },
  stepOf: { id: 'memoPage.returned.stepOf', defaultMessage: 'Step {n, number} of {m, number}' },
  onVersion: { id: 'memoPage.returned.onVersion', defaultMessage: 'on document version {version, number}' },
  attachmentsLine: {
    id: 'memoPage.returned.attachmentsLine',
    defaultMessage:
      '{count, plural, =0 {No files} one {# file} other {# files}} · {added, plural, =0 {none added since it was returned} one {# added since it was returned} other {# added since it was returned}}',
  },
  roundAsItWent: { id: 'memoPage.returned.roundAsItWent', defaultMessage: 'Round {round, number}, as it went' },
  whenResubmitted: {
    id: 'memoPage.returned.whenResubmitted',
    defaultMessage:
      'When you resubmit, round {next, number} starts again with {name}. Everyone approves again; round {round, number} stays on the note sheet.',
  },
  detailsNone: {
    id: 'memoPage.returned.detailsNone',
    defaultMessage: 'Subject and classification ({classification}); this type asks for no other details.',
  },
  whenResubmittedNoName: {
    id: 'memoPage.returned.whenResubmitted.noName',
    defaultMessage:
      'When you resubmit, round {next, number} starts again. Everyone approves again; round {round, number} stays on the note sheet.',
  },
})
