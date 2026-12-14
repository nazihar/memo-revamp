import { defineMessages, type NoMessageValues } from 'react-intl'

/**
 * Next task (redesign E05 T13, design §8; the `Memo` board's queue and "Open my next task after this"), in the memo
 * page's catalogue part.
 */
export const nm = defineMessages<{
  nav: NoMessageValues
  noPrevious: NoMessageValues
  noNext: NoMessageValues
  box: NoMessageValues
  last: NoMessageValues
  lastToast: NoMessageValues
  openNext: NoMessageValues
}>({
  nav: { id: 'memoPage.next.nav', defaultMessage: 'Your tasks' },
  noPrevious: { id: 'memoPage.next.noPrevious', defaultMessage: 'No previous task: this is the first' },
  noNext: { id: 'memoPage.next.noNext', defaultMessage: 'No next task: this is the last' },
  box: { id: 'memoPage.next.box', defaultMessage: 'Open my next task after this' },
  last: { id: 'memoPage.next.last', defaultMessage: 'This is the last memo waiting for you.' },
  lastToast: { id: 'memoPage.next.lastToast', defaultMessage: 'That was the last one: nothing else waits for you.' },
  openNext: { id: 'memoPage.next.openNext', defaultMessage: 'Open next task' },
})

export const nmv = defineMessages<{
  position: { position: number; total: number }
  previous: { subject: string }
  next: { subject: string }
  hint: { subject: string; position: number; total: number }
  hintNoPlace: { subject: string }
  done: { kind: string; reference: string }
  opening: { subject: string }
}>({
  position: { id: 'memoPage.next.position', defaultMessage: '{position} of {total} waiting for you' },
  previous: { id: 'memoPage.next.previous', defaultMessage: 'Previous task: {subject}' },
  next: { id: 'memoPage.next.next', defaultMessage: 'Next task: {subject}' },
  hint: { id: 'memoPage.next.hint', defaultMessage: 'Next: {subject} ({position} of {total} waiting for you)' },
  hintNoPlace: { id: 'memoPage.next.hint.noPlace', defaultMessage: 'Next: {subject}' },
  /** The decision just made, in the past tense: the toast's first sentence. */
  done: {
    id: 'memoPage.next.done',
    defaultMessage:
      '{kind, select, approve {Approved {reference}.} recommend {Recommended {reference}.} return {Returned {reference}.} reject {Rejected {reference}.} sendBack {Sent {reference} back.} forward {Forwarded {reference}.} answer {Answered the question on {reference}.} opinion {Gave your opinion on {reference}.} recuse {Stood aside from {reference}.} other {Done: {reference}.}}',
  },
  opening: { id: 'memoPage.next.opening', defaultMessage: 'Opening your next task: {subject}.' },
})
