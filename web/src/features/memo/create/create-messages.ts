import { defineMessages, type NoMessageValues } from 'react-intl'

/*
 * The new memo page's and Edit details' words (redesign E05 T10, design §10.2–§10.3, the `NewMemo` board): the
 * `memoPage` catalogue part. The labels the app already had keep their `memo.*` ids (`memo-messages.ts`, frozen).
 */

export const cm = defineMessages<{
  lead: NoMessageValues
  subjectHint: NoMessageValues
  typeDefaultLevel: { level: string }
  classificationFixed: NoMessageValues
  savedNote: NoMessageValues
  steps: NoMessageValues
  stepDetails: NoMessageValues
  stepDetailsText: NoMessageValues
  stepDocument: NoMessageValues
  stepDocumentText: NoMessageValues
  stepApprovers: NoMessageValues
  stepApproversText: NoMessageValues
  stepSubmit: NoMessageValues
  stepSubmitOnSubmit: NoMessageValues
  stepSubmitOnApproval: NoMessageValues
  followsUp: { reference: string; subject: string }
  followsUpRemove: NoMessageValues
  followsUpRefused: NoMessageValues
  startFollowUp: NoMessageValues
}>({
  lead: {
    id: 'memoPage.create.lead',
    defaultMessage: 'Start with the type and subject. You add the document and the approvers next.',
  },
  subjectHint: {
    id: 'memoPage.create.subject.hint',
    defaultMessage: 'Readers see this first in their inbox. Keep it short and specific.',
  },
  typeDefaultLevel: { id: 'memoPage.create.classification.default', defaultMessage: 'The type’s default ({level})' },
  classificationFixed: {
    id: 'memoPage.edit.classification.fixed',
    defaultMessage: 'Fixed once the memo is submitted.',
  },
  savedNote: {
    id: 'memoPage.create.savedNote',
    defaultMessage: 'Saved as a draft. Nobody else sees it until you submit.',
  },
  steps: { id: 'memoPage.create.steps', defaultMessage: 'From draft to decision' },
  stepDetails: { id: 'memoPage.create.step.details', defaultMessage: 'Details' },
  stepDetailsText: {
    id: 'memoPage.create.step.details.text',
    defaultMessage: 'Type, subject, classification and the type’s fields.',
  },
  stepDocument: { id: 'memoPage.create.step.document', defaultMessage: 'Document' },
  stepDocumentText: {
    id: 'memoPage.create.step.document.text',
    defaultMessage: 'Upload a Word file, or start from the template.',
  },
  stepApprovers: { id: 'memoPage.create.step.approvers', defaultMessage: 'Approvers' },
  stepApproversText: {
    id: 'memoPage.create.step.approvers.text',
    defaultMessage: 'In order. “Who approves this?” shows the delegation-of-authority rule.',
  },
  stepSubmit: { id: 'memoPage.create.step.submit', defaultMessage: 'Submit' },
  stepSubmitOnSubmit: {
    id: 'memoPage.create.step.submit.onSubmit',
    defaultMessage: 'The memo gets its number and goes to the first approver.',
  },
  stepSubmitOnApproval: {
    id: 'memoPage.create.step.submit.onApproval',
    defaultMessage: 'It goes to the first approver; the number comes with final approval.',
  },
  followsUp: { id: 'memoPage.create.followsUp', defaultMessage: 'Follows up {reference} · {subject}' },
  followsUpRemove: { id: 'memoPage.create.followsUp.remove', defaultMessage: 'Remove' },
  followsUpRefused: {
    id: 'memoPage.create.followsUp.refused',
    defaultMessage: 'That memo cannot be followed up.',
  },
  startFollowUp: { id: 'memoPage.followUp.start', defaultMessage: 'Start a follow-up memo' },
})

/** The new memo page's words the app had before E05, with their ids. */
export const cmLegacy = defineMessages<{
  details: { type: string }
  detailsLead: NoMessageValues
  template: { type: string }
}>({
  template: {
    id: 'memo.create.template',
    defaultMessage: 'The document starts from the {type} template, filled with what you enter here.',
  },
  details: { id: 'memo.create.details', defaultMessage: '{type} details' },
  detailsLead: {
    id: 'memo.create.details.lead',
    defaultMessage: 'You can save the draft with gaps; every field not marked optional is needed before you submit.',
  },
})
