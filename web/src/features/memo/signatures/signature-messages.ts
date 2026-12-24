import { defineMessages } from 'react-intl'

/** The signatures on a memo's document and choosing their places (ADR-0084), in the `memoSign` catalogue part. */
export const sm = defineMessages({
  back: { id: 'memoSign.back', defaultMessage: 'Back to the memo' },
  backToDraft: { id: 'memoSign.backToDraft', defaultMessage: 'Back to the draft' },
  done: { id: 'memoSign.done', defaultMessage: 'Done' },
  saved: { id: 'memoSign.saved', defaultMessage: 'Saved' },
  saving: { id: 'memoSign.saving', defaultMessage: 'Saving…' },
  notSaved: { id: 'memoSign.notSaved', defaultMessage: 'Your last change was not saved.' },
  tryAgain: { id: 'memoSign.tryAgain', defaultMessage: 'Try again' },
  changed: {
    id: 'memoSign.changed',
    defaultMessage: 'The document or the approvers changed meanwhile. The places were read again: check them.',
  },
  whoSigns: { id: 'memoSign.whoSigns', defaultMessage: 'Who signs' },
  how: {
    id: 'memoSign.how',
    defaultMessage: 'Choose a person, then click on the page. Drag a place to move it.',
  },
  howKeys: {
    id: 'memoSign.howKeys',
    defaultMessage: 'Without a mouse: put the place on the page shown, then move it with the arrow keys.',
  },
  belongs: {
    id: 'memoSign.belongs',
    defaultMessage: 'A place belongs to the step, not the person. If the approver changes, the new one signs there.',
  },
  placed: { id: 'memoSign.placed', defaultMessage: 'Placed' },
  clickPage: { id: 'memoSign.clickPage', defaultMessage: 'Click the page' },
  noPlace: { id: 'memoSign.noPlace', defaultMessage: 'No place yet' },
  putHere: { id: 'memoSign.putHere', defaultMessage: 'Put it on the page shown' },
  takeOff: { id: 'memoSign.takeOff', defaultMessage: 'Take it off the page' },
  nobody: { id: 'memoSign.nobody', defaultMessage: 'Nobody today' },
  preparing: {
    id: 'memoSign.preparing',
    defaultMessage: 'The pages of the document are still being prepared. The places can be chosen when they are ready.',
  },
  locked: {
    id: 'memoSign.locked',
    defaultMessage: 'The places are locked. They can change only if the memo is returned to its author.',
  },
  noApprovers: {
    id: 'memoSign.noApprovers',
    defaultMessage: 'Add the document and the approvers first. Then choose where each approver signs.',
  },
  waiting: { id: 'memoSign.waiting', defaultMessage: 'Waiting' },
  earlier: { id: 'memoSign.earlier', defaultMessage: 'Approved an earlier version' },
  choose: { id: 'memoSign.choose', defaultMessage: 'Choose the places' },
  check: { id: 'memoSign.check', defaultMessage: 'See the places' },
  zoom: { id: 'memoSign.zoom', defaultMessage: 'Zoom' },
})

export const smv = defineMessages<{
  title: { subject: string }
  now: { names: string }
  step: { n: number }
  clickHere: { n: number }
  place: { n: number; title: string }
  onPage: { page: number }
  allFromTemplate: { type: string; count: number }
  allPlaced: { count: number }
  missing: { count: number }
  addedPage: { reference: string }
  moved: { page: number }
}>({
  title: { id: 'memoSign.title', defaultMessage: 'Places for signatures · {subject}' },
  now: { id: 'memoSign.now', defaultMessage: 'Now {names}' },
  step: { id: 'memoSign.step', defaultMessage: 'Step {n, number}' },
  clickHere: { id: 'memoSign.clickHere', defaultMessage: 'Click to place step {n, number} here' },
  place: { id: 'memoSign.place', defaultMessage: 'Place of step {n, number}, {title}. Move it with the arrow keys.' },
  onPage: { id: 'memoSign.onPage', defaultMessage: 'Placed on page {page, number}.' },
  allFromTemplate: {
    id: 'memoSign.allFromTemplate',
    defaultMessage:
      '{count, plural, one {The {type} template already has a place for the approver’s signature.} other {The {type} template already has a place for each of the # approvers.}}',
  },
  allPlaced: {
    id: 'memoSign.allPlaced',
    defaultMessage:
      '{count, plural, one {The approver has a place to sign on the document.} other {Each of the # approvers has a place to sign on the document.}}',
  },
  missing: {
    id: 'memoSign.missing',
    defaultMessage:
      '{count, plural, one {# approver has no place. You can still submit: their signature goes on a page added at the end.} other {# approvers have no place. You can still submit: their signatures go on a page added at the end.}}',
  },
  addedPage: { id: 'memoSign.addedPage', defaultMessage: 'Signatures for {reference}' },
  moved: { id: 'memoSign.moved', defaultMessage: 'Moved, on page {page, number}.' },
})
