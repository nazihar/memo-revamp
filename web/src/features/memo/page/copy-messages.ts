import { defineMessages } from 'react-intl'

/** "Use as a starting point" (owner's update 26). */
export const cpm = defineMessages({
  action: { id: 'memoPage.copyMemo.action', defaultMessage: 'Use as a starting point' },
  actionHint: { id: 'memoPage.copyMemo.action.hint', defaultMessage: 'Start a new draft from this memo' },
  title: { id: 'memoPage.copyMemo.title', defaultMessage: 'Use as a starting point?' },
  lead: {
    id: 'memoPage.copyMemo.lead',
    defaultMessage:
      'A new draft starts with this memo’s subject, details and approvers. Attachments, notes and links are not copied.',
  },
  create: { id: 'memoPage.copyMemo.create', defaultMessage: 'Create the draft' },
  document: { id: 'memoPage.copyMemo.document', defaultMessage: 'Copy the document too' },
  documentHint: {
    id: 'memoPage.copyMemo.document.hint',
    defaultMessage: 'Its text stays as it is: check it for old dates and memo numbers.',
  },
  typeOff: { id: 'memoPage.copyMemo.typeOff', defaultMessage: 'This type cannot be used now. Choose another.' },
  typesFailed: { id: 'memoPage.copyMemo.typesFailed', defaultMessage: 'The memo types could not be loaded.' },
  documentCopied: {
    id: 'memoPage.copyMemo.notice.document',
    defaultMessage: 'The document was copied with its text as it was: check it for old dates and memo numbers.',
  },
  documentFailed: {
    id: 'memoPage.copyMemo.notice.documentFailed',
    defaultMessage: 'The document could not be copied. Add it below.',
  },
  dismiss: { id: 'memoPage.copyMemo.notice.dismiss', defaultMessage: 'Dismiss' },
})

export const cpmv = defineMessages<{
  typeGone: { type: string }
  started: { from: string }
  approvers: { names: string; count: number }
  details: { fields: string; count: number }
}>({
  typeGone: {
    id: 'memoPage.copyMemo.typeGone',
    defaultMessage: 'You cannot start new memos of the type {type} now. Choose another type for the new draft.',
  },
  started: { id: 'memoPage.copyMemo.notice', defaultMessage: 'Started from {from}' },
  approvers: {
    id: 'memoPage.copyMemo.notice.approvers',
    defaultMessage:
      '{names} {count, plural, one {is} other {are}} not on this draft, because {count, plural, one {that approver} other {those approvers}} cannot approve it now. Choose {count, plural, one {another approver} other {other approvers}} if you need to.',
  },
  details: {
    id: 'memoPage.copyMemo.notice.details',
    defaultMessage:
      'Left out, because this memo type does not ask for {count, plural, one {it} other {them}}: {fields}.',
  },
})
