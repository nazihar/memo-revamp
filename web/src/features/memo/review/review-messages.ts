import { defineMessages } from 'react-intl'

/*
 * The words of the page while the memo is in review, for everyone but its authors (the `Memo` board, 2026-12-14): the
 * banner that says what is asked of the reader, what a decision does next, and the approvals so far. The `memoPage`
 * catalogue part, which loads under `/memos`.
 */

export const rvm = defineMessages({
  waitingForYou: { id: 'memoPage.review.waitingForYou', defaultMessage: 'Waiting for your decision' },
  waitingForAnswer: {
    id: 'memoPage.review.waitingForAnswer',
    defaultMessage: 'Waiting for an answer to your question',
  },
  whatYouAreAsked: { id: 'memoPage.review.whatYouAreAsked', defaultMessage: 'What you are asked' },
  approvalsSoFar: { id: 'memoPage.review.approvalsSoFar', defaultMessage: 'The approvals so far' },
  lastApprover: {
    id: 'memoPage.review.lastApprover',
    defaultMessage: 'You are the last approver: approving ends the approval, and the final record is made.',
  },
  lastApproverShort: { id: 'memoPage.review.lastApproverShort', defaultMessage: 'You are the last approver.' },
  claim: { id: 'memoPage.review.claim', defaultMessage: 'Claim' },
  release: { id: 'memoPage.review.release', defaultMessage: 'Release' },
})

export const rvmv = defineMessages<{
  withYouSince: { time: string }
  askedOpinion: { name: string }
  askedQuestion: { name: string }
  sendsTo: { kind: 'RECOMMEND' | 'APPROVE'; who: string; n: number }
  sendsToShort: { kind: 'RECOMMEND' | 'APPROVE'; who: string }
  returnsTo: { name: string }
  person: { name: string; position: string }
}>({
  withYouSince: { id: 'memoPage.review.withYouSince', defaultMessage: 'with you since {time}' },
  askedOpinion: { id: 'memoPage.review.askedOpinion', defaultMessage: '{name} asked for your opinion' },
  askedQuestion: { id: 'memoPage.review.askedQuestion', defaultMessage: '{name} asked you a question' },
  sendsTo: {
    id: 'memoPage.review.sendsTo',
    defaultMessage: '{kind, select, RECOMMEND {Recommending} other {Approving}} sends it to {who} (step {n}).',
  },
  sendsToShort: {
    id: 'memoPage.review.sendsToShort',
    defaultMessage: '{kind, select, RECOMMEND {Recommending} other {Approving}} sends it to {who}.',
  },
  returnsTo: { id: 'memoPage.review.returnsTo', defaultMessage: 'Returning sends it back to {name} to change.' },
  person: { id: 'memoPage.review.person', defaultMessage: '{name}, {position}' },
})
