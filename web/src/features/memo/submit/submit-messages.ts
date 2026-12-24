import { defineMessages } from 'react-intl'

/** What stands between a memo and its approvers, said beside the part that needs it (owner's update 13). */
export const sbm = defineMessages({
  document: { id: 'memoPage.submit.document', defaultMessage: 'Add the document before you submit.' },
  documentOpen: {
    id: 'memoPage.submit.documentOpen',
    defaultMessage: 'The document is open in the editor. Close it and wait for the save.',
  },
  attachmentOpen: {
    id: 'memoPage.submit.attachmentOpen',
    defaultMessage: 'An attachment is open in the editor. Close it and wait for the save.',
  },
  approvers: { id: 'memoPage.submit.approvers', defaultMessage: 'Add at least one approver before you submit.' },
  typeOff: {
    id: 'memoPage.submit.typeOff',
    defaultMessage:
      'This memo type is no longer used, so this memo cannot be submitted. Start a new one from another type.',
  },
  noUnit: {
    id: 'memoPage.submit.noUnit',
    defaultMessage:
      'Memos of this type are numbered by unit, and you hold no position in a unit. Ask an administrator.',
  },
})

export const sbmv = defineMessages<{
  named: { name: string; problem: string }
  attachments: { needed: number; added: number }
}>({
  named: { id: 'memoPage.submit.named', defaultMessage: '{name}: {problem}' },
  attachments: {
    id: 'memoPage.submit.attachments',
    defaultMessage:
      'This memo type needs {needed, plural, one {# attachment} other {at least # attachments}} before you submit. {added, plural, =0 {None is} one {# is} other {# are}} added.',
  },
})
