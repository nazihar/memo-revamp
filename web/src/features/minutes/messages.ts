import { defineMessages } from 'react-intl'

/**
 * Texts of the minutes (Phase 4 E06 T11, flows AD–AG): the minutes page per stage (drafting, the chair's review,
 * circulation, approval, the approved record and its corrections), the editor, the copy viewer, the "Minutes" card on
 * the meeting page and the previous minutes' link on the next meeting's agenda. The `minutes` prefix is its own
 * catalogue part, loaded on the `/meetings` pages.
 */
export const mn = defineMessages({
  // The page
  title: { id: 'minutes.title', defaultMessage: 'Minutes' },
  backToMeeting: { id: 'minutes.backToMeeting', defaultMessage: 'Back to the meeting' },
  backToMinutes: { id: 'minutes.backToMinutes', defaultMessage: 'Back to the minutes' },
  AT_NEXT_MEETING: { id: 'minutes.mode.atNextMeeting', defaultMessage: 'Approved at the next meeting' },
  BY_CIRCULATION: { id: 'minutes.mode.byCirculation', defaultMessage: 'Approved by circulation' },
  actions: { id: 'minutes.actions', defaultMessage: 'Minutes actions' },
  more: { id: 'minutes.more', defaultMessage: 'More actions for the minutes' },
  whereTheyStand: { id: 'minutes.whereTheyStand', defaultMessage: 'Where the minutes stand' },
  aboutAside: { id: 'minutes.aboutAside', defaultMessage: 'About the minutes' },
  about: { id: 'minutes.about', defaultMessage: 'About these minutes' },
  rowMeeting: { id: 'minutes.row.meeting', defaultMessage: 'Meeting' },
  rowHeldOn: { id: 'minutes.row.heldOn', defaultMessage: 'Held on' },
  rowApproval: { id: 'minutes.row.approval', defaultMessage: 'Approval' },
  rowReviewer: { id: 'minutes.row.reviewer', defaultMessage: 'Reviewer' },
  rowCirculated: { id: 'minutes.row.circulated', defaultMessage: 'Circulated' },
  rowCommentsBy: { id: 'minutes.row.commentsBy', defaultMessage: 'Comments by' },
  rowApprovingMeeting: { id: 'minutes.row.approvingMeeting', defaultMessage: 'Approving meeting' },
  rowApproved: { id: 'minutes.row.approved', defaultMessage: 'Approved' },
  approvalAtNext: { id: 'minutes.approval.atNext', defaultMessage: 'At the next meeting' },
  approvalByCirculation: { id: 'minutes.approval.byCirculation', defaultMessage: 'By circulation' },
  notOpenTitle: { id: 'minutes.notOpen.title', defaultMessage: 'These minutes are not open to you yet' },
  notOpenLine: { id: 'minutes.notOpen.line', defaultMessage: 'They open to you once the secretary sends them to you.' },
  // Where the minutes stand
  noDraftTitle: { id: 'minutes.banner.noDraft', defaultMessage: 'No draft yet' },
  makingTitle: { id: 'minutes.banner.making', defaultMessage: 'The draft is being made' },
  draftingTitle: { id: 'minutes.banner.drafting', defaultMessage: 'Drafting the minutes' },
  draftingLine: {
    id: 'minutes.banner.draftingLine',
    defaultMessage: 'Work on the draft in the editor, then send it to the chair.',
  },
  returnedLine: {
    id: 'minutes.banner.returnedLine',
    defaultMessage: 'Make the changes in the editor, then send it to the chair again.',
  },
  withReviewerLine: {
    id: 'minutes.banner.withReviewerLine',
    defaultMessage:
      'Their changes show as suggestions in the editor. If they agreed outside the app, record their agreement.',
  },
  reviewYouTitle: { id: 'minutes.banner.reviewYou', defaultMessage: 'The draft is with you for review' },
  reviewYouLine: {
    id: 'minutes.banner.reviewYouLine',
    defaultMessage: 'Read it, suggest changes in the document, then send it back or say it is ready to circulate.',
  },
  confirmTitle: { id: 'minutes.banner.confirm', defaultMessage: 'The minutes wait for your approval' },
  readerLine: {
    id: 'minutes.banner.readerLine',
    defaultMessage: 'Read the minutes, then suggest a correction or tell the secretary you have none.',
  },
  linkedTitle: { id: 'minutes.banner.linked', defaultMessage: 'The next meeting approves these minutes' },
  linkedLine: { id: 'minutes.banner.linkedLine', defaultMessage: 'Read your copy before it.' },
  periodEndedTitle: { id: 'minutes.banner.periodEnded', defaultMessage: 'The comment period has ended' },
  waitsForChair: { id: 'minutes.banner.waitsForChair', defaultMessage: 'The minutes wait for the chair’s approval.' },
  lockedLine: {
    id: 'minutes.banner.locked',
    defaultMessage: 'The minutes are locked and kept as the permanent record.',
  },
  // The secretary's draft
  draftTitle: { id: 'minutes.draft.title', defaultMessage: 'The draft' },
  draftLeadDraft: { id: 'minutes.draft.leadDraft', defaultMessage: 'Work on it in the editor.' },
  draftLeadReview: { id: 'minutes.draft.leadReview', defaultMessage: 'The chair suggests changes in the editor.' },
  draftLeadCirculated: { id: 'minutes.draft.leadCirculated', defaultMessage: 'The copy the readers have.' },
  draftLeadAwaiting: { id: 'minutes.draft.leadAwaiting', defaultMessage: 'The final copy, waiting for approval.' },
  rowVersion: { id: 'minutes.row.version', defaultMessage: 'Version' },
  rowSaved: { id: 'minutes.row.saved', defaultMessage: 'Saved' },
  // Stages
  DRAFT: { id: 'minutes.stage.draft', defaultMessage: 'Draft' },
  CHAIR_REVIEW: { id: 'minutes.stage.chairReview', defaultMessage: 'With the chair for review' },
  CIRCULATED: { id: 'minutes.stage.circulated', defaultMessage: 'Circulated for comments' },
  AWAITING_CHAIR: { id: 'minutes.stage.awaitingChair', defaultMessage: 'Waiting for the chair’s approval' },
  APPROVED: { id: 'minutes.stage.approved', defaultMessage: 'Approved' },
  // Steps
  steps: { id: 'minutes.steps', defaultMessage: 'Steps' },
  stepDraft: { id: 'minutes.step.draft', defaultMessage: 'Draft' },
  stepReview: { id: 'minutes.step.review', defaultMessage: 'Chair’s review' },
  stepCirculated: { id: 'minutes.step.circulated', defaultMessage: 'Circulated for comments' },
  stepNextMeeting: { id: 'minutes.step.nextMeeting', defaultMessage: 'Approved at the next meeting' },
  stepEnded: { id: 'minutes.step.ended', defaultMessage: 'Comment period ended' },
  stepApproved: { id: 'minutes.step.approved', defaultMessage: 'Approved by the chair' },
  stepDone: { id: 'minutes.step.done', defaultMessage: '(done)' },
  stepNow: { id: 'minutes.step.now', defaultMessage: '(now)' },
  // Drafting (flow AD1)
  noDraft: {
    id: 'minutes.noDraft',
    defaultMessage:
      'It will be made from the committee’s template with the attendance, declarations, decisions and your notes.',
  },
  makeDraft: { id: 'minutes.makeDraft', defaultMessage: 'Make the draft' },
  making: { id: 'minutes.making', defaultMessage: 'Making the draft… This takes a few seconds.' },
  madeReady: { id: 'minutes.madeReady', defaultMessage: 'The draft is ready.' },
  recusedSecretary: {
    id: 'minutes.recusedSecretary',
    defaultMessage:
      'You declared an interest in an item of this meeting, so another secretary drafts and edits the minutes.',
  },
  openEditor: { id: 'minutes.openEditor', defaultMessage: 'Open in the editor' },
  sendToChair: { id: 'minutes.sendToChair', defaultMessage: 'Send to the chair' },
  circulate: { id: 'minutes.circulate', defaultMessage: 'Circulate for comments' },
  seeCopyFor: { id: 'minutes.seeCopyFor', defaultMessage: 'See someone’s copy' },
  readMyCopy: { id: 'minutes.readMyCopy', defaultMessage: 'Read my copy' },
  checking: { id: 'minutes.checking', defaultMessage: 'Checking the draft’s item blocks…' },
  structureTitle: { id: 'minutes.structure.title', defaultMessage: 'Something is wrong with the draft' },
  structureCopies: {
    id: 'minutes.structure.copies',
    defaultMessage: 'Copies for people who declared an interest cannot be made until it is put right.',
  },
  structureRemake: {
    id: 'minutes.structure.remake',
    defaultMessage: 'Put the block right in the editor, or make the whole draft again.',
  },
  // Filling again (flow AD3)
  itemsTitle: { id: 'minutes.items.title', defaultMessage: 'Fill an item again' },
  itemsLead: {
    id: 'minutes.items.lead',
    defaultMessage: 'An item’s block is filled again from its decision and your notes. Your edits elsewhere stay.',
  },
  fillAgain: { id: 'minutes.fillAgain', defaultMessage: 'Fill it again' },
  remakeAll: { id: 'minutes.remakeAll', defaultMessage: 'Make the whole draft again' },
  remakeAllTitle: { id: 'minutes.remakeAll.title', defaultMessage: 'Make the whole draft again?' },
  remakeAllWarning: { id: 'minutes.remakeAll.warning', defaultMessage: 'All your edits will be replaced.' },
  remakeAllConfirm: { id: 'minutes.remakeAll.confirm', defaultMessage: 'Make it again' },
  fillWarning: { id: 'minutes.fill.warning', defaultMessage: 'Your edits to this item will be replaced.' },
  cancel: { id: 'minutes.cancel', defaultMessage: 'Cancel' },
  // Send to the chair (flow AD5)
  sendTitle: { id: 'minutes.send.title', defaultMessage: 'Send the draft to the chair?' },
  sendLead: {
    id: 'minutes.send.lead',
    defaultMessage:
      'The chair will be asked to review the draft. If the chair declared an interest in an item, the vice-chair reviews it.',
  },
  send: { id: 'minutes.send', defaultMessage: 'Send' },
  sent: { id: 'minutes.sent', defaultMessage: 'The draft is with the chair for review.' },
  noReviewerTitle: { id: 'minutes.noReviewer.title', defaultMessage: 'Circulate without a review?' },
  noReviewer: {
    id: 'minutes.noReviewer',
    defaultMessage:
      'No chair or vice-chair is able to review the draft: they declared an interest, or there is none. You can circulate it for comments now, saying why.',
  },
  circulateTitle: { id: 'minutes.circulate.title', defaultMessage: 'Circulate the minutes for comments?' },
  circulateLead: {
    id: 'minutes.circulate.lead',
    defaultMessage:
      'Each member gets their own copy and is asked for comments by the deadline. Silence counts as no comments.',
  },
  deadline: { id: 'minutes.deadline', defaultMessage: 'Comments by' },
  deadlineHint: {
    id: 'minutes.deadline.hint',
    defaultMessage: 'Leave it empty for the committee’s usual number of working days.',
  },
  whyNoReview: { id: 'minutes.whyNoReview', defaultMessage: 'Why is nobody reviewing the draft?' },
  circulated: { id: 'minutes.circulated', defaultMessage: 'The minutes are circulated for comments.' },
  // The chair's review (flow AE1)
  reviewReady: { id: 'minutes.review.ready', defaultMessage: 'Ready for your review' },
  readDraft: { id: 'minutes.review.read', defaultMessage: 'Read the draft' },
  suggestChanges: { id: 'minutes.review.suggest', defaultMessage: 'Suggest changes' },
  yourReview: { id: 'minutes.review.yours', defaultMessage: 'Your review' },
  suggestHint: {
    id: 'minutes.review.suggestHint',
    defaultMessage: 'Your changes show as suggestions the secretary accepts or rejects.',
  },
  commentsToSecretary: { id: 'minutes.review.comments', defaultMessage: 'Comments to the secretary' },
  commentsHint: {
    id: 'minutes.review.comments.hint',
    defaultMessage: 'Needed to send the draft back; optional when it is ready to circulate.',
  },
  sendBack: { id: 'minutes.review.sendBack', defaultMessage: 'Send back with comments' },
  readyToCirculate: { id: 'minutes.review.agree', defaultMessage: 'Ready to circulate' },
  readyToCirculateTitle: { id: 'minutes.review.agree.title', defaultMessage: 'Agree the draft?' },
  readyToCirculateText: {
    id: 'minutes.review.agree.text',
    defaultMessage:
      'The draft goes to the members for their comments, or first back to the secretary if you suggested changes.',
  },
  sentBack: {
    id: 'minutes.review.sentBack',
    defaultMessage: 'The draft is back with the secretary with your comments.',
  },
  agreedCirculated: {
    id: 'minutes.review.agreedCirculated',
    defaultMessage: 'You agreed the draft. It is now circulated for comments.',
  },
  agreedChanges: {
    id: 'minutes.review.agreedChanges',
    defaultMessage:
      'You agreed the draft. The secretary accepts or rejects your suggested changes, then circulates it.',
  },
  // On the chair's behalf
  recordAgreement: { id: 'minutes.onBehalf', defaultMessage: 'Record the chair’s agreement' },
  recordAgreementTitle: { id: 'minutes.onBehalf.title', defaultMessage: 'Record the chair’s agreement' },
  howAgreed: { id: 'minutes.onBehalf.how', defaultMessage: 'How did they agree?' },
  EMAIL: { id: 'minutes.how.email', defaultMessage: 'By email' },
  PHONE: { id: 'minutes.how.phone', defaultMessage: 'By phone' },
  IN_PERSON: { id: 'minutes.how.inPerson', defaultMessage: 'In person' },
  OTHER: { id: 'minutes.how.other', defaultMessage: 'Another way' },
  agreementNote: { id: 'minutes.onBehalf.note', defaultMessage: 'Note' },
  agreementNoteHint: { id: 'minutes.onBehalf.noteHint', defaultMessage: 'For example “Email of 13 December”.' },
  record: { id: 'minutes.onBehalf.record', defaultMessage: 'Record the agreement' },
  agreementRecorded: { id: 'minutes.onBehalf.recorded', defaultMessage: 'The chair’s agreement is recorded.' },
  // Circulation for the secretaries (flow AF4)
  changeDeadline: { id: 'minutes.deadline.change', defaultMessage: 'Change the deadline' },
  changeDeadlineTitle: { id: 'minutes.deadline.changeTitle', defaultMessage: 'Change the comment deadline' },
  deadlineChanged: { id: 'minutes.deadline.changed', defaultMessage: 'The deadline is changed.' },
  save: { id: 'minutes.save', defaultMessage: 'Save' },
  commentsTitle: { id: 'minutes.comments.title', defaultMessage: 'Comments' },
  noSuggestions: { id: 'minutes.comments.none', defaultMessage: 'No suggestions yet.' },
  inGeneral: { id: 'minutes.comments.general', defaultMessage: 'The minutes in general' },
  adopt: { id: 'minutes.comments.adopt', defaultMessage: 'Adopt' },
  notAdopt: { id: 'minutes.comments.notAdopt', defaultMessage: 'Do not adopt' },
  responseNote: { id: 'minutes.comments.note', defaultMessage: 'Note to the member' },
  ADOPTED: { id: 'minutes.comments.adopted', defaultMessage: 'Adopted' },
  NOT_ADOPTED: { id: 'minutes.comments.notAdopted', defaultMessage: 'Not adopted' },
  askOthers: { id: 'minutes.ask', defaultMessage: 'Ask someone else for comments' },
  askTitle: { id: 'minutes.ask.title', defaultMessage: 'Ask someone else for comments' },
  askLead: {
    id: 'minutes.ask.lead',
    defaultMessage:
      'For example the head of a department on the items they know. Their copy shows the items you name and nothing else.',
  },
  askPerson: { id: 'minutes.ask.person', defaultMessage: 'Person' },
  askAdd: { id: 'minutes.ask.add', defaultMessage: 'Add' },
  askPeopleList: { id: 'minutes.ask.people', defaultMessage: 'People to ask' },
  itemUnknown: {
    id: 'minutes.suggest.itemUnknown',
    defaultMessage: 'Choose an item you can read, or the minutes in general.',
  },
  askItems: { id: 'minutes.ask.items', defaultMessage: 'On which items?' },
  askSend: { id: 'minutes.ask.send', defaultMessage: 'Ask for comments' },
  askNotCleared: {
    id: 'minutes.ask.notCleared',
    defaultMessage: 'Someone you named could not read any of these items. Choose other items or other people.',
  },
  asked: { id: 'minutes.ask.done', defaultMessage: 'They are asked for comments and get their own copy.' },
  withdraw: { id: 'minutes.withdraw', defaultMessage: 'Take back to draft' },
  withdrawTitle: { id: 'minutes.withdraw.title', defaultMessage: 'Take the minutes back to the draft?' },
  withdrawLead: {
    id: 'minutes.withdraw.lead',
    defaultMessage:
      'Members can no longer read or comment on them. Their comments so far are kept. You circulate them again when ready.',
  },
  withdrawConfirm: { id: 'minutes.withdraw.confirm', defaultMessage: 'Take back to draft' },
  withdrawn: { id: 'minutes.withdrawn', defaultMessage: 'The minutes are back in the draft.' },
  endEarly: { id: 'minutes.end', defaultMessage: 'End the comment period now' },
  endTitle: { id: 'minutes.end.title', defaultMessage: 'End the comment period now?' },
  endLead: {
    id: 'minutes.end.lead',
    defaultMessage: 'The minutes go to the chair for approval. Members who have not answered can no longer comment.',
  },
  endConfirm: { id: 'minutes.end.confirm', defaultMessage: 'End the comment period' },
  ended: { id: 'minutes.ended', defaultMessage: 'The comment period has ended. The minutes are with the chair.' },
  reason: { id: 'minutes.reason', defaultMessage: 'Reason' },
  editsUpdate: {
    id: 'minutes.editsUpdate',
    defaultMessage: 'Edits you make now update everyone’s copy a few minutes after you save.',
  },
  // Reading (flows AF1–AF3)
  readMinutes: { id: 'minutes.read', defaultMessage: 'Read the minutes' },
  noComments: { id: 'minutes.noComments', defaultMessage: 'No comments' },
  suggestCorrection: { id: 'minutes.suggest', defaultMessage: 'Suggest a correction' },
  noCommentsTitle: {
    id: 'minutes.noComments.title',
    defaultMessage: 'Tell the secretary you have no comments on these minutes?',
  },
  noCommentsSent: { id: 'minutes.noComments.sent', defaultMessage: 'You told the secretary you have no comments.' },
  laterSuggestion: { id: 'minutes.noComments.later', defaultMessage: 'You can still suggest a correction.' },
  whichPart: { id: 'minutes.suggest.part', defaultMessage: 'Which part?' },
  searchItems: { id: 'minutes.suggest.searchItems', defaultMessage: 'Search items' },
  noItemsFound: { id: 'minutes.suggest.noItems', defaultMessage: 'No items found.' },
  suggestion: { id: 'minutes.suggest.text', defaultMessage: 'Your suggestion' },
  suggestionHint: {
    id: 'minutes.suggest.hint',
    defaultMessage: 'The secretary and the chair will see this; other members will not.',
  },
  sendSuggestion: { id: 'minutes.suggest.send', defaultMessage: 'Send' },
  suggestionSent: {
    id: 'minutes.suggest.sent',
    defaultMessage: 'Your suggestion is sent. The secretary will reply here.',
  },
  myComments: { id: 'minutes.mine', defaultMessage: 'Your comments' },
  awaitingReply: { id: 'minutes.mine.awaiting', defaultMessage: 'No reply yet.' },
  linkedReader: {
    id: 'minutes.linkedReader',
    defaultMessage: 'The next meeting is asked to approve these minutes. Read your copy before it.',
  },
  // The copy viewer (flow AF2)
  copyChoose: { id: 'minutes.copy.choose', defaultMessage: 'Whose copy?' },
  everyoneElse: { id: 'minutes.copy.everyoneElse', defaultMessage: 'Everyone else — the full minutes' },
  showCopy: { id: 'minutes.copy.show', defaultMessage: 'Show the copy' },
  RECUSED: { id: 'minutes.redacted.recused', defaultMessage: 'declared an interest' },
  RESTRICTED: { id: 'minutes.redacted.restricted', defaultMessage: 'restricted' },
  HIDDEN: { id: 'minutes.redacted.hidden', defaultMessage: 'hidden' },
  // Approval (flow AG3)
  approveTitle: { id: 'minutes.approve.title', defaultMessage: 'Ready for your approval' },
  readFinal: { id: 'minutes.approve.read', defaultMessage: 'Read the final minutes' },
  approveLead: {
    id: 'minutes.approve.lead',
    defaultMessage: 'When you approve, the minutes are locked and kept as the permanent record.',
  },
  approve: { id: 'minutes.approve', defaultMessage: 'Approve the minutes' },
  whatGoesOn: { id: 'minutes.approve.whatGoesOn', defaultMessage: 'What goes on the minutes' },
  approveConfirmText: {
    id: 'minutes.approve.confirm.text',
    defaultMessage:
      'They become the final record, and members are told. After that, they change only through a correction.',
  },
  approveStepUp: {
    id: 'minutes.approve.stepUp',
    defaultMessage: 'You will confirm with your authenticator.',
  },
  approvedNow: { id: 'minutes.approve.done', defaultMessage: 'The minutes are approved and kept as the record.' },
  // The approved minutes (flow AG4)
  recordTitle: { id: 'minutes.record.title', defaultMessage: 'The record' },
  recordLead: { id: 'minutes.record.lead', defaultMessage: 'The approved minutes, kept as they were approved.' },
  rowFingerprint: { id: 'minutes.row.fingerprint', defaultMessage: 'Fingerprint' },
  rowApprovedBy: { id: 'minutes.row.approvedBy', defaultMessage: 'Approved by' },
  rowCorrectionBy: { id: 'minutes.row.correctionBy', defaultMessage: 'Correction approved by' },
  recordPending: { id: 'minutes.record.pending', defaultMessage: 'The record is being made…' },
  recordFailed: {
    id: 'minutes.record.failed',
    defaultMessage: 'The record could not be made; the secretary has been told.',
  },
  recordFailedOfficer: {
    id: 'minutes.record.failedOfficer',
    defaultMessage:
      'The record could not be made after several tries. It is tried again once a day; when the document server is working again, you can make it now.',
  },
  retryRecord: { id: 'minutes.record.retry', defaultMessage: 'Make the record again' },
  recordRetried: { id: 'minutes.record.retried', defaultMessage: 'The record is being made again.' },
  notCompliant: { id: 'minutes.record.notCompliant', defaultMessage: 'not confirmed as PDF/A' },
  current: { id: 'minutes.record.current', defaultMessage: '(current)' },
  versions: { id: 'minutes.record.versions', defaultMessage: 'Versions of the record' },
  check: { id: 'minutes.check', defaultMessage: 'Verify approval records' },
  checkMatches: {
    id: 'minutes.check.matches',
    defaultMessage: 'The record matches its approval: nothing has changed since it was approved.',
  },
  checkProblems: { id: 'minutes.check.problems', defaultMessage: 'The check found a problem. Tell operations:' },
  DOCUMENT_CHANGED: {
    id: 'minutes.check.documentChanged',
    defaultMessage: 'The approved document no longer matches its fingerprint.',
  },
  DOCUMENT_MISSING: { id: 'minutes.check.documentMissing', defaultMessage: 'The approved document is missing.' },
  FILE_CHANGED: { id: 'minutes.check.fileChanged', defaultMessage: 'Your copy no longer matches its fingerprint.' },
  FILE_MISSING: { id: 'minutes.check.fileMissing', defaultMessage: 'Your copy is missing.' },
  NOT_READY: { id: 'minutes.check.notReady', defaultMessage: 'The record is not made yet.' },
  checkOther: { id: 'minutes.check.other', defaultMessage: 'The approval’s chain or fingerprint does not match.' },
  CHAIR: { id: 'minutes.role.chair', defaultMessage: 'Chair' },
  VICE_CHAIR: { id: 'minutes.role.viceChair', defaultMessage: 'Vice-chair' },
  withAuthenticator: { id: 'minutes.factors.totp', defaultMessage: 'password and authenticator' },
  withBiometric: { id: 'minutes.factors.biometric', defaultMessage: 'a face or fingerprint on a connected phone' },
  withPassword: { id: 'minutes.factors.password', defaultMessage: 'password' },
  // Corrections (flow AG4, E06 T8)
  correctionsTitle: { id: 'minutes.corrections.title', defaultMessage: 'Corrections' },
  correctionsNone: { id: 'minutes.corrections.none', defaultMessage: 'No corrections.' },
  proposeCorrection: { id: 'minutes.corrections.propose', defaultMessage: 'Propose a correction' },
  proposeLead: {
    id: 'minutes.corrections.proposeLead',
    defaultMessage:
      'Approved minutes are never changed. The chair approves the correction with their authenticator, and the record gains a Corrections page in a new version.',
  },
  correctionText: { id: 'minutes.corrections.text', defaultMessage: 'The correction' },
  correctionReason: { id: 'minutes.corrections.reason', defaultMessage: 'Why it is needed' },
  propose: { id: 'minutes.corrections.send', defaultMessage: 'Send to the chair' },
  proposed: { id: 'minutes.corrections.proposed', defaultMessage: 'The correction is sent to the chair for approval.' },
  PROPOSED: { id: 'minutes.corrections.state.proposed', defaultMessage: 'Waiting for the chair' },
  DECLINED: { id: 'minutes.corrections.state.declined', defaultMessage: 'Declined' },
  approveCorrection: { id: 'minutes.corrections.approve', defaultMessage: 'Approve the correction' },
  approveCorrectionTitle: { id: 'minutes.corrections.approve.title', defaultMessage: 'Approve the correction?' },
  approveCorrectionText: {
    id: 'minutes.corrections.approve.text',
    defaultMessage: 'The approved minutes change as the correction says. The change is kept in their history.',
  },
  declineCorrection: { id: 'minutes.corrections.decline', defaultMessage: 'Decline' },
  declineTitle: { id: 'minutes.corrections.declineTitle', defaultMessage: 'Decline the correction?' },
  declineNote: { id: 'minutes.corrections.declineNote', defaultMessage: 'Note to the secretary' },
  declineConfirm: { id: 'minutes.corrections.declineConfirm', defaultMessage: 'Decline' },
  correctionApproved: {
    id: 'minutes.corrections.approved',
    defaultMessage: 'The correction is approved. A new version of the record is being made.',
  },
  correctionDeclined: { id: 'minutes.corrections.declined', defaultMessage: 'The correction is declined.' },
  // The editor (flow AD2)
  editorFailed: { id: 'minutes.editor.failed', defaultMessage: 'The editor could not be opened.' },
  editorSaving: { id: 'minutes.editor.saving', defaultMessage: 'Saving your changes as a new version…' },
  editorSaved: { id: 'minutes.editor.saved', defaultMessage: 'All changes saved' },
  editorPending: { id: 'minutes.editor.pending', defaultMessage: 'Saving…' },
  editorDone: { id: 'minutes.editor.done', defaultMessage: 'Done' },
  editorNoteSecretary: {
    id: 'minutes.editor.noteSecretary',
    defaultMessage:
      'Each agenda item is a locked block: write inside it, it cannot be deleted. Other secretaries may edit at the same time. Closing saves the minutes as a new version.',
  },
  editorNoteChair: {
    id: 'minutes.editor.noteChair',
    defaultMessage:
      'Your changes show as suggestions the secretary accepts or rejects. Closing saves them as a new version.',
  },
  editorNotSaved: {
    id: 'minutes.editor.notSaved',
    defaultMessage: 'Your changes could not be saved: the minutes can no longer be changed at this stage.',
  },
  editorFrame: { id: 'minutes.editor.frame', defaultMessage: 'Minutes editor' },
  editorUnavailable: {
    id: 'minutes.editor.unavailable',
    defaultMessage: 'The draft cannot be opened in the editor now.',
  },
  // The meeting page's card
  openMinutes: { id: 'minutes.card.open', defaultMessage: 'Open the minutes' },
  previousMeeting: { id: 'minutes.previousMeeting', defaultMessage: 'the previous meeting' },
  // Refusals in words
  NO_DRAFT: { id: 'minutes.problem.noDraft', defaultMessage: 'Make the draft first.' },
  NOT_AGREED: {
    id: 'minutes.problem.notAgreed',
    defaultMessage: 'The chair has not agreed the draft yet. Send it to the chair first.',
  },
  UNRESOLVED_CHANGES: {
    id: 'minutes.problem.unresolved',
    defaultMessage: 'Accept or reject the chair’s suggested changes and resolve the comments in the editor first.',
  },
  WRONG_STATE: {
    id: 'minutes.problem.wrongState',
    defaultMessage: 'The minutes have moved on since this page opened. It now shows where they stand.',
  },
  FROZEN: { id: 'minutes.problem.frozen', defaultMessage: 'The minutes are approved and can no longer be changed.' },
  GENERATING: { id: 'minutes.problem.generating', defaultMessage: 'The draft is being made. Wait for it to finish.' },
  DRAFT_EXISTS: {
    id: 'minutes.problem.draftExists',
    defaultMessage: 'There is a draft already. Make it again only to replace all your edits.',
  },
  BEING_EDITED: {
    id: 'minutes.problem.beingEdited',
    defaultMessage: 'Someone has the draft open in the editor. Ask them to close it first, so their changes are kept.',
  },
  RECUSED_STEP: {
    id: 'minutes.problem.recused',
    defaultMessage: 'You declared an interest in an item, so another secretary does this.',
  },
  NOT_CONFIRMER: {
    id: 'minutes.problem.notConfirmer',
    defaultMessage: 'Only the chair approves these minutes (the vice-chair when the chair declared an interest).',
  },
  NOT_REVIEWER: { id: 'minutes.problem.notReviewer', defaultMessage: 'The draft is not with you for review.' },
  SECRETARY: { id: 'minutes.problem.secretary', defaultMessage: 'Secretaries answer comments; they do not send them.' },
  ALREADY_ANSWERED: { id: 'minutes.problem.answered', defaultMessage: 'This has been answered already.' },
  TOO_MANY_COPIES: {
    id: 'minutes.problem.tooManyCopies',
    defaultMessage: 'The readers would need more than 50 different copies. Ask your administrator.',
  },
  DECIDED: { id: 'minutes.problem.decided', defaultMessage: 'This correction has been decided already.' },
  RECORD_NOT_FAILED: {
    id: 'minutes.problem.recordNotFailed',
    defaultMessage: 'The record has not failed: there is nothing to make again.',
  },
  stale: {
    id: 'minutes.problem.stale',
    defaultMessage: 'Someone changed the minutes meanwhile. The page now shows the latest: try again.',
  },
  forbidden: { id: 'minutes.problem.forbidden', defaultMessage: 'You cannot do this.' },
  failed: { id: 'minutes.problem.failed', defaultMessage: 'That did not work. Try again.' },
  dateRange: {
    id: 'minutes.problem.dateRange',
    defaultMessage: 'Must be from tomorrow to a year from today.',
  },
  INVALID_TEMPLATE: {
    id: 'minutes.work.invalidTemplate',
    defaultMessage: 'The committee’s minutes template has a problem. Ask your administrator to check it.',
  },
  MISSING_VALUE: {
    id: 'minutes.work.missingValue',
    defaultMessage: 'The template asks for something this meeting does not have. Ask your administrator to check it.',
  },
  CONTROLS: {
    id: 'minutes.work.controls',
    defaultMessage: 'The item’s block could not be found or copied. Make the whole draft again.',
  },
  workFailed: { id: 'minutes.work.failed', defaultMessage: 'The draft could not be made. Try again.' },
})

export const mnv = defineMessages<{
  pageTitle: { meeting: string }
  undecided: { count: number; items: string }
  filling: { number: string }
  returned: { name: string; date: string }
  agreed: { name: string; date: string }
  agreedBehalf: { by: string; how: string }
  agreedNext: { name: string }
  reviewComment: { comment: string }
  marks: { changes: number; comments: number }
  structureItem: { number: string }
  structureDuplicated: { number: string }
  structureNested: { number: string }
  structureUnlocked: { number: string }
  structureUnknown: { tag: string }
  restore: { number: string }
  fillAgainNamed: { number: string }
  fillTitle: { number: string }
  withReviewer: { name: string }
  circulatedAnswered: { date: string; answered: number; readers: number }
  commentsByTitle: { date: string }
  withReviewerTitle: { name: string }
  approvingTitle: { meeting: string; date: string }
  approvedOnBy: { date: string; name: string; role: string }
  approveTitle: { meeting: string }
  backTo: { meeting: string }
  heldOn: { date: string }
  savedBy: { when: string; name: string }
  sendCommentsBy: { date: string }
  recordVersion: { version: number }
  recordVersionNot: { version: number }
  sha: { fingerprint: string }
  stampWho: { name: string; role: string }
  stampHow: { date: string; factors: string }
  linkedTo: { meeting: string }
  answers: { readers: number; noComments: number; suggestions: number; notYet: number }
  noCommentsFrom: { names: string }
  commentLine: { name: string; part: string; date: string }
  responseLine: { response: string; name: string }
  responseLineNote: { response: string; name: string; note: string }
  item: { number: string }
  itemTitle: { number: string; title: string }
  commentsBy: { date: string }
  draftOf: { meeting: string }
  approvedAt: { meeting: string; date: string }
  stepApprovedAt: { meeting: string }
  amend: { name: string }
  waitingFor: { name: string }
  periodEnded: { noComments: number; suggestions: number; notYet: number }
  approvedOn: { date: string }
  correctedOn: { date: string }
  versionLine: { version: number; date: string }
  readVersion: { version: number }
  yourCopyLeavesOut: { items: string }
  redactedItem: { number: string; why: string }
  copyFor: { names: string; items: string }
  copyOf: { names: string }
  correctionLine: { part: string; name: string; date: string }
  correctionReasonLine: { reason: string }
  correctionDecided: { state: string; name: string; date: string }
  correctionWithheld: { number: string }
  previousMinutesMore: { count: number }
  editing: { meeting: string }
  reviewing: { meeting: string }
  removePerson: { name: string }
  cardStage: { stage: string }
  respondNamed: { action: string; name: string; part: string }
  meetingOn: { date: string }
  paren: { text: string }
  correctionDecidedNote: { state: string; name: string; date: string; note: string }
  partSent: { part: string; date: string }
  askTooMany: { max: number }
}>({
  askTooMany: {
    id: 'minutes.ask.tooMany',
    defaultMessage: '{max, plural, one {At most # person at a time.} other {At most # people at a time.}}',
  },
  pageTitle: { id: 'minutes.v.title', defaultMessage: 'Minutes of {meeting}' },
  undecided: {
    id: 'minutes.v.undecided',
    defaultMessage:
      '{count, plural, one {Item {items} has no decision} other {Items {items} have no decision}}. Record one before you send the minutes to the chair.',
  },
  filling: { id: 'minutes.v.filling', defaultMessage: 'Filling item {number} again…' },
  returned: { id: 'minutes.v.returned', defaultMessage: '{name} sent the draft back on {date}' },
  agreed: {
    id: 'minutes.v.agreed',
    defaultMessage: '{name} agreed the draft on {date}',
  },
  agreedBehalf: {
    id: 'minutes.v.agreedBehalf',
    defaultMessage: '{how}, recorded by {by}.',
  },
  agreedNext: {
    id: 'minutes.v.agreedNext',
    defaultMessage: 'Accept or reject {name}’s suggested changes in the editor, then circulate the minutes.',
  },
  reviewComment: { id: 'minutes.v.reviewComment', defaultMessage: '“{comment}”' },
  marks: {
    id: 'minutes.v.marks',
    defaultMessage:
      'The draft has {changes, plural, =0 {no suggested changes} one {# suggested change} other {# suggested changes}} and {comments, plural, =0 {no comments} one {# comment} other {# comments}} left. Accept or reject them in the editor before the minutes are circulated.',
  },
  structureItem: { id: 'minutes.v.structureItem', defaultMessage: 'The block for item {number} is missing.' },
  structureDuplicated: {
    id: 'minutes.v.structureDuplicated',
    defaultMessage: 'The block for item {number} is there twice.',
  },
  structureNested: {
    id: 'minutes.v.structureNested',
    defaultMessage: 'The block for item {number} is inside another item’s block.',
  },
  structureUnlocked: {
    id: 'minutes.v.structureUnlocked',
    defaultMessage: 'The block for item {number} has lost its lock.',
  },
  structureUnknown: {
    id: 'minutes.v.structureUnknown',
    defaultMessage: 'The draft has a block that belongs to no item ({tag}).',
  },
  restore: { id: 'minutes.v.restore', defaultMessage: 'Restore item {number}' },
  fillAgainNamed: { id: 'minutes.v.fillAgainNamed', defaultMessage: 'Fill item {number} again' },
  fillTitle: {
    id: 'minutes.v.fillTitle',
    defaultMessage: 'Fill item {number} again from the decision and notes?',
  },
  withReviewer: { id: 'minutes.v.withReviewer', defaultMessage: 'The draft is with {name} for review.' },
  circulatedAnswered: {
    id: 'minutes.v.circulatedAnswered',
    defaultMessage:
      'Circulated on {date}. {answered} of {readers, plural, one {# reader has} other {# readers have}} answered.',
  },
  commentsByTitle: { id: 'minutes.v.commentsByTitle', defaultMessage: 'Comments by {date}' },
  withReviewerTitle: { id: 'minutes.v.withReviewerTitle', defaultMessage: 'With {name} for review' },
  approvingTitle: { id: 'minutes.v.approvingTitle', defaultMessage: 'To be approved at {meeting} on {date}' },
  approvedOnBy: { id: 'minutes.v.approvedOnBy', defaultMessage: 'Approved on {date} by {name}, {role}' },
  approveTitle: { id: 'minutes.v.approveTitle', defaultMessage: 'Approve the minutes of {meeting}' },
  backTo: { id: 'minutes.v.backTo', defaultMessage: 'Back to {meeting}' },
  heldOn: { id: 'minutes.v.heldOn', defaultMessage: 'Held on {date}' },
  savedBy: { id: 'minutes.v.savedBy', defaultMessage: '{when}, by {name}' },
  sendCommentsBy: { id: 'minutes.v.sendCommentsBy', defaultMessage: 'Send any comments by {date}' },
  recordVersion: { id: 'minutes.v.recordVersion', defaultMessage: '{version}, PDF/A' },
  recordVersionNot: { id: 'minutes.v.recordVersionNot', defaultMessage: '{version}, not confirmed as PDF/A' },
  sha: { id: 'minutes.v.sha', defaultMessage: 'SHA-256 {fingerprint}' },
  stampWho: { id: 'minutes.v.stampWho', defaultMessage: '{name}, {role}' },
  stampHow: { id: 'minutes.v.stampHow', defaultMessage: '{date}, with {factors}' },
  linkedTo: {
    id: 'minutes.v.linkedTo',
    defaultMessage: 'On the agenda of {meeting} as “Minutes of the previous meeting”.',
  },
  answers: {
    id: 'minutes.v.answers',
    defaultMessage:
      '{readers, plural, one {# reader} other {# readers}}: {noComments, plural, one {# said no comments} other {# said no comments}} · {suggestions, plural, one {# suggestion} other {# suggestions}} · {notYet, plural, one {# has not answered yet} other {# have not answered yet}}',
  },
  noCommentsFrom: { id: 'minutes.v.noCommentsFrom', defaultMessage: 'No comments: {names}' },
  commentLine: { id: 'minutes.v.commentLine', defaultMessage: '{name} · {part} · {date}' },
  responseLine: { id: 'minutes.v.responseLine', defaultMessage: '{response} — {name}' },
  responseLineNote: { id: 'minutes.v.responseLineNote', defaultMessage: '{response} — {name}: {note}' },
  item: { id: 'minutes.v.item', defaultMessage: 'Item {number}' },
  itemTitle: { id: 'minutes.v.itemTitle', defaultMessage: 'Item {number} — {title}' },
  commentsBy: { id: 'minutes.v.commentsBy', defaultMessage: 'Please send any comments by {date}.' },
  draftOf: { id: 'minutes.v.draftOf', defaultMessage: 'Draft minutes of {meeting}' },
  approvedAt: {
    id: 'minutes.v.approvedAt',
    defaultMessage: 'Approved at {meeting} on {date}.',
  },
  stepApprovedAt: { id: 'minutes.v.stepApprovedAt', defaultMessage: 'Approved at {meeting}' },
  amend: {
    id: 'minutes.v.amend',
    defaultMessage: 'Apply any amendments in the editor, then {name} approves the minutes.',
  },
  waitingFor: { id: 'minutes.v.waitingFor', defaultMessage: 'Waiting for {name} to approve' },
  periodEnded: {
    id: 'minutes.v.periodEnded',
    defaultMessage:
      'The comment period has ended: {noComments, plural, one {# said no comments} other {# said no comments}}, {suggestions, plural, one {# suggestion} other {# suggestions}}, {notYet, plural, one {# did not answer} other {# did not answer}}.',
  },
  approvedOn: { id: 'minutes.v.approvedOn', defaultMessage: 'Approved on {date}' },
  correctedOn: { id: 'minutes.v.correctedOn', defaultMessage: 'Corrected on {date}' },
  versionLine: { id: 'minutes.v.versionLine', defaultMessage: 'Version {version}, made {date}' },
  readVersion: { id: 'minutes.v.readVersion', defaultMessage: 'Read version {version}' },
  yourCopyLeavesOut: { id: 'minutes.v.yourCopyLeavesOut', defaultMessage: 'Your copy leaves out {items}.' },
  redactedItem: { id: 'minutes.v.redactedItem', defaultMessage: 'item {number} ({why})' },
  copyFor: { id: 'minutes.v.copyFor', defaultMessage: '{names} — {items} left out' },
  copyOf: { id: 'minutes.v.copyOf', defaultMessage: 'The copy for {names}' },
  correctionLine: { id: 'minutes.v.correctionLine', defaultMessage: '{part} — proposed by {name} on {date}' },
  correctionReasonLine: { id: 'minutes.v.correctionReasonLine', defaultMessage: 'Why: {reason}' },
  correctionDecided: { id: 'minutes.v.correctionDecided', defaultMessage: '{state} by {name} on {date}' },
  correctionWithheld: {
    id: 'minutes.v.correctionWithheld',
    defaultMessage: 'A correction to item {number}, which your copy leaves out.',
  },
  previousMinutesMore: { id: 'minutes.v.previousMinutesMore', defaultMessage: 'Show {count} more' },
  editing: { id: 'minutes.v.editing', defaultMessage: 'Editing the draft minutes of {meeting}' },
  reviewing: { id: 'minutes.v.reviewing', defaultMessage: 'Suggesting changes to the draft minutes of {meeting}' },
  removePerson: { id: 'minutes.v.removePerson', defaultMessage: 'Remove {name}' },
  cardStage: { id: 'minutes.v.cardStage', defaultMessage: 'The minutes: {stage}.' },
  respondNamed: { id: 'minutes.v.respondNamed', defaultMessage: '{action}: {name}, {part}' },
  meetingOn: { id: 'minutes.v.meetingOn', defaultMessage: 'the meeting of {date}' },
  paren: { id: 'minutes.v.paren', defaultMessage: '({text})' },
  correctionDecidedNote: {
    id: 'minutes.v.correctionDecidedNote',
    defaultMessage: '{state} by {name} on {date}: {note}',
  },
  partSent: { id: 'minutes.v.partSent', defaultMessage: '{part} · sent on {date}' },
})
