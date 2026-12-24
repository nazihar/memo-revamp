import { defineMessages } from 'react-intl'

/**
 * The Inbox's memo lists (2026-12-14): Drafts, Ongoing and Ended, and Waiting for you's memos sent back. In the `inbox`
 * catalogue part.
 */
export const lm = defineMessages({
  noun: { id: 'inbox.memos.noun', defaultMessage: 'memos' },
  draftsNoun: { id: 'inbox.memos.drafts.noun', defaultMessage: 'drafts' },
  colMemo: { id: 'inbox.memos.col.memo', defaultMessage: 'Memo' },
  colPart: { id: 'inbox.memos.col.part', defaultMessage: 'Your part' },
  colWhere: { id: 'inbox.memos.col.where', defaultMessage: 'Where it is now' },
  colUpdated: { id: 'inbox.memos.col.updated', defaultMessage: 'Latest change' },
  colEdited: { id: 'inbox.memos.col.edited', defaultMessage: 'Last edited' },
  colStartedBy: { id: 'inbox.memos.col.startedBy', defaultMessage: 'Started by' },
  colType: { id: 'inbox.memos.col.type', defaultMessage: 'Type' },
  colOutcome: { id: 'inbox.memos.col.outcome', defaultMessage: 'Outcome' },
  colEnded: { id: 'inbox.memos.col.ended', defaultMessage: 'Ended' },
  colUpdates: { id: 'inbox.memos.col.updates', defaultMessage: 'Updates' },
  you: { id: 'inbox.memos.you', defaultMessage: 'You' },
  nobody: { id: 'inbox.memos.nobody', defaultMessage: 'Nobody yet' },

  discarded: { id: 'inbox.memos.discarded', defaultMessage: 'Discarded drafts' },
  discardedLead: {
    id: 'inbox.memos.discarded.lead',
    defaultMessage:
      'Drafts that were discarded, by you or by someone you co-write with. Their author can restore them.',
  },
  discardedRegion: { id: 'inbox.memos.discarded.region', defaultMessage: 'Search and filter discarded drafts' },
  colDiscarded: { id: 'inbox.memos.col.discarded', defaultMessage: 'Discarded' },
  colRestore: { id: 'inbox.memos.col.restore', defaultMessage: 'Restore' },
  restore: { id: 'inbox.memos.restore', defaultMessage: 'Restore' },
  backToDrafts: { id: 'inbox.memos.discarded.back', defaultMessage: 'Back to Drafts' },
  emptyDiscarded: { id: 'inbox.memos.empty.discarded', defaultMessage: 'No discarded drafts' },
  emptyDiscardedText: {
    id: 'inbox.memos.empty.discarded.text',
    defaultMessage: 'A draft you discard stays here, and you can restore it.',
  },
  draftsRegion: { id: 'inbox.memos.drafts.region', defaultMessage: 'Search and filter your drafts' },
  ongoingRegion: { id: 'inbox.memos.ongoing.region', defaultMessage: 'Search and filter ongoing memos' },
  endedRegion: { id: 'inbox.memos.ended.region', defaultMessage: 'Search and filter ended memos' },
  words: { id: 'inbox.memos.words', defaultMessage: 'Search memos' },
  wordsPlaceholder: { id: 'inbox.memos.words.placeholder', defaultMessage: 'Search subject or reference…' },
  filterBy: { id: 'inbox.memos.filter.by', defaultMessage: 'Started by' },
  byMe: { id: 'inbox.memos.filter.by.me', defaultMessage: 'You' },
  byOthers: { id: 'inbox.memos.filter.by.others', defaultMessage: 'Someone else, you co-write it' },
  filterPart: { id: 'inbox.memos.filter.part', defaultMessage: 'Your part' },
  partWrote: { id: 'inbox.memos.filter.part.wrote', defaultMessage: 'I wrote' },
  partDecided: { id: 'inbox.memos.filter.part.decided', defaultMessage: 'I decided' },
  partOpinion: { id: 'inbox.memos.filter.part.opinion', defaultMessage: 'Opinion or answer' },
  partCopy: { id: 'inbox.memos.filter.part.copy', defaultMessage: 'Copy or shared' },
  partMentioned: { id: 'inbox.memos.filter.part.mentioned', defaultMessage: 'Mentioned' },
  partCommittee: { id: 'inbox.memos.filter.part.committee', defaultMessage: 'Committee' },
  filterStatus: { id: 'inbox.memos.filter.status', defaultMessage: 'Status' },
  filterOutcome: { id: 'inbox.memos.filter.outcome', defaultMessage: 'Outcome' },
  filterUpdates: { id: 'inbox.memos.filter.updates', defaultMessage: 'Updates' },
  updatesOn: { id: 'inbox.memos.filter.updates.on', defaultMessage: 'Watching' },
  updatesOff: { id: 'inbox.memos.filter.updates.off', defaultMessage: 'Not watching' },
  filterEnded: { id: 'inbox.memos.filter.ended', defaultMessage: 'Ended' },
  ended30: { id: 'inbox.memos.filter.ended.30', defaultMessage: 'In the last 30 days' },
  ended90: { id: 'inbox.memos.filter.ended.90', defaultMessage: 'In the last 90 days' },
  ended365: { id: 'inbox.memos.filter.ended.365', defaultMessage: 'In the last year' },
  showAll: { id: 'inbox.memos.filters.showAll', defaultMessage: 'Show memos' },
  noMatch: { id: 'inbox.memos.noMatch', defaultMessage: 'Nothing matches.' },
  noMatchText: { id: 'inbox.memos.noMatch.text', defaultMessage: 'Try other words, or clear the filters.' },

  emptyDrafts: { id: 'inbox.memos.empty.drafts', defaultMessage: 'No drafts' },
  emptyDraftsText: {
    id: 'inbox.memos.empty.drafts.text',
    defaultMessage: 'Memos you start or co-write stay here until they are sent.',
  },
  emptyOngoing: { id: 'inbox.memos.empty.ongoing', defaultMessage: 'Nothing ongoing' },
  emptyOngoingText: {
    id: 'inbox.memos.empty.ongoing.text',
    defaultMessage: 'Memos you have a part in show here while they move, whether or not you watch them.',
  },
  emptyEnded: { id: 'inbox.memos.empty.ended', defaultMessage: 'Nothing has ended yet' },
  emptyEndedText: {
    id: 'inbox.memos.empty.ended.text',
    defaultMessage: 'Memos you had a part in stay here once they are decided, withdrawn or closed.',
  },

  partINITIATOR: { id: 'inbox.memos.part.initiator', defaultMessage: 'You started it' },
  partCOAUTHOR: { id: 'inbox.memos.part.coauthor', defaultMessage: 'You co-write it' },
  partAPPROVER: { id: 'inbox.memos.part.approver', defaultMessage: 'Decider' },
  partOPINION: { id: 'inbox.memos.part.opinion', defaultMessage: 'Opinion' },
  partCOPY: { id: 'inbox.memos.part.copy', defaultMessage: 'Copy' },
  partSHARED: { id: 'inbox.memos.part.shared', defaultMessage: 'Shared with you' },
  partNOTIFIED: { id: 'inbox.memos.part.notified', defaultMessage: 'Kept informed' },
  partCOMMITTEE: { id: 'inbox.memos.part.committee', defaultMessage: 'Committee' },
  waiting: { id: 'inbox.memos.waiting', defaultMessage: 'Waiting for you' },
  mentioned: { id: 'inbox.memos.mentioned', defaultMessage: 'You were mentioned' },

  watch: { id: 'inbox.memos.watch', defaultMessage: 'Watch: get this memo’s updates' },
  watching: { id: 'inbox.memos.watching', defaultMessage: 'Watching: you get its updates. Click to stop.' },
  watchStarted: { id: 'inbox.memos.watch.started', defaultMessage: 'You’ll get this memo’s updates.' },
  watchStopped: { id: 'inbox.memos.watch.stopped', defaultMessage: 'You won’t get this memo’s updates any more.' },
  watchFailed: { id: 'inbox.memos.watch.failed', defaultMessage: 'That didn’t work. Try again.' },

  sentBackToYou: { id: 'inbox.memos.sentBackToYou', defaultMessage: 'Sent back to you' },
})

/** The memo lists' words with values. */
export const lmv = defineMessages<{
  show: { count: number }
  lastAction: { action: string; date: string }
  where: { step: string; names: string }
  withForum: { committee: string }
  sentBackTo: { name: string }
  watchName: { name: string }
  startedBy: { name: string }
  discardedLink: { count: number }
  restoreNamed: { subject: string }
}>({
  show: { id: 'inbox.memos.filters.show', defaultMessage: 'Show {count, plural, one {# memo} other {# memos}}' },
  lastAction: {
    id: 'inbox.memos.lastAction',
    defaultMessage:
      '{action, select, APPROVE {You approved it} RECOMMEND {You recommended it} REJECT {You rejected it} RETURN {You returned it} SEND_BACK {You sent it back} OPINION {You gave your opinion} ANSWER {You answered} ASK {You asked a question} FORWARD {You passed it on} DELEGATE {You delegated it} REFER {You referred it} SUBMIT {You sent it} RESUBMIT {You sent it again} WITHDRAW {You withdrew it} RECUSE {You stepped aside} other {You acted on it}} · {date}',
  },
  where: { id: 'inbox.memos.where', defaultMessage: '{step}: {names}' },
  withForum: { id: 'inbox.memos.withForum', defaultMessage: 'With {committee}' },
  sentBackTo: { id: 'inbox.memos.sentBackTo', defaultMessage: 'Sent back to {name}' },
  discardedLink: {
    id: 'inbox.memos.discarded.link',
    defaultMessage: 'Discarded drafts ({count, number})',
  },
  restoreNamed: { id: 'inbox.memos.restore.named', defaultMessage: 'Restore {subject}' },
  watchName: { id: 'inbox.memos.watch.name', defaultMessage: 'Watch {name}' },
  startedBy: { id: 'inbox.memos.startedBy', defaultMessage: 'Started by {name}' },
})
