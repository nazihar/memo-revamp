import { defineMessages, type NoMessageValues } from 'react-intl'

/*
 * The words of People with access, Co-authors and Declared interests (redesign E05 T15, design §12): the `memoPage`
 * catalogue part, which loads under `/memos`.
 */

export const am = defineMessages<{
  title: NoMessageValues
  authors: NoMessageValues
  copies: NoMessageValues
  shared: NoMessageValues
  initiator: NoMessageValues
  coauthor: NoMessageValues
  approversToo: NoMessageValues
  approversReached: NoMessageValues
  discardedOnly: NoMessageValues
  copiesAgain: NoMessageValues
  copyNotice: NoMessageValues
  share: NoMessageValues
  copyTo: NoMessageValues
  receipts: NoMessageValues
  revoke: NoMessageValues
  sent: NoMessageValues
  notSent: NoMessageValues
  atSubmit: NoMessageValues
  afterApproval: NoMessageValues
  kindPerson: NoMessageValues
  kindPosition: NoMessageValues
  kindList: NoMessageValues
  cancel: NoMessageValues
  shareTitle: NoMessageValues
  person: NoMessageValues
  reason: NoMessageValues
  until: NoMessageValues
  shareHint: NoMessageValues
  copyTitle: NoMessageValues
  copyLead: NoMessageValues
  addPerson: NoMessageValues
  addPosition: NoMessageValues
  addList: NoMessageValues
  chooseList: NoMessageValues
  searchLists: NoMessageValues
  noLists: NoMessageValues
  addSomeone: NoMessageValues
  noCopiesYet: NoMessageValues
  save: NoMessageValues
  receiptsCaption: NoMessageValues
  approversCaption: NoMessageValues
  colPerson: NoMessageValues
  colVia: NoMessageValues
  colSent: NoMessageValues
  colOpened: NoMessageValues
  unread: NoMessageValues
  noReceipts: NoMessageValues
  receiptsFailed: NoMessageValues
  close: NoMessageValues
  coauthors: NoMessageValues
  coauthorsLead: NoMessageValues
  coauthorsLeadOthers: NoMessageValues
  coauthorsNone: NoMessageValues
  coauthorYou: NoMessageValues
  addCoauthor: NoMessageValues
  addCoauthorLead: NoMessageValues
  add: NoMessageValues
  alreadyCoauthor: NoMessageValues
  isInitiator: NoMessageValues
  interests: NoMessageValues
  interestsLead: NoMessageValues
  interestsNone: NoMessageValues
  declare: NoMessageValues
}>({
  title: { id: 'memoPage.access.title', defaultMessage: 'People with access' },
  authors: { id: 'memoPage.access.authors', defaultMessage: 'Authors' },
  copies: { id: 'memoPage.access.copies', defaultMessage: 'Copies' },
  shared: { id: 'memoPage.access.shared', defaultMessage: 'Shared with' },
  initiator: { id: 'memoPage.access.initiator', defaultMessage: 'Initiator' },
  coauthor: { id: 'memoPage.access.coauthor', defaultMessage: 'Co-author' },
  approversToo: {
    id: 'memoPage.access.approversToo',
    defaultMessage: 'Each approver can read it once it reaches them.',
  },
  approversReached: {
    id: 'memoPage.access.approversReached',
    defaultMessage: 'The approvers it reached can read it too.',
  },
  discardedOnly: { id: 'memoPage.access.discardedOnly', defaultMessage: 'Only its author can see a discarded draft.' },
  copiesAgain: {
    id: 'memoPage.access.copiesAgain',
    defaultMessage: 'Copies can be changed again if the memo comes back to you.',
  },
  copyNotice: {
    id: 'memoPage.access.copyNotice',
    defaultMessage: 'You received a copy of this memo for information. You cannot act on it.',
  },
  share: { id: 'memoPage.access.share', defaultMessage: 'Share' },
  copyTo: { id: 'memoPage.access.copyTo', defaultMessage: 'Copy to…' },
  receipts: { id: 'memoPage.access.receipts', defaultMessage: 'Copies and receipts' },
  revoke: { id: 'memoPage.access.revoke', defaultMessage: 'Revoke' },
  sent: { id: 'memoPage.access.sent', defaultMessage: 'Sent' },
  notSent: { id: 'memoPage.access.notSent', defaultMessage: 'Not sent' },
  atSubmit: { id: 'memoPage.access.atSubmit', defaultMessage: 'At submit' },
  afterApproval: { id: 'memoPage.access.afterApproval', defaultMessage: 'After approval' },
  kindPerson: { id: 'memoPage.access.kind.person', defaultMessage: 'person' },
  kindPosition: { id: 'memoPage.access.kind.position', defaultMessage: 'position' },
  kindList: { id: 'memoPage.access.kind.list', defaultMessage: 'list' },
  cancel: { id: 'memoPage.access.cancel', defaultMessage: 'Cancel' },
  shareTitle: { id: 'memoPage.share.title', defaultMessage: 'Share this memo' },
  person: { id: 'memoPage.access.person', defaultMessage: 'Person' },
  reason: { id: 'memoPage.access.reason', defaultMessage: 'Reason' },
  until: { id: 'memoPage.share.until', defaultMessage: 'Until (optional, at most a year)' },
  shareHint: {
    id: 'memoPage.share.hint',
    defaultMessage: 'Only people cleared for the memo’s classification can be chosen.',
  },
  copyTitle: { id: 'memoPage.copy.title', defaultMessage: 'Copy to' },
  copyLead: {
    id: 'memoPage.copy.lead',
    defaultMessage: 'Copies can read the memo and its notes. They cannot act on it.',
  },
  addPerson: { id: 'memoPage.copy.addPerson', defaultMessage: 'Add a person' },
  addPosition: { id: 'memoPage.copy.addPosition', defaultMessage: 'Add a position' },
  addList: { id: 'memoPage.copy.addList', defaultMessage: 'Add a distribution list' },
  chooseList: { id: 'memoPage.copy.chooseList', defaultMessage: 'Choose a list' },
  searchLists: { id: 'memoPage.copy.searchLists', defaultMessage: 'Search lists' },
  noLists: { id: 'memoPage.copy.noLists', defaultMessage: 'No lists found.' },
  addSomeone: { id: 'memoPage.copy.addSomeone', defaultMessage: 'Add a person, a position or a list.' },
  noCopiesYet: { id: 'memoPage.copy.none', defaultMessage: 'No copies yet.' },
  save: { id: 'memoPage.copy.save', defaultMessage: 'Save' },
  receiptsCaption: { id: 'memoPage.receipts.caption', defaultMessage: 'Copies' },
  approversCaption: { id: 'memoPage.receipts.approvers', defaultMessage: 'Approvers' },
  colPerson: { id: 'memoPage.receipts.col.person', defaultMessage: 'Person' },
  colVia: { id: 'memoPage.receipts.col.via', defaultMessage: 'Via' },
  colSent: { id: 'memoPage.receipts.col.sent', defaultMessage: 'Sent' },
  colOpened: { id: 'memoPage.receipts.col.opened', defaultMessage: 'Opened' },
  unread: { id: 'memoPage.receipts.unread', defaultMessage: 'Not opened yet' },
  noReceipts: { id: 'memoPage.receipts.none', defaultMessage: 'Nobody yet.' },
  receiptsFailed: { id: 'memoPage.receipts.failed', defaultMessage: 'The receipts could not be loaded.' },
  close: { id: 'memoPage.receipts.close', defaultMessage: 'Close' },
  coauthors: { id: 'memoPage.coauthors.title', defaultMessage: 'Co-authors' },
  coauthorsLead: {
    id: 'memoPage.coauthors.lead',
    defaultMessage: 'They edit the document and the attachments with you while it is a draft. Only you submit it.',
  },
  coauthorsLeadOthers: {
    id: 'memoPage.coauthors.leadOthers',
    defaultMessage: 'The initiator named them to help write the draft.',
  },
  coauthorsNone: { id: 'memoPage.coauthors.none', defaultMessage: 'Nobody yet.' },
  coauthorYou: {
    id: 'memoPage.coauthors.you',
    defaultMessage: 'You are a co-author: you can edit the document and the attachments.',
  },
  addCoauthor: { id: 'memoPage.coauthors.add', defaultMessage: 'Add a co-author' },
  addCoauthorLead: {
    id: 'memoPage.coauthors.addLead',
    defaultMessage: 'They can edit the document and the attachments while it is a draft.',
  },
  add: { id: 'memoPage.coauthors.submit', defaultMessage: 'Add' },
  alreadyCoauthor: { id: 'memoPage.coauthors.already', defaultMessage: 'Already a co-author.' },
  isInitiator: { id: 'memoPage.coauthors.initiator', defaultMessage: 'You are the memo’s author already.' },
  interests: { id: 'memoPage.interests.title', defaultMessage: 'Declared interests' },
  interestsLead: {
    id: 'memoPage.interests.lead',
    defaultMessage: 'People with an interest in this memo cannot approve it. The reason stays with the memo.',
  },
  interestsNone: { id: 'memoPage.interests.none', defaultMessage: 'Nobody has declared an interest.' },
  declare: { id: 'memoPage.interests.declare', defaultMessage: 'Declare interest' },
})

export const amv = defineMessages<{
  you: { name: string }
  copyLine: { kind: string; people: number; when: string }
  copyLineOne: { kind: string; when: string }
  notSentBecause: { status: string }
  sharedBy: { name: string }
  sharedByUntil: { name: string; date: string }
  revoke: { name: string }
  remove: { name: string }
  sendWhen: { name: string }
  outcome: { outcome: string }
  sentAt: { time: string }
  openedAt: { time: string; version: number }
  nobodyNamed: { level: string }
  interestStoodAside: { time: string }
}>({
  you: { id: 'memoPage.access.you', defaultMessage: '{name} (you)' },
  copyLine: {
    id: 'memoPage.access.copyLine',
    defaultMessage: '{kind} · {people, plural, one {# person} other {# people}} · {when}',
  },
  copyLineOne: { id: 'memoPage.access.copyLineOne', defaultMessage: '{kind} · {when}' },
  notSentBecause: {
    id: 'memoPage.access.notSentBecause',
    defaultMessage:
      'Copies due after approval are not sent: it was {status, select, REJECTED {rejected} WITHDRAWN {withdrawn} CANCELLED {cancelled} DISCARDED {discarded} other {not approved}}.',
  },
  sharedBy: { id: 'memoPage.access.sharedBy', defaultMessage: 'by {name}' },
  sharedByUntil: { id: 'memoPage.access.sharedByUntil', defaultMessage: 'by {name} · until {date}' },
  revoke: { id: 'memoPage.access.revokeName', defaultMessage: 'Revoke {name}' },
  remove: { id: 'memoPage.access.remove', defaultMessage: 'Remove {name}' },
  sendWhen: { id: 'memoPage.copy.sendWhen', defaultMessage: 'When to send to {name}' },
  outcome: {
    id: 'memoPage.receipts.outcome',
    defaultMessage: '{outcome, select, NOT_CLEARED {Not sent: not cleared} INACTIVE {Not sent: inactive} other {Sent}}',
  },
  sentAt: { id: 'memoPage.receipts.sentAt', defaultMessage: 'Sent {time}' },
  openedAt: { id: 'memoPage.receipts.openedAt', defaultMessage: 'Opened {time} (v{version, number})' },
  // E11 T6: when an interest was declared, and whether the person stood aside from their own task.
  interestStoodAside: { id: 'memoPage.interests.stoodAside', defaultMessage: '{time} · Stood aside' },
  // E05 T20: an imported memo names nobody (no author, copy, share or route).
  nobodyNamed: {
    id: 'memoPage.access.nobodyNamed',
    defaultMessage:
      'Nobody is named on this memo. People cleared for {level} whose role lets them read it can open it.',
  },
})
