import { defineMessages } from 'react-intl'

/**
 * Review rooms (Phase 5 E09, boards R1–R4; ADR-0083): the committee's Review rooms tab, a room's page for its officers
 * (set-up, invitees, the tracker and their dialogs) and for an invitee (reading and signing off). Under `rooms`, a
 * catalogue part of its own that loads with the committee and meeting pages.
 */
export const rm = defineMessages({
  tab: { id: 'rooms.tab', defaultMessage: 'Review rooms' },
  lead: {
    id: 'rooms.lead',
    defaultMessage:
      'A review room lets invited people read the papers in the secure viewer and sign off on each matter by a deadline. A sign-off is advice to the committee, not a vote.',
  },
  which: { id: 'rooms.which', defaultMessage: 'Which review rooms' },
  newRoom: { id: 'rooms.newRoom', defaultMessage: 'New review room' },
  colRoom: { id: 'rooms.col.room', defaultMessage: 'Room' },
  colState: { id: 'rooms.col.state', defaultMessage: 'State' },
  colWhen: { id: 'rooms.col.when', defaultMessage: 'When' },
  colInvitees: { id: 'rooms.col.invitees', defaultMessage: 'Invitees' },
  colSignOffs: { id: 'rooms.col.signOffs', defaultMessage: 'Sign-offs' },
  draftName: { id: 'rooms.draftName', defaultMessage: 'Draft' },
  notNumbered: { id: 'rooms.notNumbered', defaultMessage: 'Not numbered until it opens' },
  emptyOpen: { id: 'rooms.empty.open', defaultMessage: 'No open review rooms.' },
  emptyDrafts: { id: 'rooms.empty.drafts', defaultMessage: 'No drafts. Start one with New review room.' },
  emptyClosed: { id: 'rooms.empty.closed', defaultMessage: 'No closed review rooms yet.' },
  emptyMember: {
    id: 'rooms.empty.member',
    defaultMessage: 'No review rooms for you. When the secretary asks you to review papers, the room shows here.',
  },
  forYou: { id: 'rooms.forYou', defaultMessage: 'Review rooms for you' },
  review: { id: 'rooms.review', defaultMessage: 'Review' },
  listFailed: { id: 'rooms.listFailed', defaultMessage: 'The review rooms could not be loaded.' },

  stateDRAFT: { id: 'rooms.state.draft', defaultMessage: 'Draft' },
  stateOPEN: { id: 'rooms.state.open', defaultMessage: 'Open' },
  stateCLOSED: { id: 'rooms.state.closed', defaultMessage: 'Closed' },
  stateWITHDRAWN: { id: 'rooms.state.withdrawn', defaultMessage: 'Withdrawn' },

  createLead: {
    id: 'rooms.create.lead',
    defaultMessage:
      'Invited people read the papers and sign off on each matter by a deadline. It starts as a draft only the officers see.',
  },
  createSubmit: { id: 'rooms.create.submit', defaultMessage: 'Create the draft' },
  title: { id: 'rooms.create.title', defaultMessage: 'Title' },
  titleHint: {
    id: 'rooms.create.titleHint',
    defaultMessage: 'For example “Year-end credit proposals”. Only the invitees and the officers see it.',
  },
  titleRequired: { id: 'rooms.create.titleRequired', defaultMessage: 'Give it a title.' },
  classification: { id: 'rooms.create.classification', defaultMessage: 'Classification' },
  classificationHint: {
    id: 'rooms.create.classificationHint',
    defaultMessage: 'Not lower than the committee’s level, and not higher than your own clearance.',
  },
  closesOn: { id: 'rooms.closesOn', defaultMessage: 'Closes on' },
  at: { id: 'rooms.at', defaultMessage: 'At' },
  created: {
    id: 'rooms.create.done',
    defaultMessage: 'Draft created. Add its matters and invitees, then open it.',
  },
  createdNotStarted: {
    id: 'rooms.create.notStarted',
    defaultMessage: 'Draft created, but its matters could not be started. Start them on its page.',
  },
  createZone: {
    id: 'rooms.create.zone',
    defaultMessage:
      'Your organisation’s time. The committee type sets the longest a room stays open. You can change it when you open the room.',
  },
  notStarted: {
    id: 'rooms.matters.notStarted',
    defaultMessage: 'The matters of this draft were not started. Start them to add matters and papers.',
  },
  startMatters: { id: 'rooms.matters.start', defaultMessage: 'Start the matters' },
  closingPassed: { id: 'rooms.closingPassed', defaultMessage: 'Its closing time has passed' },
  closingNow: { id: 'rooms.closingNow', defaultMessage: 'now' },
  notSecretary: {
    id: 'rooms.refused.notSecretary',
    defaultMessage: 'You are not a secretary of this committee in office.',
  },

  reviewRoom: { id: 'rooms.reviewRoom', defaultMessage: 'Review room' },
  backToRooms: { id: 'rooms.backToRooms', defaultMessage: 'Back to Review rooms' },
  backHome: { id: 'rooms.backHome', defaultMessage: 'Back to Home' },
  openRoom: { id: 'rooms.openRoom', defaultMessage: 'Open the room' },
  openTitle: { id: 'rooms.openTitle', defaultMessage: 'Open the room?' },
  actionsDraft: { id: 'rooms.actionsDraft', defaultMessage: 'Actions for the draft' },
  discardDraft: { id: 'rooms.discardDraft', defaultMessage: 'Discard the draft' },
  remindPending: { id: 'rooms.remindPending', defaultMessage: 'Remind those pending' },
  extend: { id: 'rooms.extend', defaultMessage: 'Extend' },
  closeNow: { id: 'rooms.closeNow', defaultMessage: 'Close now' },
  withdraw: { id: 'rooms.withdraw', defaultMessage: 'Withdraw' },

  beforeTitle: { id: 'rooms.before.title', defaultMessage: 'Before it opens' },
  noMatters: { id: 'rooms.before.noMatters', defaultMessage: 'No matter yet: add one with its papers.' },
  noInvitees: { id: 'rooms.before.noInvitees', defaultMessage: 'Nobody invited yet.' },
  noChair: {
    id: 'rooms.before.noChair',
    defaultMessage: 'No chair’s agreement is needed. Invitees are asked to declare any interest when it opens.',
  },
  reminders: { id: 'rooms.reminders', defaultMessage: 'Reminders' },
  notReminded: { id: 'rooms.notReminded', defaultMessage: 'Nobody has been reminded by hand yet.' },
  closedLead: {
    id: 'rooms.closed.lead',
    defaultMessage: 'Invitees no longer see the documents; placed submissions went back to the tray.',
  },
  withdrawnLead: {
    id: 'rooms.withdrawn.lead',
    defaultMessage: 'Invitees were told; their sign-offs stay on the record.',
  },
  parts: { id: 'rooms.parts', defaultMessage: 'Parts of the room' },
  signOffsTab: { id: 'rooms.tab.signOffs', defaultMessage: 'Sign-offs' },

  forReview: { id: 'rooms.forReview', defaultMessage: 'For review' },
  addMatter: { id: 'rooms.addMatter', defaultMessage: 'Add a matter' },
  uploadPaper: { id: 'rooms.uploadPaper', defaultMessage: 'Upload a paper' },
  fromTray: { id: 'rooms.fromTray', defaultMessage: 'From the tray' },
  edit: { id: 'rooms.edit', defaultMessage: 'Edit' },
  remove: { id: 'rooms.remove', defaultMessage: 'Remove' },
  read: { id: 'rooms.read', defaultMessage: 'Read' },
  papers: { id: 'rooms.papers', defaultMessage: 'Papers' },
  noPaper: { id: 'rooms.noPaper', defaultMessage: 'No paper yet.' },
  noMattersYet: { id: 'rooms.noMattersYet', defaultMessage: 'No matters yet.' },
  draftNote: {
    id: 'rooms.matters.draftNote',
    defaultMessage:
      'One section, For review: no members-only items, standing items or breaks. At most 20 matters. A submission placed here goes back to the tray if the room is withdrawn or closes.',
  },
  openNote: {
    id: 'rooms.matters.openNote',
    defaultMessage:
      'Adding or replacing a paper while the room is open makes a new revision. Invitees are told what changed; sign-offs on the earlier revision stay and are marked.',
  },
  unpublished: {
    id: 'rooms.matters.unpublished',
    defaultMessage: 'Your changes are not with the invitees yet.',
  },
  publishChanges: { id: 'rooms.matters.publish', defaultMessage: 'Publish the changes' },
  matterTitle: { id: 'rooms.matter.title', defaultMessage: 'Title' },
  addMatterSubmit: { id: 'rooms.matter.add', defaultMessage: 'Add the matter' },
  whichMatter: { id: 'rooms.matter.which', defaultMessage: 'Matter' },
  continue: { id: 'rooms.continue', defaultMessage: 'Continue' },
  removeLead: {
    id: 'rooms.matter.removeLead',
    defaultMessage: 'Its papers come off the room. A submission goes back to the tray.',
  },
  keep: { id: 'rooms.keep', defaultMessage: 'Keep it' },
  trayTitle: { id: 'rooms.tray.title', defaultMessage: 'From the tray' },
  close: { id: 'rooms.close', defaultMessage: 'Close' },

  invitePeople: { id: 'rooms.invitePeople', defaultMessage: 'Invite people' },
  colName: { id: 'rooms.col.name', defaultMessage: 'Name' },
  colMember: { id: 'rooms.col.member', defaultMessage: 'Committee member' },
  colAdded: { id: 'rooms.col.added', defaultMessage: 'Added' },
  colActions: { id: 'rooms.col.actions', defaultMessage: 'Actions' },
  yes: { id: 'rooms.yes', defaultMessage: 'Yes' },
  no: { id: 'rooms.no', defaultMessage: 'No' },
  notMember: { id: 'rooms.notMember', defaultMessage: 'Not a committee member' },
  roleCHAIR: { id: 'rooms.role.chair', defaultMessage: 'Chair' },
  roleVICE_CHAIR: { id: 'rooms.role.viceChair', defaultMessage: 'Vice-chair' },
  roleSECRETARY: { id: 'rooms.role.secretary', defaultMessage: 'Secretary' },
  roleMEMBER: { id: 'rooms.role.member', defaultMessage: 'Member' },
  roleSTANDING_INVITEE: { id: 'rooms.role.standingInvitee', defaultMessage: 'Standing invitee' },
  roleOBSERVER: { id: 'rooms.role.observer', defaultMessage: 'Observer' },
  removingNote: {
    id: 'rooms.invitees.removing',
    defaultMessage: 'Removing someone ends their access at once; their sign-offs stay on the record.',
  },
  nobodyInvited: { id: 'rooms.invitees.none', defaultMessage: 'Nobody is invited yet.' },

  inviteLead: {
    id: 'rooms.invite.lead',
    defaultMessage: 'They read the papers and sign off on each matter they may see.',
  },
  people: { id: 'rooms.invite.people', defaultMessage: 'People' },
  peopleHint: {
    id: 'rooms.invite.peopleHint',
    defaultMessage: 'Search anyone in the organisation. At most 100 invitees.',
  },
  choosePeople: { id: 'rooms.invite.choose', defaultMessage: 'Choose at least one person.' },
  membersNotInvited: {
    id: 'rooms.invite.members',
    defaultMessage: 'Committee members in office not yet invited',
  },
  inviteSubmit: { id: 'rooms.invite.submit', defaultMessage: 'Invite' },
  invited: { id: 'rooms.invite.done', defaultMessage: 'Invited.' },
  tooMany: { id: 'rooms.invite.tooMany', defaultMessage: 'A room has at most 100 invitees.' },

  tracker: { id: 'rooms.tracker', defaultMessage: 'Sign-offs by invitee and matter' },
  trackerPhone: { id: 'rooms.trackerPhone', defaultMessage: 'Sign-offs by invitee' },
  colInvitee: { id: 'rooms.col.invitee', defaultMessage: 'Invitee' },
  signedPENDING: { id: 'rooms.signed.pending', defaultMessage: 'Pending' },
  signedAPPROVE: { id: 'rooms.signed.approve', defaultMessage: 'Approved' },
  signedCOMMENT: { id: 'rooms.signed.comment', defaultMessage: 'Commented' },
  signedDECLINE: { id: 'rooms.signed.decline', defaultMessage: 'Declined' },
  signedRECUSED: { id: 'rooms.signed.recused', defaultMessage: 'Declared an interest' },
  signedREMOVED: { id: 'rooms.signed.removed', defaultMessage: 'Removed' },
  changedSince: { id: 'rooms.tracker.changedSince', defaultMessage: 'the documents changed since' },
  live: {
    id: 'rooms.tracker.live',
    defaultMessage: 'The tracker updates by itself. Pending means the invitee may sign off and has not yet.',
  },
  final: { id: 'rooms.tracker.final', defaultMessage: 'Final: the room has closed.' },
  historyNote: {
    id: 'rooms.tracker.historyNote',
    defaultMessage:
      'Each sign-off is kept; the latest one stands. Comments are seen only by the secretaries and chair not recused from the matter.',
  },
  noComments: { id: 'rooms.tracker.noComments', defaultMessage: 'No comments yet.' },
  trackerFailed: { id: 'rooms.tracker.failed', defaultMessage: 'The sign-offs could not be loaded.' },
  noMattersTracked: { id: 'rooms.tracker.none', defaultMessage: 'No matters to track yet.' },

  closeTitle: { id: 'rooms.close.title', defaultMessage: 'Close the room now?' },
  closeSubmit: { id: 'rooms.close.submit', defaultMessage: 'Close the room' },
  keepOpen: { id: 'rooms.close.keep', defaultMessage: 'Keep it open' },
  closedAlready: { id: 'rooms.refused.closed', defaultMessage: 'The room has already closed.' },
  withdrawLead: {
    id: 'rooms.withdraw.lead',
    defaultMessage:
      'Invitees lose access at once and are told. Their sign-offs stay on the record; placed submissions go back to the tray.',
  },
  discardTitle: { id: 'rooms.discard.title', defaultMessage: 'Discard the draft?' },
  discardLead: {
    id: 'rooms.discard.lead',
    defaultMessage: 'Nobody was told of it. Placed submissions go back to the tray.',
  },
  discarded: { id: 'rooms.discard.done', defaultMessage: 'The draft is discarded.' },
  reason: { id: 'rooms.withdraw.reason', defaultMessage: 'Reason' },
  reasonHint: {
    id: 'rooms.withdraw.reasonHint',
    defaultMessage:
      'For example “The borrower withdrew the request”. Only the officers see it. At most 500 characters.',
  },
  openOut3: {
    id: 'rooms.open.out3',
    defaultMessage: 'They are told by email and in memo, and asked to sign off by the deadline.',
  },
  openOut4: { id: 'rooms.open.out4', defaultMessage: 'You can still add papers, invite people, extend or close it.' },
  remindTitle: { id: 'rooms.remind.title', defaultMessage: 'Remind those pending?' },
  remindSubmit: { id: 'rooms.remind.submit', defaultMessage: 'Remind them' },
  remindNobody: { id: 'rooms.remind.nobody', defaultMessage: 'Nobody has a matter pending.' },
  pendingLoading: { id: 'rooms.remind.loading', defaultMessage: 'Finding who has a matter pending…' },
  refusedNoPapers: {
    id: 'rooms.refused.noPapers',
    defaultMessage: 'Each matter needs a paper. Add one, or remove the matter.',
  },
  refusedNoInvitees: { id: 'rooms.refused.noInvitees', defaultMessage: 'Invite at least one person first.' },
  refusedMoved: {
    id: 'rooms.refused.moved',
    defaultMessage: 'Someone else changed this room just now. It has been reloaded; check it and try again.',
  },
  refusedForbidden: { id: 'rooms.refused.forbidden', defaultMessage: 'You may not do this in this room.' },
  refusedFailed: { id: 'rooms.refused.failed', defaultMessage: 'That did not work. Try again.' },
  refusedRange: {
    id: 'rooms.refused.range',
    defaultMessage: 'Choose a time later than now and within the longest the type allows.',
  },

  intro: {
    id: 'rooms.invitee.intro',
    defaultMessage:
      'Read each matter and sign off: Approve, Comment or Decline. A sign-off is advice to the committee, not a vote. You can change it until the room closes.',
  },
  officersOnly: {
    id: 'rooms.invitee.officersOnly',
    defaultMessage: 'Only the committee’s secretaries and chair see your sign-offs.',
  },
  allDone: { id: 'rooms.invitee.allDone', defaultMessage: 'You have signed off on every matter.' },
  notYet: { id: 'rooms.invitee.notYet', defaultMessage: 'You have not signed off on this matter yet.' },
  signOff: { id: 'rooms.signOff', defaultMessage: 'Sign off' },
  change: { id: 'rooms.change', defaultMessage: 'Change' },
  copyNote: {
    id: 'rooms.invitee.copyNote',
    defaultMessage:
      'Your copy of the papers carries your name on every page. Notes you make in the viewer are yours, as in a board book.',
  },
  recusedMatter: {
    id: 'rooms.invitee.recused',
    defaultMessage: 'You declared an interest in this matter, so you do not sign off on it.',
  },
  restrictedMatter: { id: 'rooms.invitee.restricted', defaultMessage: 'Restricted matter' },
  titleOnly: {
    id: 'rooms.invitee.titleOnly',
    defaultMessage: 'Only this matter’s title is shown to you, so you do not sign off on it.',
  },
  yourSignOffs: { id: 'rooms.invitee.yours', defaultMessage: 'Your sign-offs' },
  closedStays: { id: 'rooms.invitee.closedStays', defaultMessage: 'Your sign-offs stay on the record.' },
  withdrawnStays: { id: 'rooms.invitee.withdrawnStays', defaultMessage: 'Any sign-offs you gave stay on the record.' },
  noneGiven: { id: 'rooms.invitee.noneGiven', defaultMessage: 'You gave no sign-off in this room.' },

  yourSignOff: { id: 'rooms.dialog.yours', defaultMessage: 'Your sign-off' },
  choiceAPPROVE: { id: 'rooms.choice.approve', defaultMessage: 'Approve' },
  choiceCOMMENT: { id: 'rooms.choice.comment', defaultMessage: 'Comment' },
  choiceDECLINE: { id: 'rooms.choice.decline', defaultMessage: 'Decline' },
  hintAPPROVE: {
    id: 'rooms.choice.approveHint',
    defaultMessage: 'You support the matter as it stands. A comment is optional.',
  },
  hintCOMMENT: { id: 'rooms.choice.commentHint', defaultMessage: 'You have a question or a condition to raise.' },
  hintDECLINE: { id: 'rooms.choice.declineHint', defaultMessage: 'You do not support it. Say why.' },
  comment: { id: 'rooms.dialog.comment', defaultMessage: 'Comment' },
  commentHint: {
    id: 'rooms.dialog.commentHint',
    defaultMessage: 'Required for Comment and Decline. At most 4,000 characters.',
  },
  commentRequired: { id: 'rooms.dialog.commentRequired', defaultMessage: 'Write a comment.' },
  chooseOne: { id: 'rooms.dialog.chooseOne', defaultMessage: 'Choose Approve, Comment or Decline.' },
  changeUntil: {
    id: 'rooms.dialog.changeUntil',
    defaultMessage: 'You can change your sign-off until the room closes; each one is kept.',
  },
  commentOfficers: {
    id: 'rooms.dialog.commentOfficers',
    defaultMessage: 'Only the committee’s secretaries and chair see your comment.',
  },
  confirmNext: {
    id: 'rooms.dialog.confirmNext',
    defaultMessage: 'Next, confirm it is you. You can change your sign-off until the room closes; each one is kept.',
  },
  refusedRoomClosed: {
    id: 'rooms.refused.roomClosed',
    defaultMessage: 'The room has closed. Your sign-off was not recorded.',
  },
  refusedNotEligible: {
    id: 'rooms.refused.notEligible',
    defaultMessage: 'You may not sign off on this matter: you declared an interest, or it is not shown to you in full.',
  },
  refusedConflict: {
    id: 'rooms.refused.conflict',
    defaultMessage: 'Your sign-off changed in another window just now. Check it and try again.',
  },
})

export const rmv = defineMessages<{
  listOpen: { count: number }
  listDrafts: { count: number }
  listClosed: { count: number }
  caption: { name: string }
  zoneRange: { city: string; days: number }
  closes: { when: string }
  closedAt: { when: string }
  signedOf: { signed: number; of: number }
  actionsFor: { name: string }
  closesIn: { relative: string; when: string }
  closesAfter: { days: number }
  closedLine: { when: string }
  withdrawnLine: { when: string }
  mattersOk: { count: number }
  inviteesOk: { count: number; members: number; others: string }
  inviteesOnlyMembers: { count: number }
  closesOk: { when: string; days: number; max: number }
  remindersAuto: { hours: number }
  remindersOff: Record<string, never>
  reminded: { count: number; time: string }
  matters: { count: number }
  mattersRevision: { count: number; revision: number }
  mattersTab: { count: number }
  inviteesTab: { count: number }
  inviteesLine: { count: number }
  actionsForMatter: { number: string }
  actionsForPerson: { name: string }
  readPaper: { title: string }
  pages: { count: number }
  changedIn: { revision: number }
  added: { date: string }
  matterHead: { number: string; title: string }
  matterN: { number: string }
  revisionAt: { revision: number; when: string }
  counts: { number: string; approved: number; commented: number; declined: number; pending: number; recused: number }
  recusedOfficer: { numbers: string }
  history: { number: string }
  historyLine: { choice: string; revision: number; when: string }
  quoted: { text: string }
  extendTitle: { name: string }
  extendNow: { when: string }
  extendDone: { name: string; when: string }
  closeLead: { count: number }
  closedDone: { name: string }
  withdrawTitle: { name: string }
  withdrawnDone: { name: string }
  openOut1Draft: { count: number }
  openOut2: { count: number }
  openDone: { name: string; count: number }
  remindLead: { count: number; names: string }
  remindDone: { count: number }
  remindedRecently: { time: string }
  notCleared: { name: string; level: string }
  notClearedPlain: { level: string }
  leftSome: { count: number; when: string }
  leftChanged: { number: string; when: string }
  done: { choice: string; revision: number; when: string }
  changedSinceLine: { choice: string; revision: number }
  signOffTitle: { number: string }
  signOffAria: { number: string }
  changeAria: { number: string }
  signOffLead: { title: string; revision: number }
  recorded: { number: string }
  closedCallout: { when: string }
  withdrawnCallout: { when: string }
  mineLine: { choice: string; revision: number; when: string }
  reviewAria: { name: string }
  pendingLine: { count: number; when: string; relative: string }
  cityTime: { when: string; city: string }
  extendHint: { city: string; days: number; by: string }
  closedOn: { when: string }
  withdrawnOn: { when: string; reason: string }
  closedTotals: { approve: number; comment: number; decline: number; pending: number }
  noPaperFor: { number: string }
  removeMatter: { title: string }
  removePerson: { name: string }
  personRemoved: { name: string }
  inviteNote: { level: string }
  unchoose: { name: string }
  matterRemoved: { title: string }
  nowOnRecord: { choice: string; revision: number; when: string }
  timesIn: { city: string }
  closesPassed: { when: string }
  closesTooLong: { when: string; days: number; max: number }
  remindWait: { last: string; again: string }
}>({
  listOpen: { id: 'rooms.v.listOpen', defaultMessage: 'Open ({count})' },
  listDrafts: { id: 'rooms.v.listDrafts', defaultMessage: 'Drafts ({count})' },
  listClosed: { id: 'rooms.v.listClosed', defaultMessage: 'Closed ({count})' },
  caption: { id: 'rooms.v.caption', defaultMessage: 'Review rooms of {name}' },
  zoneRange: {
    id: 'rooms.v.zoneRange',
    defaultMessage: '{city} time. From 1 to {days} days from now.',
  },
  closes: { id: 'rooms.v.closes', defaultMessage: 'Closes {when}' },
  closedAt: { id: 'rooms.v.closedAt', defaultMessage: 'Closed {when}' },
  signedOf: { id: 'rooms.v.signedOf', defaultMessage: '{signed} of {of} signed off' },
  actionsFor: { id: 'rooms.v.actionsFor', defaultMessage: 'Actions for {name}' },
  closesIn: { id: 'rooms.v.closesIn', defaultMessage: 'Closes {relative} ({when})' },
  closesAfter: {
    id: 'rooms.v.closesAfter',
    defaultMessage: 'Closes {days, plural, one {# day} other {# days}} after it opens',
  },
  closedLine: { id: 'rooms.v.closedLine', defaultMessage: 'Closed {when}' },
  withdrawnLine: { id: 'rooms.v.withdrawnLine', defaultMessage: 'Withdrawn {when}' },
  mattersOk: {
    id: 'rooms.v.mattersOk',
    defaultMessage: '{count, plural, one {# matter, with its papers.} other {# matters, each with its papers.}}',
  },
  inviteesOk: {
    id: 'rooms.v.inviteesOk',
    defaultMessage:
      '{count, plural, one {# invitee} other {# invitees}}: {members, plural, =0 {} one {# committee member and } other {# committee members and }}{others}.',
  },
  inviteesOnlyMembers: {
    id: 'rooms.v.inviteesOnlyMembers',
    defaultMessage: '{count, plural, one {# invitee: a committee member.} other {# invitees: all committee members.}}',
  },
  closesOk: {
    id: 'rooms.v.closesOk',
    defaultMessage:
      'Closes {when}: {days, plural, one {# day} other {# days}} after it opens; the committee type allows at most {max}.',
  },
  remindersAuto: {
    id: 'rooms.v.remindersAuto',
    defaultMessage:
      'A reminder goes by itself {hours, plural, one {# hour} other {# hours}} before it closes to those with a matter pending. Remind those pending works at most once an hour.',
  },
  remindersOff: {
    id: 'rooms.v.remindersOff',
    defaultMessage: 'No reminder goes by itself. Remind those pending works at most once an hour.',
  },
  reminded: {
    id: 'rooms.v.reminded',
    defaultMessage: '{count, plural, one {# person was} other {# people were}} reminded at {time}.',
  },
  matters: { id: 'rooms.v.matters', defaultMessage: '{count, plural, one {# matter} other {# matters}}' },
  mattersRevision: {
    id: 'rooms.v.mattersRevision',
    defaultMessage: '{count, plural, one {# matter} other {# matters}} · revision {revision}',
  },
  mattersTab: { id: 'rooms.v.mattersTab', defaultMessage: 'Matters ({count})' },
  inviteesTab: { id: 'rooms.v.inviteesTab', defaultMessage: 'Invitees ({count})' },
  inviteesLine: {
    id: 'rooms.v.inviteesLine',
    defaultMessage:
      '{count, plural, one {# invitee.} other {# invitees.}} Each sees the room while it is open and signs off on each matter they may see.',
  },
  actionsForMatter: { id: 'rooms.v.actionsForMatter', defaultMessage: 'Actions for matter {number}' },
  actionsForPerson: { id: 'rooms.v.actionsForPerson', defaultMessage: 'Actions for {name}' },
  readPaper: { id: 'rooms.v.readPaper', defaultMessage: 'Read {title}' },
  pages: { id: 'rooms.v.pages', defaultMessage: '{count, plural, one {# page} other {# pages}}' },
  changedIn: { id: 'rooms.v.changedIn', defaultMessage: 'Changed in revision {revision}.' },
  added: { id: 'rooms.v.added', defaultMessage: 'Added {date}' },
  matterHead: { id: 'rooms.v.matterHead', defaultMessage: 'Matter {number} — {title}' },
  matterN: { id: 'rooms.v.matterN', defaultMessage: 'Matter {number}' },
  revisionAt: { id: 'rooms.v.revisionAt', defaultMessage: 'revision {revision} · {when}' },
  counts: {
    id: 'rooms.v.counts',
    defaultMessage:
      'Matter {number}: {approved} approved, {commented} commented, {declined} declined, {pending} pending{recused, plural, =0 {} one {; # declared an interest} other {; # declared an interest}}.',
  },
  recusedOfficer: {
    id: 'rooms.v.recusedOfficer',
    defaultMessage: 'You declared an interest in matter {numbers}, so its sign-offs are not shown to you.',
  },
  history: { id: 'rooms.v.history', defaultMessage: 'Matter {number}: comments and history' },
  historyLine: {
    id: 'rooms.v.historyLine',
    defaultMessage:
      '{choice, select, APPROVE {Approved} COMMENT {Commented} DECLINE {Declined} other {Signed off}} on revision {revision}, {when}',
  },
  quoted: { id: 'rooms.v.quoted', defaultMessage: '“{text}”' },
  extendTitle: { id: 'rooms.v.extendTitle', defaultMessage: 'Extend {name}?' },
  extendNow: { id: 'rooms.v.extendNow', defaultMessage: 'Now: closes {when}.' },
  extendDone: { id: 'rooms.v.extendDone', defaultMessage: '{name} now closes on {when}. The invitees were told.' },
  closeLead: {
    id: 'rooms.v.closeLead',
    defaultMessage:
      'Sign-offs become final and invitees no longer see the documents.{count, plural, =0 {} one { # invitee has a matter pending.} other { # invitees have a matter pending.}}',
  },
  closedDone: { id: 'rooms.v.closedDone', defaultMessage: '{name} is closed. Sign-offs are final.' },
  withdrawTitle: { id: 'rooms.v.withdrawTitle', defaultMessage: 'Withdraw {name}?' },
  withdrawnDone: { id: 'rooms.v.withdrawnDone', defaultMessage: '{name} is withdrawn. The invitees were told.' },
  openOut1Draft: {
    id: 'rooms.v.openOut1Draft',
    defaultMessage:
      'Revision 1 of the {count, plural, one {matter and its papers is} other {# matters and their papers is}} published and numbered.',
  },
  openOut2: {
    id: 'rooms.v.openOut2',
    defaultMessage:
      '{count, plural, one {The invitee gets their} other {Each of the # invitees gets their}} own watermarked copy and is asked to declare any interest first.',
  },
  openDone: {
    id: 'rooms.v.openDone',
    defaultMessage: '{name} is open. {count, plural, one {The invitee was} other {The # invitees were}} told.',
  },
  remindLead: {
    id: 'rooms.v.remindLead',
    defaultMessage:
      '{count, plural, one {# person has} other {# people have}} a matter pending: {names}. Each is sent one reminder, by email and in memo.',
  },
  remindDone: {
    id: 'rooms.v.remindDone',
    defaultMessage:
      '{count, plural, =0 {Nobody needed a reminder.} one {# person was reminded.} other {# people were reminded.}}',
  },
  remindedRecently: {
    id: 'rooms.v.remindedRecently',
    defaultMessage: 'You reminded them less than an hour ago. You can remind them again after {time}.',
  },
  notCleared: { id: 'rooms.v.notCleared', defaultMessage: '{name} is not cleared for {level}.' },
  notClearedPlain: { id: 'rooms.v.notClearedPlain', defaultMessage: 'Someone you chose is not cleared for {level}.' },
  leftSome: {
    id: 'rooms.v.leftSome',
    defaultMessage: 'You have {count, plural, one {# matter} other {# matters}} to sign off on, by {when}.',
  },
  leftChanged: {
    id: 'rooms.v.leftChanged',
    defaultMessage:
      'Matter {number} changed since you signed off. Read it again and confirm or change your sign-off, by {when}.',
  },
  done: {
    id: 'rooms.v.done',
    defaultMessage:
      'You {choice, select, APPROVE {approved} COMMENT {commented} DECLINE {declined} other {signed off}} on revision {revision}, {when}.',
  },
  changedSinceLine: {
    id: 'rooms.v.changedSinceLine',
    defaultMessage:
      'You {choice, select, APPROVE {approved} COMMENT {commented} DECLINE {declined} other {signed off}} on revision {revision}. The documents changed since: read them again before you confirm.',
  },
  signOffTitle: { id: 'rooms.v.signOffTitle', defaultMessage: 'Sign off on matter {number}' },
  signOffAria: { id: 'rooms.v.signOffAria', defaultMessage: 'Sign off on matter {number}' },
  changeAria: { id: 'rooms.v.changeAria', defaultMessage: 'Change your sign-off on matter {number}' },
  signOffLead: { id: 'rooms.v.signOffLead', defaultMessage: '{title} · revision {revision}' },
  recorded: { id: 'rooms.v.recorded', defaultMessage: 'Your sign-off on matter {number} is recorded.' },
  closedCallout: {
    id: 'rooms.v.closedCallout',
    defaultMessage: 'This room closed on {when}. Its documents are no longer available to you.',
  },
  withdrawnCallout: {
    id: 'rooms.v.withdrawnCallout',
    defaultMessage: 'The secretary withdrew this room on {when}. Its documents are no longer available to you.',
  },
  mineLine: {
    id: 'rooms.v.mineLine',
    defaultMessage:
      '{choice, select, APPROVE {Approved} COMMENT {Commented} DECLINE {Declined} other {Signed off}} on revision {revision}, {when}',
  },
  reviewAria: { id: 'rooms.v.reviewAria', defaultMessage: 'Review {name}' },
  pendingLine: {
    id: 'rooms.v.pendingLine',
    defaultMessage:
      '{count, plural, =0 {Nothing waiting for your sign-off} one {# matter waiting for your sign-off} other {# matters waiting for your sign-off}} · Closes {when} ({relative})',
  },
  cityTime: { id: 'rooms.v.cityTime', defaultMessage: '{when} {city} time' },
  extendHint: {
    id: 'rooms.v.extendHint',
    defaultMessage:
      '{city} time. Later than now and at most {days, plural, one {# day} other {# days}} after it opened: by {by}. The invitees are told.',
  },
  closedOn: { id: 'rooms.v.closedOn', defaultMessage: 'Closed on {when}. Sign-offs are final.' },
  withdrawnOn: { id: 'rooms.v.withdrawnOn', defaultMessage: 'Withdrawn on {when}: “{reason}”' },
  closedTotals: {
    id: 'rooms.v.closedTotals',
    defaultMessage: '{approve} approved, {comment} commented, {decline} declined, {pending} pending.',
  },
  noPaperFor: {
    id: 'rooms.v.noPaperFor',
    defaultMessage: 'Matter {number} has no paper. Add one, or remove the matter.',
  },
  removeMatter: { id: 'rooms.v.removeMatter', defaultMessage: 'Remove “{title}”?' },
  removePerson: { id: 'rooms.v.removePerson', defaultMessage: 'Remove {name}?' },
  personRemoved: { id: 'rooms.v.personRemoved', defaultMessage: '{name} was removed.' },
  inviteNote: {
    id: 'rooms.v.inviteNote',
    defaultMessage:
      'Committee members in office are offered first. Anyone in the organisation cleared for {level} can be invited.',
  },
  unchoose: { id: 'rooms.v.unchoose', defaultMessage: 'Remove {name}' },
  matterRemoved: { id: 'rooms.v.matterRemoved', defaultMessage: '“{title}” was removed.' },
  nowOnRecord: {
    id: 'rooms.v.nowOnRecord',
    defaultMessage:
      'On record now, from another window: {choice, select, APPROVE {Approved} COMMENT {Commented} DECLINE {Declined} other {Signed off}} on revision {revision}, {when}.',
  },
  timesIn: { id: 'rooms.v.timesIn', defaultMessage: 'Times are {city} time.' },
  closesPassed: {
    id: 'rooms.v.closesPassed',
    defaultMessage: 'Its closing time, {when}, has passed. Choose a new one when you open the room.',
  },
  closesTooLong: {
    id: 'rooms.v.closesTooLong',
    defaultMessage:
      'Closes {when}: {days, plural, one {# day} other {# days}} from now, more than the {max} the committee type allows. Choose an earlier time when you open the room.',
  },
  remindWait: {
    id: 'rooms.v.remindWait',
    defaultMessage: 'You reminded them at {last}. You can remind them again after {again}.',
  },
})
