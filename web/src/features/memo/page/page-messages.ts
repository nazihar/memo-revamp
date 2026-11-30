import { defineMessages, type NoMessageValues } from 'react-intl'

/*
 * The memo page frame's words (redesign E05 T7): the `memoPage` catalogue part, which loads under `/memos` (research
 * Q6). Each later part of the page keeps its own `*-messages.ts` with `memoPage.*` ids.
 */

export const pm = defineMessages<{
  backInbox: NoMessageValues
  backSearch: NoMessageValues
  backHome: NoMessageValues
  backNotifications: NoMessageValues
  backCommittee: { committee: string }
  backCommittees: Record<string, string>
  backToMemo: NoMessageValues
  sections: NoMessageValues
  tabOverview: NoMessageValues
  tabNotes: NoMessageValues
  tabAttachments: NoMessageValues
  tabLinks: NoMessageValues
  tabHistory: NoMessageValues
  parts: NoMessageValues
  about: NoMessageValues
  round: { round: number }
  watch: NoMessageValues
  watching: NoMessageValues
  watchingBecause: { reason: string }
  editDetails: NoMessageValues
  closeMemo: NoMessageValues
  moreOptions: { reference: string }
  claim: NoMessageValues
  claimHint: NoMessageValues
  release: NoMessageValues
  releaseHint: NoMessageValues
  reclassify: NoMessageValues
  historyOnNotes: NoMessageValues
  openNotes: NoMessageValues
}>({
  backInbox: { id: 'memoPage.back.inbox', defaultMessage: 'Back to Inbox' },
  backSearch: { id: 'memoPage.back.search', defaultMessage: 'Back to Search' },
  backHome: { id: 'memoPage.back.home', defaultMessage: 'Back to Home' },
  backNotifications: { id: 'memoPage.back.notifications', defaultMessage: 'Back to Notifications' },
  backCommittee: { id: 'memoPage.back.committee', defaultMessage: 'Back to {committee}' },
  backCommittees: { id: 'memoPage.back.committees', defaultMessage: 'Back to {Forums}' },
  backToMemo: { id: 'memoPage.back.memo', defaultMessage: 'Back to the memo' },
  sections: { id: 'memoPage.tabs', defaultMessage: 'Parts of the memo' },
  tabOverview: { id: 'memoPage.tab.overview', defaultMessage: 'Overview' },
  tabNotes: { id: 'memoPage.tab.notes', defaultMessage: 'Note sheet' },
  tabAttachments: { id: 'memoPage.tab.attachments', defaultMessage: 'Attachments' },
  tabLinks: { id: 'memoPage.tab.links', defaultMessage: 'Linked memos' },
  tabHistory: { id: 'memoPage.tab.history', defaultMessage: 'History' },
  parts: { id: 'memoPage.parts', defaultMessage: 'More about this memo' },
  about: { id: 'memoPage.aside', defaultMessage: 'Status and people' },
  round: { id: 'memoPage.round', defaultMessage: 'Round {round}' },
  watch: { id: 'memoPage.watch', defaultMessage: 'Watch' },
  watching: { id: 'memoPage.watching', defaultMessage: 'Watching' },
  watchingBecause: { id: 'memoPage.watching.because', defaultMessage: 'You get its updates: {reason}.' },
  editDetails: { id: 'memoPage.editDetails', defaultMessage: 'Edit details' },
  closeMemo: { id: 'memoPage.closeMemo', defaultMessage: 'Close memo' },
  moreOptions: { id: 'memoPage.moreOptions', defaultMessage: 'More options for {reference}' },
  claim: { id: 'memoPage.claim', defaultMessage: 'Claim' },
  claimHint: { id: 'memoPage.claim.hint', defaultMessage: 'Others can act on this too' },
  release: { id: 'memoPage.release', defaultMessage: 'Release' },
  releaseHint: { id: 'memoPage.release.hint', defaultMessage: 'Let others take it' },
  reclassify: { id: 'memoPage.reclassify', defaultMessage: 'Raise classification' },
  historyOnNotes: {
    id: 'memoPage.history.onNotes',
    defaultMessage: 'Every decision and note, round by round, is on the note sheet.',
  },
  openNotes: { id: 'memoPage.history.openNotes', defaultMessage: 'Open note sheet' },
})
