import { defineMessages } from 'react-intl'

/**
 * Texts of the live meeting (Phase 5 E07 T6, board B8): the presenter strip, the "Now" badge, following the meeting and
 * the live status in the header. In the `meetingPage` catalogue part (loaded on `/meetings` pages).
 */
export const lvm = defineMessages({
  live: { id: 'meetingPage.live.status.live', defaultMessage: 'Live' },
  polling: { id: 'meetingPage.live.status.polling', defaultMessage: 'Updates every 15 seconds' },
  strip: { id: 'meetingPage.live.strip', defaultMessage: 'The item in progress' },
  previous: { id: 'meetingPage.live.previous', defaultMessage: 'Previous item' },
  next: { id: 'meetingPage.live.next', defaultMessage: 'Next item' },
  make: { id: 'meetingPage.live.make', defaultMessage: 'Make this the current item' },
  noneYet: { id: 'meetingPage.live.noneYet', defaultMessage: 'No item is in progress yet.' },
  now: { id: 'meetingPage.live.now', defaultMessage: 'Now' },
  follow: { id: 'meetingPage.live.follow', defaultMessage: 'Follow the meeting' },
  followHint: {
    id: 'meetingPage.live.followHint',
    defaultMessage: 'The page moves to the item in progress. It stops when you scroll or open a paper.',
  },
  goToIt: { id: 'meetingPage.live.goToIt', defaultMessage: 'Go to it' },
  chairing: {
    id: 'meetingPage.live.chairing',
    defaultMessage:
      'You chair this meeting and are recorded as present, so you move the item in progress; so do the secretaries.',
  },
  presiding: {
    id: 'meetingPage.live.presiding',
    defaultMessage: 'You preside as vice-chair, so you move the item in progress; so do the secretaries.',
  },
  presidingRecused: {
    id: 'meetingPage.live.presidingRecused',
    defaultMessage:
      'You are recused from this item, so you do not preside over it: the vice-chair or a secretary moves the meeting on. You preside again from the next item.',
  },
  recusedTitle: { id: 'meetingPage.live.recused.title', defaultMessage: 'This item is in progress now.' },
  recusedLine: {
    id: 'meetingPage.live.recused.line',
    defaultMessage: 'You will be asked to leave the room for this item. Its papers are not shown to you.',
  },
  NOT_PRESENTER: {
    id: 'meetingPage.live.refused.notPresenter',
    defaultMessage: 'Only the secretaries and the chair presiding move the meeting on.',
  },
  WRONG_STATE: {
    id: 'meetingPage.live.refused.wrongState',
    defaultMessage: 'The meeting is not in progress, so the item cannot be changed.',
  },
  failed: { id: 'meetingPage.live.refused.failed', defaultMessage: 'The item was not changed. Try again.' },
})

export const lvmv = defineMessages<{
  nowNumbered: { number: string; title: string }
  nowTitle: { title: string }
  movedByChair: { time: string }
  movedByViceChair: { time: string }
  movedBy: { name: string; time: string }
  movedByYou: { time: string }
  staleChair: { item: string }
  staleViceChair: { item: string }
  staleSecretary: { name: string; item: string }
  staleOther: { name: string; item: string }
  staleLine: { item: string }
  chip: { item: string }
  announce: { item: string; title: string }
  makeNamed: { item: string }
}>({
  nowNumbered: { id: 'meetingPage.live.nowNumbered', defaultMessage: 'Now: item {number} — {title}' },
  nowTitle: { id: 'meetingPage.live.nowTitle', defaultMessage: 'Now: {title}' },
  movedByChair: { id: 'meetingPage.live.movedBy.chair', defaultMessage: 'Moved by the chair, {time}' },
  movedByViceChair: { id: 'meetingPage.live.movedBy.viceChair', defaultMessage: 'Moved by the vice-chair, {time}' },
  movedBy: { id: 'meetingPage.live.movedBy.name', defaultMessage: 'Moved by {name}, {time}' },
  movedByYou: { id: 'meetingPage.live.movedBy.you', defaultMessage: 'Moved by you, {time}' },
  staleChair: { id: 'meetingPage.live.stale.chair', defaultMessage: 'The chair moved to item {item}.' },
  staleViceChair: { id: 'meetingPage.live.stale.viceChair', defaultMessage: 'The vice-chair moved to item {item}.' },
  staleSecretary: {
    id: 'meetingPage.live.stale.secretary',
    defaultMessage: '{name}, the secretary, moved to item {item}.',
  },
  staleOther: { id: 'meetingPage.live.stale.other', defaultMessage: '{name} moved to item {item}.' },
  staleLine: {
    id: 'meetingPage.live.stale.line',
    defaultMessage: 'Your move was not made. The strip shows item {item}.',
  },
  chip: { id: 'meetingPage.live.chip', defaultMessage: 'Now: item {item}' },
  announce: { id: 'meetingPage.live.announce', defaultMessage: 'Now: item {item}, {title}' },
  makeNamed: { id: 'meetingPage.live.makeNamed', defaultMessage: 'Make item {item} the current item' },
})
