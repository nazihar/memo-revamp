import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/**
 * Texts of a paper's page (the `Paper` board, 2026-12-16): where the paper stands, its cover sheet and meeting pack, the
 * memo beside it, and the triage actions. Triage dialogs, statuses and the timeline keep their own texts.
 */
export const ppm = defineMessages({
  whereItStands: { id: 'paperPage.whereItStands', defaultMessage: 'Where the paper stands' },
  waitingForYou: { id: 'paperPage.queued.you', defaultMessage: 'Waiting for you to triage' },
  waitingForSecretary: { id: 'paperPage.queued.secretary', defaultMessage: 'Waiting for the secretary to triage' },
  waitingTooLong: { id: 'paperPage.queued.tooLong', defaultMessage: 'Waiting too long for triage' },
  accepted: { id: 'paperPage.accepted', defaultMessage: 'Accepted, not on an agenda yet' },
  deferredLater: { id: 'paperPage.deferred.later', defaultMessage: 'Deferred to a later meeting' },
  declined: { id: 'paperPage.declined', defaultMessage: 'Declined' },
  withdrawn: { id: 'paperPage.withdrawn', defaultMessage: 'Withdrawn with the memo' },
  late: { id: 'paperPage.late', defaultMessage: 'Late' },
  openMeeting: { id: 'paperPage.openMeeting', defaultMessage: 'Open the meeting' },
  openMemo: { id: 'paperPage.openMemo', defaultMessage: 'Open the memo' },
  more: { id: 'paperPage.more', defaultMessage: 'More triage actions' },
  triage: { id: 'paperPage.triage', defaultMessage: 'Triage' },
  cover: { id: 'paperPage.cover', defaultMessage: 'Cover sheet' },
  coverLead: { id: 'paperPage.cover.lead', defaultMessage: 'What the meeting sees about this paper.' },
  edit: { id: 'paperPage.cover.edit', defaultMessage: 'Edit' },
  targetMeeting: { id: 'paperPage.cover.target', defaultMessage: 'Target meeting' },
  pack: { id: 'paperPage.pack', defaultMessage: 'The meeting pack' },
  packLead: {
    id: 'paperPage.pack.lead',
    defaultMessage: 'What members get when it goes on an agenda: the memo, then its attachments.',
  },
  packLeadDone: {
    id: 'paperPage.pack.leadDone',
    defaultMessage: 'What members got with it: the memo, then its attachments.',
  },
  packHint: { id: 'paperPage.pack.hint', defaultMessage: 'You can leave annexes out when you place it on an agenda.' },
  packEmpty: { id: 'paperPage.pack.empty', defaultMessage: 'The memo has no document or attachments yet.' },
  open: { id: 'paperPage.pack.open', defaultMessage: 'Open' },
  attachment: { id: 'paperPage.pack.attachment', defaultMessage: 'Attachment' },
  restrictedFile: { id: 'paperPage.pack.restricted', defaultMessage: 'Restricted: you are not cleared for this file' },
  theMemo: { id: 'paperPage.memo', defaultMessage: 'The memo' },
  number: { id: 'paperPage.memo.number', defaultMessage: 'Number' },
  notNumbered: { id: 'paperPage.memo.notNumbered', defaultMessage: 'Not numbered yet' },
  type: { id: 'paperPage.memo.type', defaultMessage: 'Type' },
  classification: { id: 'paperPage.memo.classification', defaultMessage: 'Classification' },
  from: { id: 'paperPage.memo.from', defaultMessage: 'From' },
  soFar: { id: 'paperPage.soFar', defaultMessage: 'The paper so far' },
  earlier: { id: 'paperPage.earlier', defaultMessage: 'Open the earlier paper' },
  sentBefore: { id: 'paperPage.sentBefore', defaultMessage: 'It was sent before: this paper follows an earlier one.' },
  returnedLineAuthor: {
    id: 'paperPage.returned.lineAuthor',
    defaultMessage: 'Change the memo and send it again: a new paper comes here, linked to this one.',
  },
  returnedLine: {
    id: 'paperPage.returned.line',
    defaultMessage:
      'The memo is back with its author. When they send it again, a new paper comes here, linked to this one.',
  },
  memoCarriesOn: {
    id: 'paperPage.memoCarriesOn',
    defaultMessage: 'The memo was sent for discussion. Its approvals carry on, whatever is decided here.',
  },
  declinedLine: { id: 'paperPage.declined.line', defaultMessage: 'The memo went back to its author with this reason.' },
  membersRead: {
    id: 'paperPage.accepted.membersRead',
    defaultMessage: 'Members read it once the agenda is published.',
  },
  waitsInTray: { id: 'paperPage.accepted.tray', defaultMessage: 'It is with the papers waiting for a meeting.' },
  returnedToYou: { id: 'paperPage.returnedToYou', defaultMessage: 'Returned to you for more information' },
  backToMemo: { id: 'paperPage.backToMemo', defaultMessage: 'Back to the memo' },
  movedOn: { id: 'paperPage.decided.movedOn', defaultMessage: 'The memo has moved on.' },
  lateCHAIR_APPROVAL: {
    id: 'paperPage.late.chair',
    defaultMessage: 'Putting it on that agenda needs the chair’s agreement.',
  },
  lateBLOCK: { id: 'paperPage.late.block', defaultMessage: 'It can only go on a later meeting.' },
  lateALLOW: { id: 'paperPage.late.allow', defaultMessage: 'It can still go on that agenda, marked late.' },
})

/** Texts that name the committee in the organisation's words (ADR-0032). */
export const ppt = defineMessages<{
  withSecretary: TermValues
  queuedAuthor: TermValues
  keepsWaiting: TermValues
  referred: TermValues
  referredLine: TermValues
  withdrawnLine: TermValues
}>({
  withSecretary: { id: 'paperPage.queued.author', defaultMessage: 'With the {forum}’s secretary' },
  queuedAuthor: {
    id: 'paperPage.queued.authorLine',
    defaultMessage:
      'The secretary checks it and puts it on a meeting’s agenda. Your memo waits for the {forum}’s decision.',
  },
  keepsWaiting: { id: 'paperPage.keepsWaiting', defaultMessage: 'The memo keeps waiting for the {forum}’s decision.' },
  referred: { id: 'paperPage.referred', defaultMessage: '{forumGender, select, other {Referred to another {forum}}}' },
  referredLine: { id: 'paperPage.referred.line', defaultMessage: 'The memo now waits for a decision there.' },
  withdrawnLine: {
    id: 'paperPage.withdrawn.line',
    defaultMessage: 'Its author withdrew the memo, so the {forum} will not consider it.',
  },
})

/** Texts with values. */
export const ppv = defineMessages<{
  paperFor: { name: string }
  from: { name: string }
  sent: { date: string; days: number }
  sentOn: { date: string }
  nextMeeting: { name: string; date: string }
  reminded: { date: string }
  lateFor: { date: string }
  onAgenda: { name: string; date: string }
  item: { number: string }
  acceptedBy: { name: string; date: string }
  deferredTo: { date: string }
  byOn: { name: string; date: string }
  decided: { date: string; outcome: string }
  decidedAt: { name: string }
  returnedTo: { name: string }
  memoVersion: { version: number; size: string }
  attachmentSize: { size: string }
  more: { name: string }
}>({
  paperFor: { id: 'paperPage.paperFor', defaultMessage: 'Paper for the {name}' },
  from: { id: 'paperPage.fromName', defaultMessage: 'From {name}' },
  sent: {
    id: 'paperPage.sent',
    defaultMessage: 'Sent {date}, {days, plural, =0 {today} one {# day ago} other {# days ago}}.',
  },
  sentOn: { id: 'paperPage.sentOn', defaultMessage: 'Sent {date}.' },
  nextMeeting: { id: 'paperPage.nextMeeting', defaultMessage: 'Next meeting: {name} on {date}.' },
  reminded: { id: 'paperPage.reminded', defaultMessage: 'The secretaries were reminded on {date}.' },
  lateFor: { id: 'paperPage.lateFor', defaultMessage: 'Late for the next meeting: its papers were due on {date}.' },
  onAgenda: { id: 'paperPage.onAgenda', defaultMessage: 'On the agenda of {name}, {date}' },
  item: { id: 'paperPage.item', defaultMessage: 'Item {number}.' },
  acceptedBy: { id: 'paperPage.acceptedBy', defaultMessage: 'Accepted by {name} on {date}.' },
  deferredTo: { id: 'paperPage.deferredTo', defaultMessage: 'Deferred to a meeting on or after {date}' },
  byOn: { id: 'paperPage.byOn', defaultMessage: 'By {name} on {date}.' },
  decided: { id: 'paperPage.decided', defaultMessage: 'Decided on {date}: {outcome}' },
  decidedAt: { id: 'paperPage.decidedAt', defaultMessage: 'At {name}.' },
  returnedTo: { id: 'paperPage.returnedTo', defaultMessage: 'Returned to {name} for more information' },
  memoVersion: { id: 'paperPage.pack.memoVersion', defaultMessage: 'The memo, version {version, number} · {size}' },
  attachmentSize: { id: 'paperPage.pack.attachmentSize', defaultMessage: 'Attachment · {size}' },
  more: { id: 'paperPage.moreFor', defaultMessage: 'More triage actions for {name}' },
})
