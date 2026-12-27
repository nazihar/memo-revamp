import { defineMessages } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

/*
 * The draft page's words (redesign E05 T18, design §10.1, the `Draft` board): the `memoPage` catalogue part, which
 * loads under `/memos`. The route editor's and "Who approves this?"'s new words are here too; the labels the app already
 * had keep their `memo.*` ids (`memo-messages.ts`, `route-messages.ts`, frozen).
 */

export const drm = defineMessages({
  // Document
  documentFormat: { id: 'memoPage.draft.document.format', defaultMessage: 'Word (.docx), up to 25 MB' },
  uploadChoice: { id: 'memoPage.draft.document.upload', defaultMessage: 'Upload a Word file' },
  uploadHint: {
    id: 'memoPage.draft.document.upload.hint',
    defaultMessage: 'Drop it here or choose a file. Checked for viruses before it is stored.',
  },
  phoneReadOnly: {
    id: 'memoPage.draft.document.phone',
    defaultMessage: 'Editing the document needs a computer; on a phone you can read it.',
  },
  download: { id: 'memoPage.draft.document.download', defaultMessage: 'Download the document' },

  // Approvers
  approversLead: {
    id: 'memoPage.route.lead',
    defaultMessage: 'In order. Each gets the memo after the one before has approved it.',
  },
  fixed: {
    id: 'memoPage.route.fixed',
    defaultMessage: 'The workflow of this type names the approvers. They are shown as planned.',
  },
  kindPerson: { id: 'memoPage.route.kind.person', defaultMessage: 'Person' },
  kindPosition: { id: 'memoPage.route.kind.position', defaultMessage: 'Position' },
  kindGroup: { id: 'memoPage.route.kind.group', defaultMessage: 'Group' },
  committeeDecides: { id: 'memoPage.route.committee.decides', defaultMessage: 'The memo waits for its decision' },
  vacant: { id: 'memoPage.route.vacant', defaultMessage: 'Vacant' },
  groupAll: { id: 'memoPage.route.group.all', defaultMessage: 'All of them approve' },
  groupAny: { id: 'memoPage.route.group.any', defaultMessage: 'Any one of them approves' },
  addPerson: { id: 'memoPage.route.add.person', defaultMessage: 'A person' },
  addPersonHint: { id: 'memoPage.route.add.person.hint', defaultMessage: 'This person approves, wherever they move' },
  addPosition: { id: 'memoPage.route.add.position', defaultMessage: 'A position' },
  addPositionHint: {
    id: 'memoPage.route.add.position.hint',
    defaultMessage: 'Whoever holds the position when the memo reaches it',
  },
  addGroup: { id: 'memoPage.route.add.group', defaultMessage: 'A group' },
  addGroupHint: { id: 'memoPage.route.add.group.hint', defaultMessage: 'All of them, or any one of them, approves' },
  addPersonTitle: { id: 'memoPage.route.add.person.title', defaultMessage: 'Add a person' },
  addPositionTitle: { id: 'memoPage.route.add.position.title', defaultMessage: 'Add a position' },
  addGroupTitle: { id: 'memoPage.route.add.group.title', defaultMessage: 'Add a group' },
  add: { id: 'memoPage.route.add.confirm', defaultMessage: 'Add' },
  person: { id: 'memoPage.route.person', defaultMessage: 'Person' },
  groupMembers: { id: 'memoPage.route.group.members', defaultMessage: 'Members' },
  groupNeeds: { id: 'memoPage.route.group.needs', defaultMessage: 'At least two members.' },
  unsaved: { id: 'memoPage.route.unsaved', defaultMessage: 'Unsaved changes' },
  undo: { id: 'memoPage.route.undo', defaultMessage: 'Undo' },

  // Details
  edit: { id: 'memoPage.draft.details.edit', defaultMessage: 'Edit' },
  editLabel: { id: 'memoPage.draft.details.edit.label', defaultMessage: 'Edit the details' },
  needed: { id: 'memoPage.draft.details.needed', defaultMessage: 'Needed before you submit' },
  addValue: { id: 'memoPage.draft.details.add', defaultMessage: 'Add' },

  // Attachments and links
  attachments: { id: 'memoPage.draft.attachments', defaultMessage: 'Attachments' },
  attachmentsNone: {
    id: 'memoPage.draft.attachments.none',
    defaultMessage: 'None yet. Supporting files go here, not in the document.',
  },
  addAttachments: { id: 'memoPage.draft.step.attachments.add', defaultMessage: 'Add attachments' },
  stepClose: { id: 'memoPage.draft.step.close', defaultMessage: 'Close' },
  moreSummaryNoFiles: {
    id: 'memoPage.draft.more.summary.noFiles',
    defaultMessage: 'Linked memos, co-authors, sharing, interests and notes',
  },
  attachmentsAction: { id: 'memoPage.draft.attachments.action', defaultMessage: 'Add file' },
  showAttachments: { id: 'memoPage.draft.attachments.show', defaultMessage: 'Show attachments' },
  links: { id: 'memoPage.draft.links', defaultMessage: 'Linked memos' },
  linksNone: {
    id: 'memoPage.draft.links.none',
    defaultMessage: 'None. Link the memos this one refers to, follows up or supersedes.',
  },
  linksAction: { id: 'memoPage.draft.links.action', defaultMessage: 'Add link' },
  showLinks: { id: 'memoPage.draft.links.show', defaultMessage: 'Show links' },
  linkFollowsUp: { id: 'memoPage.draft.links.followsUp', defaultMessage: 'Follows up' },
  linkRefersTo: { id: 'memoPage.draft.links.refersTo', defaultMessage: 'Refers to' },
  linkSupersedes: { id: 'memoPage.draft.links.supersedes', defaultMessage: 'Supersedes' },
  coauthors: { id: 'memoPage.draft.coauthors', defaultMessage: 'Co-authors' },
  coauthorsNone: {
    id: 'memoPage.draft.coauthors.none',
    defaultMessage: 'Nobody. Co-authors can edit the draft with you.',
  },
  copies: { id: 'memoPage.draft.copies', defaultMessage: 'Copies' },
  copiesNone: {
    id: 'memoPage.draft.copies.none',
    defaultMessage: 'Nobody is copied. Copies can read the memo and its notes, sent at submit or after approval.',
  },
  shared: { id: 'memoPage.draft.shared', defaultMessage: 'Shared with' },
  sharedNone: {
    id: 'memoPage.draft.shared.none',
    defaultMessage: 'Nobody. Share it with someone who needs to read it.',
  },
  interests: { id: 'memoPage.draft.interests', defaultMessage: 'Declared interests' },
  interestsNone: {
    id: 'memoPage.draft.interests.none',
    defaultMessage: 'Nobody. List anyone with an interest; they cannot approve it.',
  },
  rowAdd: { id: 'memoPage.draft.row.add', defaultMessage: 'Add' },
  addCoauthorLabel: { id: 'memoPage.draft.coauthors.action', defaultMessage: 'Add a co-author' },
  declareLabel: { id: 'memoPage.draft.interests.action', defaultMessage: 'Add a declared interest' },

  // Readiness
  privacy: { id: 'memoPage.draft.ready.privacy', defaultMessage: 'Only you and your co-authors can see this draft.' },
  done: { id: 'memoPage.draft.ready.done', defaultMessage: '(done)' },
  todo: { id: 'memoPage.draft.ready.todo', defaultMessage: '(to do)' },
  checkBasics: { id: 'memoPage.draft.ready.basics', defaultMessage: 'Subject, type and classification' },
  checkDetails: { id: 'memoPage.draft.ready.details', defaultMessage: 'Details' },
  detailsDone: { id: 'memoPage.draft.ready.details.done', defaultMessage: 'All required fields filled' },
  checkDocument: { id: 'memoPage.draft.ready.document', defaultMessage: 'Document' },
  documentTodo: {
    id: 'memoPage.draft.ready.document.todo',
    defaultMessage: 'Start from the template or upload a Word file',
  },
  checkApprovers: { id: 'memoPage.draft.ready.approvers', defaultMessage: 'Approvers' },
  approversUnsaved: {
    id: 'memoPage.draft.ready.approvers.unsaved',
    defaultMessage: 'Save your changes to the approvers',
  },
  approversEmpty: { id: 'memoPage.draft.ready.approvers.empty', defaultMessage: 'Add at least one approver' },
  approversShort: {
    id: 'memoPage.draft.ready.approvers.short',
    defaultMessage: 'The delegation of authority needs more approvers',
  },
  approversFixed: { id: 'memoPage.draft.ready.approvers.fixed', defaultMessage: 'Named by the workflow' },
  submit: { id: 'memoPage.draft.submit', defaultMessage: 'Submit for approval' },
  notReady: { id: 'memoPage.draft.submit.notReady', defaultMessage: 'Finish the list above to submit.' },
  readyNote: { id: 'memoPage.draft.submit.ready', defaultMessage: 'Ready to submit.' },

  // Steps (the `Draft` board, 2026-12-13)
  rename: { id: 'memoPage.draft.rename', defaultMessage: 'Change the subject or classification' },
  stepEdit: { id: 'memoPage.draft.step.edit', defaultMessage: 'Edit' },
  stepFillIn: { id: 'memoPage.draft.step.fillIn', defaultMessage: 'Fill in' },
  detailsLead: {
    id: 'memoPage.draft.step.details.lead',
    defaultMessage: 'What the approvers need to know. The template is filled from these.',
  },
  detailsNone: {
    id: 'memoPage.draft.step.details.none',
    defaultMessage: 'Nothing given yet. Every field is optional.',
  },
  saveContinue: { id: 'memoPage.draft.step.details.save', defaultMessage: 'Save and continue' },
  saveGaps: {
    id: 'memoPage.draft.step.details.gaps',
    defaultMessage: 'You can save with gaps. Fields not marked optional are needed before you submit.',
  },
  documentLead: {
    id: 'memoPage.draft.step.document.lead',
    defaultMessage: 'The memo itself, as the approvers will read it.',
  },
  documentChoose: {
    id: 'memoPage.draft.step.document.choose',
    defaultMessage: 'The memo itself, as the approvers will read it. Start from the template or bring your own.',
  },
  addDocument: { id: 'memoPage.draft.step.document.add', defaultMessage: 'Add the document' },
  documentUploadTodo: { id: 'memoPage.draft.step.document.uploadTodo', defaultMessage: 'Upload a Word file' },
  documentChooseUpload: {
    id: 'memoPage.draft.step.document.chooseUpload',
    defaultMessage: 'The memo itself, as the approvers will read it, as a Word file.',
  },
  documentWriteTodo: {
    id: 'memoPage.draft.step.document.writeTodo',
    defaultMessage: 'Write it in the browser or upload a Word file',
  },
  documentChooseWrite: {
    id: 'memoPage.draft.step.document.chooseWrite',
    defaultMessage: 'The memo itself, as the approvers will read it. Write it here or bring your own.',
  },
  writeHere: { id: 'memoPage.draft.step.document.write', defaultMessage: 'Write it in the browser' },
  writeHereHint: {
    id: 'memoPage.draft.step.document.write.hint',
    defaultMessage:
      'A new Word document opens in the editor, headed with the memo type, subject, classification, author and date.',
  },
  uploadOwn: { id: 'memoPage.draft.step.document.upload', defaultMessage: 'Upload your own Word file' },
  uploadOwnHint: {
    id: 'memoPage.draft.step.document.upload.hint',
    defaultMessage: 'Drop it here, or choose it. Word (.docx), up to 25 MB, checked for viruses.',
  },
  approversNeeded: {
    id: 'memoPage.draft.step.approvers.needed',
    defaultMessage: 'In order. Each gets the memo after the one before approves.',
  },
  more: { id: 'memoPage.draft.more', defaultMessage: 'More options' },
  moreSummary: {
    id: 'memoPage.draft.more.summary',
    defaultMessage: 'Attachments, linked memos, co-authors, sharing, interests and notes',
  },
  sharing: { id: 'memoPage.draft.sharing', defaultMessage: 'Sharing and copies' },
  sharingNone: {
    id: 'memoPage.draft.sharing.none',
    defaultMessage: 'Nobody yet. Share it to let someone read it; copies are sent when you submit or after approval.',
  },
  notes: { id: 'memoPage.draft.notes', defaultMessage: 'Notes' },
  notesNone: {
    id: 'memoPage.draft.notes.none',
    defaultMessage: 'Notes are kept with the memo and cannot be edited.',
  },
  notesAction: { id: 'memoPage.draft.notes.action', defaultMessage: 'Notes' },
  coauthorsAdd: { id: 'memoPage.draft.coauthors.add', defaultMessage: 'Add' },
  allDone: { id: 'memoPage.draft.submit.allDone', defaultMessage: 'Every step is done.' },
  pressToFinish: {
    id: 'memoPage.draft.submit.pressToFinish',
    defaultMessage: 'Pressing it takes you to the next step to finish.',
  },
  stepsLabel: { id: 'memoPage.draft.steps', defaultMessage: 'Steps' },
  nobodyToday: { id: 'memoPage.draft.step.approvers.nobody', defaultMessage: 'Nobody can take it today' },
})

export const drmv = defineMessages<{
  documentLine: { number: number; time: string }
  templateHint: { type: string }
  positionNow: { holder: string }
  moveUp: { name: string }
  moveDown: { name: string }
  remove: { name: string }
  doaMissing: { rule: string; position: string }
  addPosition: { position: string }
  detailsTitle: { type: string }
  addField: { field: string }
  files: { count: number }
  linkFirst: { kind: string; reference: string; subject: string; more: number }
  names: { names: string; more: number }
  coauthorsSome: { names: string }
  title: { count: number }
  basicsText: { type: string; classification: string }
  detailsTodo: { fields: string; count: number }
  documentDone: { number: number }
  approversDone: { count: number; doa: string }
  approversPosition: { position: string }
  firstHolder: { holder: string }
  detailsNeeded: { fields: string; count: number }
  templateFromDetails: { type: string }
  templateFromSubject: { type: string }
  approversFixedLead: { type: string }
  stepsLeft: { count: number }
  stillToDo: { steps: string }
  removeName: { name: string }
  chainMode: { title: string; mode: string }
  approversStuck: { step: string }
  sharedWith: { names: string }
  copiedTo: { names: string }
  attachmentsAdded: { added: number; needed: number }
  attachmentsNote: { note: string }
}>({
  attachmentsAdded: {
    id: 'memoPage.draft.step.attachments.added',
    defaultMessage: '{added, number} of {needed, number} added',
  },
  attachmentsNote: { id: 'memoPage.draft.step.attachments.note', defaultMessage: 'Needed: {note}' },
  detailsNeeded: {
    id: 'memoPage.draft.step.details.needed',
    defaultMessage: '{fields} {count, plural, one {is} other {are}} still needed',
  },
  templateFromDetails: {
    id: 'memoPage.draft.step.document.template',
    defaultMessage: 'The {type} template, filled with your details from step 1. Then you edit it in the browser.',
  },
  templateFromSubject: {
    id: 'memoPage.draft.step.document.template.subject',
    defaultMessage: 'The {type} template, filled with the subject and classification. Then you edit it in the browser.',
  },
  approversFixedLead: {
    id: 'memoPage.draft.step.approvers.fixed',
    defaultMessage: 'Set by the {type} workflow. Each gets the memo after the one before approves.',
  },
  stepsLeft: {
    id: 'memoPage.draft.submit.left',
    defaultMessage: '{count, plural, =0 {Ready to submit} one {# step left} other {# steps left}}',
  },
  stillToDo: { id: 'memoPage.draft.submit.todo', defaultMessage: 'Still to do: {steps}.' },
  removeName: { id: 'memoPage.draft.remove', defaultMessage: 'Remove {name}' },
  approversStuck: {
    id: 'memoPage.draft.step.approvers.stuck',
    defaultMessage: 'Nobody can take the {step} step today. Submitted now, the memo would wait there.',
  },
  chainMode: {
    id: 'memoPage.draft.step.approvers.mode',
    defaultMessage: '{title} · {mode, select, ALL {all of them} other {any one}}',
  },
  sharedWith: { id: 'memoPage.draft.sharing.shared', defaultMessage: 'Shared with {names}' },
  copiedTo: { id: 'memoPage.draft.sharing.copied', defaultMessage: 'Copied to {names}' },
  documentLine: { id: 'memoPage.draft.document.line', defaultMessage: 'Version {number} · uploaded {time}' },
  templateHint: {
    id: 'memoPage.draft.document.template.hint',
    defaultMessage: 'Fills the {type} template with this memo’s details. You can still upload your own file.',
  },
  positionNow: { id: 'memoPage.route.position.now', defaultMessage: 'Now {holder}' },
  moveUp: { id: 'memoPage.route.moveUp', defaultMessage: 'Move {name} up' },
  moveDown: { id: 'memoPage.route.moveDown', defaultMessage: 'Move {name} down' },
  remove: { id: 'memoPage.route.remove', defaultMessage: 'Remove {name}' },
  doaMissing: {
    id: 'memoPage.route.doaMissing',
    defaultMessage:
      'The delegation of authority for {rule} ends with the {position}. Without them, submitting is refused.',
  },
  addPosition: { id: 'memoPage.route.addPosition', defaultMessage: 'Add {position}' },
  detailsTitle: { id: 'memoPage.draft.details.title', defaultMessage: '{type} details' },
  addField: { id: 'memoPage.draft.details.add.label', defaultMessage: 'Add {field}' },
  files: { id: 'memoPage.draft.attachments.some', defaultMessage: '{count, plural, one {# file} other {# files}}' },
  linkFirst: {
    id: 'memoPage.draft.links.some',
    defaultMessage: '{kind} {reference} · {subject}{more, plural, =0 {} other { and # more}}',
  },
  names: { id: 'memoPage.draft.names', defaultMessage: '{names}{more, plural, =0 {} other { and # more}}' },
  coauthorsSome: { id: 'memoPage.draft.coauthors.some', defaultMessage: '{names}: can edit this draft with you' },
  title: {
    id: 'memoPage.draft.ready.title',
    defaultMessage:
      '{count, plural, =0 {Ready to submit} one {# thing before you submit} other {# things before you submit}}',
  },
  basicsText: { id: 'memoPage.draft.ready.basics.text', defaultMessage: '{type} · {classification}' },
  detailsTodo: {
    id: 'memoPage.draft.ready.details.todo',
    defaultMessage: '{fields} {count, plural, one {is} other {are}} still empty',
  },
  documentDone: { id: 'memoPage.draft.ready.document.done', defaultMessage: 'Word document, version {number}' },
  approversDone: {
    id: 'memoPage.draft.ready.approvers.done',
    defaultMessage:
      '{count, plural, one {# approver} other {# approvers}}{doa, select, met {, delegation of authority met} other {}}',
  },
  approversPosition: {
    id: 'memoPage.draft.ready.approvers.position',
    defaultMessage: '{position} is required for this amount',
  },
  firstHolder: { id: 'memoPage.draft.submit.first', defaultMessage: 'Goes to {holder} first.' },
})

/** "Who approves this?"'s words for the members the rule names (X6). */
export const dom = defineMessages({
  onRoute: { id: 'memoPage.doa.onRoute', defaultMessage: 'On your route' },
  notOnRoute: { id: 'memoPage.doa.notOnRoute', defaultMessage: 'Not on your route' },
  canApprove: { id: 'memoPage.doa.canApprove', defaultMessage: 'Who can give it today' },
  enforced: {
    id: 'memoPage.doa.enforced',
    defaultMessage: 'This type of memo cannot be submitted until your route covers every group.',
  },
})

export const domv = defineMessages<{
  member: { title: string; holder: string }
  memberVacant: { title: string }
}>({
  member: { id: 'memoPage.doa.member', defaultMessage: '{title} · now {holder}' },
  memberVacant: { id: 'memoPage.doa.member.vacant', defaultMessage: '{title} · vacant' },
})

/** Texts that name the committee in the organisation's words (ADR-0032). */
export const drmt = defineMessages<{
  kindCommittee: TermValues
  addCommittee: TermValues
  addCommitteeHint: TermValues
}>({
  kindCommittee: { id: 'memoPage.route.kind.committee', defaultMessage: '{Forum}' },
  addCommittee: { id: 'memoPage.route.add.committee', defaultMessage: 'Add a {forum}' },
  addCommitteeHint: {
    id: 'memoPage.route.add.committee.hint',
    defaultMessage: 'The memo waits here until the {forum} has decided. Approved, it goes on to the next approver.',
  },
})
