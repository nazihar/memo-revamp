import { defineMessages } from 'react-intl'

/**
 * The admin kit's words (redesign E07 T1). Their ids start with `adminKit`, the catalogue part that loads on every page
 * under `/admin` and on the gallery (`i18n/catalogue-parts.json`).
 */
export const adminKitMessages = defineMessages({
  // Admin lists (Rules §9).
  clearFilter: { id: 'adminKit.list.clearFilter', defaultMessage: 'Clear filters' },
  filters: { id: 'adminKit.list.filters', defaultMessage: 'Filters' },
  showResults: { id: 'adminKit.list.showResults', defaultMessage: 'Show results' },

  // Versions and review (Rules §9).
  stateDraft: { id: 'adminKit.version.state.draft', defaultMessage: 'Draft' },
  stateInReview: { id: 'adminKit.version.state.inReview', defaultMessage: 'In review' },
  statePublished: { id: 'adminKit.version.state.published', defaultMessage: 'Published' },
  stateRetired: { id: 'adminKit.version.state.retired', defaultMessage: 'Retired' },
  versionLabel: { id: 'adminKit.version.label', defaultMessage: 'Version' },
  searchVersions: { id: 'adminKit.version.search', defaultMessage: 'Search versions' },
  noVersions: { id: 'adminKit.version.none', defaultMessage: 'No versions found.' },
  versionPanel: { id: 'adminKit.version.panel', defaultMessage: 'The version shown' },
  reviewNote: {
    id: 'adminKit.version.reviewNote',
    defaultMessage: 'Check the changes, then publish it or send it back.',
  },
  waitingForReview: {
    id: 'adminKit.version.waitingForReview',
    defaultMessage: 'Waiting for a second administrator to publish it or send it back.',
  },
  selfReview: {
    id: 'adminKit.version.selfReview',
    defaultMessage: 'You submitted it, so someone else has to review it.',
  },
  readOnlyInReview: {
    id: 'adminKit.version.readOnly.inReview',
    defaultMessage: 'In review: nothing can change until it is published or sent back.',
  },
  readOnlyPublished: {
    id: 'adminKit.version.readOnly.published',
    defaultMessage: 'Only a draft can change. Start a new draft to change it.',
  },
  readOnlyRetired: {
    id: 'adminKit.version.readOnly.retired',
    defaultMessage: 'This version is retired and cannot change.',
  },
  readOnlyNoPermission: {
    id: 'adminKit.version.readOnly.noPermission',
    defaultMessage: 'You can read this draft; your roles do not let you change it.',
  },
  unsaved: { id: 'adminKit.version.unsaved', defaultMessage: 'Unsaved changes. Save before submitting.' },
  draftNote: {
    id: 'adminKit.version.draftNote',
    defaultMessage: 'Submit it for review when it is ready. A second administrator publishes it.',
  },
  saveFirst: { id: 'adminKit.version.saveFirst', defaultMessage: 'Save the changes before submitting.' },
  save: { id: 'adminKit.version.save', defaultMessage: 'Save' },
  submit: { id: 'adminKit.version.submit', defaultMessage: 'Submit for review' },
  submitTitle: { id: 'adminKit.version.submit.title', defaultMessage: 'Submit the draft for review?' },
  submitText: {
    id: 'adminKit.version.submit.text',
    defaultMessage:
      'It can no longer be edited while it is in review. A second administrator publishes it or sends it back to you.',
  },
  submitConfirm: { id: 'adminKit.version.submit.confirm', defaultMessage: 'Submit' },
  sendBack: { id: 'adminKit.version.sendBack', defaultMessage: 'Send back' },
  approve: { id: 'adminKit.version.approve', defaultMessage: 'Approve and publish' },
  newDraft: { id: 'adminKit.version.newDraft', defaultMessage: 'New draft' },
  remark: { id: 'adminKit.version.remark', defaultMessage: 'Remark' },
  sendBackLead: {
    id: 'adminKit.version.sendBackLead',
    defaultMessage: 'The author gets it back as a draft with your remark.',
  },
  approveLead: {
    id: 'adminKit.version.approveLead',
    defaultMessage: 'It applies as soon as it is published. You may be asked to confirm it is you.',
  },
  submitted: { id: 'adminKit.version.submitted', defaultMessage: 'Submitted for review.' },
  saved: { id: 'adminKit.version.saved', defaultMessage: 'Saved.' },
  done: { id: 'adminKit.version.done', defaultMessage: 'Done.' },
  fixThese: { id: 'adminKit.version.fixThese', defaultMessage: 'Fix these before saving:' },
  conflict: {
    id: 'adminKit.version.conflict',
    defaultMessage: 'Someone else changed this version. It has been reloaded with their changes.',
  },
  conflictKept: {
    id: 'adminKit.version.conflictKept',
    defaultMessage: 'Someone else changed this version meanwhile. Your changes are still here.',
  },
  samePerson: {
    id: 'adminKit.version.samePerson',
    defaultMessage: 'Someone other than the submitter has to review it.',
  },
  draftExists: {
    id: 'adminKit.version.draftExists',
    defaultMessage: 'There is a draft or a version in review already. Open it instead.',
  },
  movedOn: { id: 'adminKit.version.movedOn', defaultMessage: 'This version has moved on. Reload and try again.' },
  failed: { id: 'adminKit.version.failed', defaultMessage: 'That did not work. Try again.' },

  // The Save bar of a settings page (design §3.6).
  saveBarUnsaved: { id: 'adminKit.saveBar.unsaved', defaultMessage: 'Unsaved changes.' },
  saveBarConflict: {
    id: 'adminKit.saveBar.conflict',
    defaultMessage:
      'Someone else changed these settings meanwhile. Reload to see their version; your changes here are not saved.',
  },
  saveBarReload: { id: 'adminKit.saveBar.reload', defaultMessage: 'Reload' },

  // Changes (before → after).
  changesWhat: { id: 'adminKit.changes.what', defaultMessage: 'What' },
  changesChange: { id: 'adminKit.changes.change', defaultMessage: 'Change' },
  changesAfter: { id: 'adminKit.changes.after', defaultMessage: 'This version' },
  changeAdded: { id: 'adminKit.changes.added', defaultMessage: 'Added' },
  changeRemoved: { id: 'adminKit.changes.removed', defaultMessage: 'Removed' },
  changeChanged: { id: 'adminKit.changes.changed', defaultMessage: 'Changed' },
  changesCaption: { id: 'adminKit.changes.caption', defaultMessage: 'Changes in this version' },
  changesFirst: { id: 'adminKit.changes.first', defaultMessage: 'The first version: everything in it is new.' },
  changesNone: { id: 'adminKit.changes.none', defaultMessage: 'No changes.' },
  nothing: { id: 'adminKit.changes.nothing', defaultMessage: '(none)' },
})

/** Messages with values. */
export const adminKitValues = defineMessages<{
  rowMenu: { name: string }
  results: { count: number }
  showCount: { count: number }
  versionNumber: { number: number }
  submittedBy: { name: string; date: string }
  sentBackBy: { name: string; date: string }
  startedBy: { name: string; date: string }
  publishedOn: { name: string; date: string }
  publishedOnNoName: { date: string }
  otherOpen: { number: number }
  openVersion: { number: number }
  approveTitle: { number: number }
  sendBackTitle: { number: number }
  before: { number: number }
  stateWithSuffix: { state: string; suffix: string }
  fieldProblem: { label: string; message: string }
}>({
  rowMenu: { id: 'adminKit.list.rowMenu', defaultMessage: 'Actions for {name}' },
  results: { id: 'adminKit.list.results', defaultMessage: '{count, plural, one {# result} other {# results}}' },
  showCount: {
    id: 'adminKit.list.showCount',
    defaultMessage: 'Show {count, plural, one {# result} other {# results}}',
  },
  versionNumber: { id: 'adminKit.version.number', defaultMessage: 'Version {number}' },
  submittedBy: { id: 'adminKit.version.submittedBy', defaultMessage: 'Submitted by {name}, {date}' },
  sentBackBy: { id: 'adminKit.version.sentBackBy', defaultMessage: 'Sent back by {name}, {date}' },
  startedBy: { id: 'adminKit.version.startedBy', defaultMessage: 'Started by {name}, {date}' },
  publishedOn: { id: 'adminKit.version.publishedOn', defaultMessage: 'Approved by {name}, {date}' },
  publishedOnNoName: { id: 'adminKit.version.publishedOnNoName', defaultMessage: 'Since {date}' },
  otherOpen: {
    id: 'adminKit.version.otherOpen',
    defaultMessage: 'Changes are being made in version {number}.',
  },
  openVersion: { id: 'adminKit.version.open', defaultMessage: 'Open version {number}' },
  approveTitle: { id: 'adminKit.version.approveTitle', defaultMessage: 'Publish version {number}?' },
  sendBackTitle: { id: 'adminKit.version.sendBackTitle', defaultMessage: 'Send version {number} back?' },
  before: { id: 'adminKit.changes.before', defaultMessage: 'Before (version {number})' },
  stateWithSuffix: { id: 'adminKit.version.stateWithSuffix', defaultMessage: '{state} · {suffix}' },
  fieldProblem: { id: 'adminKit.version.fieldProblem', defaultMessage: '{label}: {message}' },
})
