import { defineMessages } from 'react-intl'

/**
 * The decision dialogs' own words (E05 design §7, the `MemoDialogs` board), in the `memoPage` catalogue part. Titles,
 * leads, buttons and the labels the app already had stay in `memo-messages.ts` (frozen, design §18).
 */
export const dm = defineMessages({
  conflict: {
    id: 'memoPage.decide.conflict',
    defaultMessage: 'This memo changed meanwhile. It has been reloaded; check it and try again.',
  },
  saveAndApprove: { id: 'memoPage.decide.saveAndApprove', defaultMessage: 'Save and approve' },
  whatGoesOn: { id: 'memoPage.decide.whatGoesOn', defaultMessage: 'What goes on the memo' },
  stepUpCancelled: {
    id: 'memoPage.decide.stepUpCancelled',
    defaultMessage: 'You did not confirm it is you, so nothing was sent.',
  },
  remarkHint: {
    id: 'memoPage.decide.remark.hint',
    defaultMessage: 'Goes on the note sheet with your name and position.',
  },
  reason: { id: 'memoPage.decide.reason', defaultMessage: 'Reason' },
  coveringNote: { id: 'memoPage.decide.coveringNote', defaultMessage: 'Covering note' },
  closingRemark: { id: 'memoPage.decide.closingRemark', defaultMessage: 'Closing remark' },
  keepIt: { id: 'memoPage.decide.discard.keep', defaultMessage: 'Keep it' },
  placeholderNoteSheet: {
    id: 'memoPage.decide.placeholder.noteSheet',
    defaultMessage: 'Add a remark for the note sheet…',
  },
  placeholderReturn: { id: 'memoPage.decide.placeholder.return', defaultMessage: 'What needs to change…' },
  placeholderReject: { id: 'memoPage.decide.placeholder.reject', defaultMessage: 'Why it is rejected…' },
  placeholderSendBack: { id: 'memoPage.decide.placeholder.sendBack', defaultMessage: 'Why it needs another look…' },
  placeholderForward: { id: 'memoPage.decide.placeholder.forward', defaultMessage: 'Why you are handing it on…' },
  placeholderDelegate: { id: 'memoPage.decide.placeholder.delegate', defaultMessage: 'Anything they should know…' },
  placeholderAsk: { id: 'memoPage.decide.placeholder.ask', defaultMessage: 'Your question…' },
  placeholderRefer: { id: 'memoPage.decide.placeholder.refer', defaultMessage: 'What you want their view on…' },
  placeholderAnswer: { id: 'memoPage.decide.placeholder.answer', defaultMessage: 'Your answer…' },
  placeholderOpinion: { id: 'memoPage.decide.placeholder.opinion', defaultMessage: 'Your opinion…' },
  placeholderRecuse: { id: 'memoPage.decide.placeholder.recuse', defaultMessage: 'Your interest in this memo…' },
})

export const dmv = defineMessages<{
  count: { count: number; max: number }
  chosen: { count: number; max: number }
  asked: { name: string; time: string }
  askedOpinions: { name: string; time: string }
}>({
  count: { id: 'memoPage.decide.remark.count', defaultMessage: '{count, number} / {max, number}' },
  chosen: { id: 'memoPage.decide.refer.chosen', defaultMessage: '{count, number} of {max, number} chosen.' },
  asked: { id: 'memoPage.decide.asked', defaultMessage: '{name} asked · {time}' },
  askedOpinions: { id: 'memoPage.decide.askedOpinions', defaultMessage: '{name} asked for opinions · {time}' },
})
