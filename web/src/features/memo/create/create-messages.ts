import { defineMessages, type NoMessageValues } from 'react-intl'

/*
 * The new memo page's and Edit details' words (redesign E05 T10, design §10.2–§10.3; the `NewMemo` board redrawn on
 * 2026-12-13): the `memoPage` catalogue part. The labels the app already had keep their `memo.*` ids
 * (`memo-messages.ts`, frozen).
 */

export const cm = defineMessages<{
  lead: NoMessageValues
  subjectHint: NoMessageValues
  typeDefaultLevel: { level: string }
  classificationFixed: NoMessageValues
  savedNote: NoMessageValues
  typeQuestion: NoMessageValues
  factTemplate: NoMessageValues
  factOwnFile: NoMessageValues
  factDetails: NoMessageValues
  factOnSubmit: NoMessageValues
  factOnApproval: NoMessageValues
  classificationLine: NoMessageValues
  classificationChange: NoMessageValues
  classificationChangeLabel: { level: string }
  next: NoMessageValues
  nextDetails: { type: string }
  nextDocument: NoMessageValues
  nextApprovers: NoMessageValues
  nextTemplate: { type: string }
  nextTemplateDetails: { type: string }
  nextOwnFile: NoMessageValues
  followsUp: { reference: string; subject: string }
  followsUpRemove: NoMessageValues
  followsUpRefused: NoMessageValues
  startFollowUp: NoMessageValues
}>({
  lead: {
    id: 'memoPage.create.lead',
    defaultMessage: 'Choose the type and write a subject. You fill in the rest on the draft, one step at a time.',
  },
  subjectHint: {
    id: 'memoPage.create.subject.hint',
    defaultMessage: 'Readers see this first in their list of memos. Keep it short and specific.',
  },
  typeDefaultLevel: { id: 'memoPage.create.classification.default', defaultMessage: 'The type’s default ({level})' },
  classificationFixed: {
    id: 'memoPage.edit.classification.fixed',
    defaultMessage: 'Fixed once the memo is submitted.',
  },
  savedNote: { id: 'memoPage.create.savedNote', defaultMessage: 'Nobody else sees it until you submit.' },
  typeQuestion: { id: 'memoPage.create.type.question', defaultMessage: 'What kind of memo?' },
  factTemplate: { id: 'memoPage.create.type.template', defaultMessage: 'Template' },
  factOwnFile: { id: 'memoPage.create.type.ownFile', defaultMessage: 'No template' },
  factDetails: { id: 'memoPage.create.type.details', defaultMessage: 'Asks for details' },
  factOnSubmit: { id: 'memoPage.create.type.onSubmit', defaultMessage: 'Numbered on submit' },
  factOnApproval: { id: 'memoPage.create.type.onApproval', defaultMessage: 'Numbered on approval' },
  classificationLine: { id: 'memoPage.create.classification.line', defaultMessage: 'the type’s default' },
  classificationChange: { id: 'memoPage.create.classification.change', defaultMessage: 'Change' },
  classificationChangeLabel: {
    id: 'memoPage.create.classification.changeLabel',
    defaultMessage: 'Change the classification ({level})',
  },
  next: { id: 'memoPage.create.next', defaultMessage: 'Next, on the draft' },
  nextDetails: { id: 'memoPage.create.next.details', defaultMessage: '{type} details' },
  nextDocument: { id: 'memoPage.create.next.document', defaultMessage: 'Document' },
  nextApprovers: { id: 'memoPage.create.next.approvers', defaultMessage: 'Approvers' },
  nextTemplate: {
    id: 'memoPage.create.next.template',
    defaultMessage: 'The document can start from the {type} template.',
  },
  nextTemplateDetails: {
    id: 'memoPage.create.next.templateDetails',
    defaultMessage: 'The document can start from the {type} template, filled with your details.',
  },
  nextOwnFile: {
    id: 'memoPage.create.next.ownFile',
    defaultMessage: 'This type has no template: you add the document yourself, on the draft.',
  },
  followsUp: { id: 'memoPage.create.followsUp', defaultMessage: 'Follows up {reference} · {subject}' },
  followsUpRemove: { id: 'memoPage.create.followsUp.remove', defaultMessage: 'Remove' },
  followsUpRefused: {
    id: 'memoPage.create.followsUp.refused',
    defaultMessage: 'That memo cannot be followed up.',
  },
  startFollowUp: { id: 'memoPage.followUp.start', defaultMessage: 'Start a follow-up memo' },
})
