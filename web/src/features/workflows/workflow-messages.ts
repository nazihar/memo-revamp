import { defineMessages } from 'react-intl'

/** Texts of the workflow definition screens (design E03 §12); the `workflows.` ids load with the admin catalogue part. */
export const wm = defineMessages({
  title: { id: 'workflows.title', defaultMessage: 'Workflows' },
  lead: {
    id: 'workflows.lead',
    defaultMessage:
      'How memos move from step to step. A version is written, reviewed by someone else, then published; memos keep the version they started on.',
  },
  caption: { id: 'workflows.caption', defaultMessage: 'Workflow definitions of the organisation' },
  add: { id: 'workflows.add', defaultMessage: 'New workflow' },
  colName: { id: 'workflows.col.name', defaultMessage: 'Name' },
  colKey: { id: 'workflows.col.key', defaultMessage: 'Key' },
  colPublished: { id: 'workflows.col.published', defaultMessage: 'Published' },
  colOpen: { id: 'workflows.col.open', defaultMessage: 'In progress' },
  none: { id: 'workflows.none', defaultMessage: 'None' },
  builtIn: { id: 'workflows.builtIn', defaultMessage: 'Built-in' },
  fragment: { id: 'workflows.fragment', defaultMessage: 'Sub-workflow' },
  notFound: { id: 'workflows.notFound', defaultMessage: 'This workflow does not exist.' },
  goToWorkflows: { id: 'workflows.goToWorkflows', defaultMessage: 'Go to Workflows' },

  createTitle: { id: 'workflows.create.title', defaultMessage: 'New workflow' },
  key: { id: 'workflows.field.key', defaultMessage: 'Key' },
  keyHint: {
    id: 'workflows.field.key.hint',
    defaultMessage: 'Lower case letters, digits and dashes, starting with a letter. It never changes.',
  },
  name: { id: 'workflows.field.name', defaultMessage: 'Name' },
  description: { id: 'workflows.field.description', defaultMessage: 'Description' },
  fragmentField: { id: 'workflows.field.fragment', defaultMessage: 'Meant to be used inside other workflows' },
  create: { id: 'workflows.create.submit', defaultMessage: 'Create draft' },
  cancel: { id: 'workflows.cancel', defaultMessage: 'Cancel' },
  /** A key's format, for workflows and queues alike (owner feedback 2026-12-19: one statement, not the hint). */
  keyFormat: {
    id: 'workflows.key.format',
    defaultMessage: 'Lower-case letters, digits and dashes, starting with a letter.',
  },

  body: { id: 'workflows.body', defaultMessage: 'Definition' },
  bodyHint: {
    id: 'workflows.body.hint',
    defaultMessage: 'The definition as JSON (schema version 2). Save keeps a draft even while it has problems.',
  },
  bodyInvalidJson: { id: 'workflows.body.invalidJson', defaultMessage: 'This is not valid JSON.' },
  problems: { id: 'workflows.problems', defaultMessage: 'Problems' },
  noProblems: { id: 'workflows.problems.none', defaultMessage: 'No problems found.' },
  validate: { id: 'workflows.action.validate', defaultMessage: 'Check' },
  retire: { id: 'workflows.action.retire', defaultMessage: 'Retire' },
  export: { id: 'workflows.action.export', defaultMessage: 'Export' },
  import: { id: 'workflows.action.import', defaultMessage: 'Import a file' },
  approveLead: {
    id: 'workflows.approve.lead',
    defaultMessage:
      'New memos use it from now on; the version published before is retired. You may be asked to confirm it is you.',
  },
  retireTitle: { id: 'workflows.retire.title', defaultMessage: 'Retire this version?' },
  retireLead: {
    id: 'workflows.retire.lead',
    defaultMessage: 'New memos cannot use this workflow any more. Memos already on it keep running.',
  },
  done: { id: 'workflows.done', defaultMessage: 'Done.' },
  failed: { id: 'workflows.failed', defaultMessage: 'That did not work. Try again.' },
  inUse: { id: 'workflows.refused.inUse', defaultMessage: 'A memo type still uses this workflow.' },
  invalid: { id: 'workflows.refused.invalid', defaultMessage: 'Fix the problems first.' },

  migration: { id: 'workflows.migration', defaultMessage: 'Memos on older versions' },
  migrationLead: {
    id: 'workflows.migration.lead',
    defaultMessage:
      'Memos keep the version they started on. You can move those whose current step still exists to the published version.',
  },
  migrationCaption: { id: 'workflows.migration.caption', defaultMessage: 'Running memos on other versions' },
  preview: { id: 'workflows.migration.preview', defaultMessage: 'Find memos' },
  migrate: { id: 'workflows.migration.migrate', defaultMessage: 'Move selected' },
  migrateTitle: { id: 'workflows.migration.migrate.title', defaultMessage: 'Move the selected memos?' },
  migrateText: {
    id: 'workflows.migration.migrate.text',
    defaultMessage: 'They carry on under this version from the step they are at. This cannot be undone.',
  },
  colMemo: { id: 'workflows.col.memo', defaultMessage: 'Memo' },
  colFrom: { id: 'workflows.col.from', defaultMessage: 'On version' },
  colAt: { id: 'workflows.col.at', defaultMessage: 'At' },
  colCan: { id: 'workflows.col.can', defaultMessage: 'Can move' },
  restricted: { id: 'workflows.restricted', defaultMessage: 'Restricted memo' },
  moved: { id: 'workflows.migration.moved', defaultMessage: 'Moved' },
  yes: { id: 'workflows.yes', defaultMessage: 'Yes' },
  nothingToMove: { id: 'workflows.migration.none', defaultMessage: 'No memos run on other versions.' },
  nothingToMoveLead: {
    id: 'workflows.migration.none.lead',
    defaultMessage: 'Running memos on older versions of this workflow appear here, to move to this one.',
  },

  // The list on the admin kit (redesign E07 T7).
  tabs: { id: 'workflows.list.tabs', defaultMessage: 'Which workflows' },
  tabAll: { id: 'workflows.list.tab.all', defaultMessage: 'All' },
  tabMain: { id: 'workflows.list.tab.main', defaultMessage: 'Workflows' },
  tabSub: { id: 'workflows.list.tab.sub', defaultMessage: 'Sub-workflows' },
  tabOpen: { id: 'workflows.list.tab.open', defaultMessage: 'Changes in progress' },
  filter: { id: 'workflows.list.filter', defaultMessage: 'Search workflows' },
  filterPlaceholder: { id: 'workflows.list.filter.placeholder', defaultMessage: 'Search name or key…' },
  colActions: { id: 'workflows.col.actions', defaultMessage: 'Actions' },
  open: { id: 'workflows.list.open', defaultMessage: 'Open' },
  emptyTitle: { id: 'workflows.list.empty', defaultMessage: 'No workflows yet.' },
  emptyLead: {
    id: 'workflows.list.empty.lead',
    defaultMessage: 'Make the first one. It starts as a draft; someone else reviews it before it is published.',
  },
  noMatch: { id: 'workflows.list.noMatch', defaultMessage: 'No workflow matches.' },
  noMatchLead: { id: 'workflows.list.noMatch.lead', defaultMessage: 'Try another name or key, or another tab.' },
  createLead: {
    id: 'workflows.create.lead',
    defaultMessage: 'It starts as a draft. Someone else reviews it before it is published.',
  },

  // The builder on the versioned-editor shell (redesign E07 T7).
  locked: {
    id: 'workflows.locked',
    defaultMessage: 'This workflow is built in and cannot change. Make a new workflow to use other steps.',
  },
})

export const stateLabels = defineMessages({
  DRAFT: { id: 'workflows.state.draft', defaultMessage: 'Draft' },
  IN_REVIEW: { id: 'workflows.state.inReview', defaultMessage: 'In review' },
  PUBLISHED: { id: 'workflows.state.published', defaultMessage: 'Published' },
  RETIRED: { id: 'workflows.state.retired', defaultMessage: 'Retired' },
})

/** Why a memo cannot move to the published version (design E03 §4.7). */
export const migrationReasons = defineMessages({
  WRONG_STATE: { id: 'workflows.reason.wrongState', defaultMessage: 'It is not running any more' },
  STEP_MISSING: { id: 'workflows.reason.stepMissing', defaultMessage: 'Its current step is not in the new version' },
  STEP_CHANGED: { id: 'workflows.reason.stepChanged', defaultMessage: 'Its current step works differently there' },
  NOT_OLDER: { id: 'workflows.reason.notOlder', defaultMessage: 'It is on a newer version' },
  OTHER_DEFINITION: { id: 'workflows.reason.otherDefinition', defaultMessage: 'It runs another workflow' },
})

export const wmv = defineMessages<{
  version: { number: number }
  versionState: { number: number; state: string }
  selectMemo: { reference: string }
  migrated: { count: number }
  footer: { count: number }
  running: { count: number }
}>({
  footer: {
    id: 'workflows.list.footer',
    defaultMessage: '{count, plural, one {# workflow.} other {# workflows.}} Memos keep the version they started on.',
  },
  running: {
    id: 'workflows.running',
    defaultMessage: '{count, plural, =0 {No memos run on it.} one {# memo runs on it.} other {# memos run on it.}}',
  },
  version: { id: 'workflows.version', defaultMessage: 'Version {number}' },
  versionState: { id: 'workflows.versionState', defaultMessage: 'Version {number} · {state}' },
  selectMemo: { id: 'workflows.migration.select', defaultMessage: 'Select {reference}' },
  migrated: {
    id: 'workflows.migration.migrated',
    defaultMessage: '{count, plural, one {# memo moved.} other {# memos moved.}}',
  },
})
