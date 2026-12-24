import { defineMessages } from 'react-intl'

/**
 * Texts of the memo-type admin (Phase 3 E01 T6; redesign E07 T5). The `memoTypes` prefix loads with `/admin/memo-types`
 * (the `memoAdmin` part). The version bar, the review dialogs and the changes table use the admin kit's words.
 */
export const tm = defineMessages({
  notFound: { id: 'memoTypes.notFound', defaultMessage: 'This memo type does not exist, or you may not see it.' },
  goToTypes: { id: 'memoTypes.goToTypes', defaultMessage: 'Go to Memo types' },
  title: { id: 'memoTypes.title', defaultMessage: 'Memo types' },
  lead: {
    id: 'memoTypes.lead',
    defaultMessage:
      'What people choose when they write a memo: its form, numbering and approval. Every change is reviewed by a second administrator before it applies.',
  },
  add: { id: 'memoTypes.add', defaultMessage: 'New memo type' },
  addLead: {
    id: 'memoTypes.add.lead',
    defaultMessage:
      'It starts as a draft. You fill in its form, numbering and approval, then a second administrator publishes it.',
  },
  caption: { id: 'memoTypes.caption', defaultMessage: 'Memo types of the organisation' },
  colName: { id: 'memoTypes.col.name', defaultMessage: 'Name' },
  colCode: { id: 'memoTypes.col.code', defaultMessage: 'Code' },
  colPublished: { id: 'memoTypes.col.published', defaultMessage: 'Published' },
  colChanges: { id: 'memoTypes.col.changes', defaultMessage: 'Changes' },
  colStatus: { id: 'memoTypes.col.status', defaultMessage: 'Status' },
  colActions: { id: 'memoTypes.col.actions', defaultMessage: 'Actions' },
  open: { id: 'memoTypes.open', defaultMessage: 'Open' },
  notPublished: { id: 'memoTypes.notPublished', defaultMessage: 'Not yet' },
  noChanges: { id: 'memoTypes.noChanges', defaultMessage: 'None' },
  active: { id: 'memoTypes.active', defaultMessage: 'In use' },
  inactive: { id: 'memoTypes.inactive', defaultMessage: 'Switched off' },
  // The list's tabs, filter and empty states (Rules §9).
  show: { id: 'memoTypes.list.show', defaultMessage: 'Memo types to show' },
  tabAll: { id: 'memoTypes.list.all', defaultMessage: 'All' },
  filter: { id: 'memoTypes.list.filter', defaultMessage: 'Search memo types' },
  filterPlaceholder: { id: 'memoTypes.list.filterPlaceholder', defaultMessage: 'Search name or code…' },
  emptyTitle: { id: 'memoTypes.list.emptyTitle', defaultMessage: 'No memo types yet' },
  emptyDescription: {
    id: 'memoTypes.list.emptyDescription',
    defaultMessage: 'Make the first one, so people can write memos of it. A second administrator publishes it.',
  },
  noMatch: { id: 'memoTypes.list.noMatch', defaultMessage: 'No memo type matches.' },
  noMatchHint: { id: 'memoTypes.list.noMatchHint', defaultMessage: 'Try another name or code, or another tab.' },
  // Switching a type off and on.
  switchOff: { id: 'memoTypes.switchOff', defaultMessage: 'Switch off' },
  switchOn: { id: 'memoTypes.switchOn', defaultMessage: 'Switch on' },
  switchOffLead: {
    id: 'memoTypes.switchOff.lead',
    defaultMessage:
      'People can no longer choose it for new memos. Memos already written keep it, and you can switch it on again.',
  },
  keep: { id: 'memoTypes.switchOff.keep', defaultMessage: 'Keep' },
  name: { id: 'memoTypes.name', defaultMessage: 'Name' },
  code: { id: 'memoTypes.code', defaultMessage: 'Code' },
  codeHint: {
    id: 'memoTypes.code.hint',
    defaultMessage: 'Up to 10 capital letters, digits or hyphens; used in memo numbers.',
  },
  codeFormat: {
    id: 'memoTypes.code.format',
    defaultMessage: 'Capital letters, digits and hyphens, starting with a letter or digit; 10 at most.',
  },
  create: { id: 'memoTypes.create', defaultMessage: 'Create draft' },
  cancel: { id: 'memoTypes.cancel', defaultMessage: 'Cancel' },
  failed: { id: 'memoTypes.failed', defaultMessage: 'That did not work. Try again.' },
  done: { id: 'memoTypes.done', defaultMessage: 'Saved.' },
  LAST_ACTIVE: { id: 'memoTypes.reason.lastActive', defaultMessage: 'Keep at least one memo type in use.' },
  ALREADY_STARTED: {
    id: 'memoTypes.reason.alreadyStarted',
    defaultMessage: 'This counter has given numbers already; its first number cannot be set.',
  },
  TEMPLATE_NOT_PREVIEWED: {
    id: 'memoTypes.reason.templateNotPreviewed',
    defaultMessage: 'Preview the template before submitting the version. It is on the Form tab.',
  },
  TEMPLATE_PROBLEMS: {
    id: 'memoTypes.reason.templateProblems',
    defaultMessage: 'The template has problems: fix them in Word, upload it again and preview it.',
  },
  tabSettings: { id: 'memoTypes.tab.settings', defaultMessage: 'Settings' },
  tabForm: { id: 'memoTypes.tab.form', defaultMessage: 'Form' },
  tabNumbering: { id: 'memoTypes.tab.numbering', defaultMessage: 'Numbering' },
  tabChanges: { id: 'memoTypes.tab.changes', defaultMessage: 'Changes' },
  tabs: { id: 'memoTypes.tabs', defaultMessage: 'Parts of the memo type' },
  // Settings, in four cards (design §4.3).
  cardBasics: { id: 'memoTypes.card.basics', defaultMessage: 'Basics' },
  cardApproval: { id: 'memoTypes.card.approval', defaultMessage: 'Approval' },
  cardRecords: { id: 'memoTypes.card.records', defaultMessage: 'Records' },
  classification: { id: 'memoTypes.classification', defaultMessage: 'Default classification' },
  lowest: { id: 'memoTypes.lowest', defaultMessage: 'Lowest level' },
  searchClassifications: { id: 'memoTypes.searchClassifications', defaultMessage: 'Search classifications' },
  noClassifications: { id: 'memoTypes.noClassifications', defaultMessage: 'No classifications found.' },
  searchWorkflows: { id: 'memoTypes.searchWorkflows', defaultMessage: 'Search workflows' },
  noWorkflows: { id: 'memoTypes.noWorkflows', defaultMessage: 'No workflows found.' },
  workflow: { id: 'memoTypes.workflow', defaultMessage: 'Workflow' },
  workflowHint: {
    id: 'memoTypes.workflow.hint',
    defaultMessage: 'Memos submitted from now on use this version; memos already submitted keep theirs.',
  },
  policy: { id: 'memoTypes.policy', defaultMessage: 'Approvers' },
  policyInitiator: { id: 'memoTypes.policy.initiator', defaultMessage: 'The author chooses them' },
  policyBoth: { id: 'memoTypes.policy.both', defaultMessage: 'The workflow’s steps, plus those the author chooses' },
  policyFixed: { id: 'memoTypes.policy.fixed', defaultMessage: 'The workflow names every step' },
  doaCheck: {
    id: 'memoTypes.doaCheck',
    defaultMessage: 'The route must give the delegation of authority its approvals before the memo can be submitted',
  },
  stepUp: { id: 'memoTypes.stepUp', defaultMessage: 'Approvers confirm it is them before approving' },
  scope: { id: 'memoTypes.scope', defaultMessage: 'Who may raise it' },
  scopeEveryone: { id: 'memoTypes.scope.everyone', defaultMessage: 'Everyone who can create memos' },
  scopeSome: { id: 'memoTypes.scope.some', defaultMessage: 'Only people in these units' },
  scopeUnit: { id: 'memoTypes.scope.unit', defaultMessage: 'Add a unit' },
  scopeSubtree: { id: 'memoTypes.scope.subtree', defaultMessage: 'with the units below it' },
  remove: { id: 'memoTypes.remove', defaultMessage: 'Remove' },
  retention: { id: 'memoTypes.retention', defaultMessage: 'Keep memos for' },
  retentionHint: {
    id: 'memoTypes.retention.hint.years',
    defaultMessage: 'Years, counted from approval or closure. Recorded now; records management acts on it later.',
  },
  retentionNone: { id: 'memoTypes.retention.none', defaultMessage: 'No policy yet' },
  years: { id: 'memoTypes.years', defaultMessage: 'Years' },
  retentionFrom: { id: 'memoTypes.retention.from', defaultMessage: 'Counted from' },
  fromApproval: { id: 'memoTypes.retention.approval', defaultMessage: 'Approval' },
  fromClosure: { id: 'memoTypes.retention.closure', defaultMessage: 'Closure' },
  autoClose: { id: 'memoTypes.autoClose', defaultMessage: 'Close approved memos automatically after (days)' },
  autoCloseHint: { id: 'memoTypes.autoClose.hint', defaultMessage: 'Leave empty to close them only by hand.' },
  stepDue: { id: 'memoTypes.stepDue', defaultMessage: 'Time limit for each step (working days)' },
  stepDueHint: {
    id: 'memoTypes.stepDue.hint',
    defaultMessage:
      'The approver is reminded before the limit and after it. Leave empty for no limit. A limit set in the workflow comes first.',
  },
  signatures: { id: 'memoTypes.signatures', defaultMessage: 'Approvers’ signatures' },
  signatureRequired: { id: 'memoTypes.signatures.required', defaultMessage: 'A saved signature is required' },
  signatureOptional: {
    id: 'memoTypes.signatures.optional',
    defaultMessage: 'Not required: the printed name is used if there is none',
  },
  noLimit: { id: 'memoTypes.stepDue.none', defaultMessage: 'No limit' },
  attachments: { id: 'memoTypes.attachments', defaultMessage: 'Attachments are required' },
  attachmentsMin: { id: 'memoTypes.attachments.min', defaultMessage: 'At least' },
  attachmentsNote: { id: 'memoTypes.attachments.note', defaultMessage: 'What to attach' },
  // Form
  fieldsTitle: { id: 'memoTypes.fields.title', defaultMessage: 'Fields' },
  fieldsLead: {
    id: 'memoTypes.fields.leadAfterSubject',
    defaultMessage: 'What the author fills in, in this order, after the subject.',
  },
  noFields: { id: 'memoTypes.fields.none', defaultMessage: 'No fields yet: memos of this type have a subject only.' },
  addField: { id: 'memoTypes.fields.add', defaultMessage: 'Add field' },
  editField: { id: 'memoTypes.fields.edit', defaultMessage: 'Edit field' },
  addedHere: { id: 'memoTypes.fields.added', defaultMessage: 'Added in this version' },
  fieldKept: {
    id: 'memoTypes.fields.kept',
    defaultMessage: 'Field kept. Save the draft to keep it for good.',
  },
  preview: { id: 'memoTypes.fields.preview', defaultMessage: 'Preview' },
  previewLead: { id: 'memoTypes.fields.previewLead', defaultMessage: 'As the author sees it' },
  fieldLabel: { id: 'memoTypes.field.label', defaultMessage: 'Label' },
  fieldKey: { id: 'memoTypes.field.key', defaultMessage: 'Key' },
  fieldKeyHint: {
    id: 'memoTypes.field.key.hint',
    defaultMessage:
      'A letter, then letters or digits (for example amount). Rules use it; do not change it once published.',
  },
  fieldKeyFormat: {
    id: 'memoTypes.field.key.format',
    defaultMessage: 'Letters and digits, starting with a small letter; 40 at most.',
  },
  fieldHelp: { id: 'memoTypes.field.help', defaultMessage: 'Help text' },
  fieldType: { id: 'memoTypes.field.type', defaultMessage: 'Type' },
  fieldRequired: { id: 'memoTypes.field.required', defaultMessage: 'Required' },
  fieldAttribute: { id: 'memoTypes.field.attribute', defaultMessage: 'Use in workflow rules' },
  fieldAttributeHint: {
    id: 'memoTypes.field.attribute.hint',
    defaultMessage: 'Rules and the delegation of authority can test its value.',
  },
  fieldInbox: { id: 'memoTypes.field.inbox', defaultMessage: 'Show in Memos lists' },
  tagRules: { id: 'memoTypes.field.tag.rules', defaultMessage: 'Workflow rules' },
  tagInbox: { id: 'memoTypes.field.tag.inbox', defaultMessage: 'Memos lists' },
  maxLength: { id: 'memoTypes.field.maxLength', defaultMessage: 'Most characters' },
  min: { id: 'memoTypes.field.min', defaultMessage: 'Smallest value' },
  max: { id: 'memoTypes.field.max', defaultMessage: 'Largest value' },
  decimals: { id: 'memoTypes.field.decimals', defaultMessage: 'Decimals' },
  minAboveMax: { id: 'memoTypes.field.minAboveMax', defaultMessage: 'The smallest value is above the largest.' },
  currencies: { id: 'memoTypes.field.currencies', defaultMessage: 'Currencies' },
  currenciesHint: {
    id: 'memoTypes.field.currencies.hint',
    defaultMessage: 'ISO codes separated by commas; the first is the default.',
  },
  choices: { id: 'memoTypes.field.choices', defaultMessage: 'Options' },
  choicesHint: {
    id: 'memoTypes.field.choices.hint',
    defaultMessage: 'One per line, as key = label (for example sme = Small business).',
  },
  saveField: { id: 'memoTypes.field.save', defaultMessage: 'Keep field' },
  edit: { id: 'memoTypes.field.editShort', defaultMessage: 'Edit' },
  TEXT: { id: 'memoTypes.type.text', defaultMessage: 'Text' },
  LONG_TEXT: { id: 'memoTypes.type.longText', defaultMessage: 'Long text' },
  NUMBER: { id: 'memoTypes.type.number', defaultMessage: 'Number' },
  AMOUNT: { id: 'memoTypes.type.amount', defaultMessage: 'Amount' },
  DATE: { id: 'memoTypes.type.date', defaultMessage: 'Date' },
  UNIT: { id: 'memoTypes.type.unit', defaultMessage: 'Unit' },
  PERSON: { id: 'memoTypes.type.person', defaultMessage: 'Person' },
  CHOICE: { id: 'memoTypes.type.choice', defaultMessage: 'Choice' },
  MULTI_CHOICE: { id: 'memoTypes.type.multiChoice', defaultMessage: 'Multiple choice' },
  // Numbering
  numberingLead: {
    id: 'memoTypes.numbering.lead',
    defaultMessage: 'Numbers never repeat and leave no gaps. Types with the same series share one register.',
  },
  parts: { id: 'memoTypes.numbering.parts', defaultMessage: 'Number parts' },
  addPart: { id: 'memoTypes.numbering.addPart', defaultMessage: 'Add a part' },
  howItCounts: { id: 'memoTypes.numbering.howItCounts', defaultMessage: 'How it counts' },
  series: { id: 'memoTypes.numbering.series', defaultMessage: 'Series' },
  seriesHint: { id: 'memoTypes.numbering.series.hint', defaultMessage: 'Lower-case letters, digits and hyphens.' },
  seriesFormat: {
    id: 'memoTypes.numbering.series.format',
    defaultMessage: 'Lower-case letters, digits and hyphens, starting with a letter.',
  },
  partTextFormat: {
    id: 'memoTypes.numbering.text.format',
    defaultMessage: 'Only letters, digits, spaces and / . _ ( ) -.',
  },
  reset: { id: 'memoTypes.numbering.reset', defaultMessage: 'Start again at 1' },
  resetNever: { id: 'memoTypes.numbering.reset.never', defaultMessage: 'Never' },
  resetYearly: { id: 'memoTypes.numbering.reset.yearly', defaultMessage: 'Every year' },
  resetFinancial: { id: 'memoTypes.numbering.reset.financial', defaultMessage: 'Every financial year' },
  fyStart: { id: 'memoTypes.numbering.fyStart', defaultMessage: 'Financial year starts in month' },
  searchMonths: { id: 'memoTypes.numbering.fyStart.search', defaultMessage: 'Search months' },
  noMonths: { id: 'memoTypes.numbering.fyStart.none', defaultMessage: 'No months found.' },
  countPer: { id: 'memoTypes.numbering.countPer', defaultMessage: 'Count' },
  countSeries: { id: 'memoTypes.numbering.count.series', defaultMessage: 'One sequence for the series' },
  countUnit: { id: 'memoTypes.numbering.count.unit', defaultMessage: 'One sequence per unit' },
  moment: { id: 'memoTypes.numbering.moment', defaultMessage: 'Give the number when the memo is' },
  onSubmit: { id: 'memoTypes.numbering.onSubmit', defaultMessage: 'Submitted' },
  onApproval: { id: 'memoTypes.numbering.onApproval', defaultMessage: 'Finally approved' },
  // D5: an example of the number's form; the preview does not read the counter.
  sample: { id: 'memoTypes.numbering.sample', defaultMessage: 'Example' },
  sampleNote: {
    id: 'memoTypes.numbering.sampleNote',
    defaultMessage:
      'Made by the same rules the server uses, to show the form of the number; they are not the next numbers.',
  },
  sampleNoteRestart: {
    id: 'memoTypes.numbering.sampleNoteRestart',
    defaultMessage:
      'Made by the same rules the server uses, to show the form of the number; they are not the next numbers. The last one is the first after a restart.',
  },
  digits: { id: 'memoTypes.numbering.digits', defaultMessage: 'Digits' },
  partText: { id: 'memoTypes.part.text', defaultMessage: 'Text' },
  partTYPE_CODE: { id: 'memoTypes.part.typeCode', defaultMessage: 'Type code' },
  partUNIT_CODE: { id: 'memoTypes.part.unitCode', defaultMessage: 'Unit code' },
  partYEAR: { id: 'memoTypes.part.year', defaultMessage: 'Year' },
  partFINANCIAL_YEAR: { id: 'memoTypes.part.financialYear', defaultMessage: 'Financial year' },
  partSEQUENCE: { id: 'memoTypes.part.sequence', defaultMessage: 'Sequence' },
  styleLong: { id: 'memoTypes.part.style.long', defaultMessage: '2026-27' },
  styleShort: { id: 'memoTypes.part.style.short', defaultMessage: 'FY27' },
  moveUp: { id: 'memoTypes.moveUp', defaultMessage: 'Move up' },
  moveDown: { id: 'memoTypes.moveDown', defaultMessage: 'Move down' },
  // Changes: the values before and after.
  template: { id: 'memoTypes.changes.template', defaultMessage: 'Template' },
  noTemplate: { id: 'memoTypes.changes.noTemplate', defaultMessage: 'No template' },
  on: { id: 'memoTypes.changes.on', defaultMessage: 'On' },
  off: { id: 'memoTypes.changes.off', defaultMessage: 'Off' },
  byHand: { id: 'memoTypes.changes.byHand', defaultMessage: 'Only by hand' },
  notRequired: { id: 'memoTypes.changes.notRequired', defaultMessage: 'Not required' },
  anyone: { id: 'memoTypes.changes.anyone', defaultMessage: 'Anyone' },
})

/** Texts with values. */
export const tmv = defineMessages<{
  pending: { number: number; state: string }
  pendingBy: { number: number; name: string }
  count: { count: number }
  switchOffTitle: { name: string }
  field: { label: string }
  editLead: { label: string }
  moveUp: { name: string }
  moveDown: { name: string }
  remove: { name: string }
  changesLead: { number: number; against: number }
  days: { count: number }
  retention: { count: number; from: string }
  attachmentsAtLeast: { count: number }
  units: { units: string }
  subtree: { name: string }
  templateFile: { name: string; size: string }
  digits: { name: string; digits: number }
}>({
  pending: { id: 'memoTypes.pending', defaultMessage: 'Version {number}: {state}' },
  pendingBy: { id: 'memoTypes.pendingBy', defaultMessage: 'Version {number} in review, submitted by {name}' },
  count: {
    id: 'memoTypes.list.count',
    defaultMessage:
      '{count, plural, one {# memo type} other {# memo types}}. Every change is reviewed by a second administrator before it applies.',
  },
  switchOffTitle: { id: 'memoTypes.switchOff.title', defaultMessage: 'Switch off {name}?' },
  field: { id: 'memoTypes.changes.field', defaultMessage: 'Field “{label}”' },
  editLead: {
    id: 'memoTypes.fields.editLead',
    defaultMessage: 'Field “{label}”. Rules use its key, so it cannot change once published.',
  },
  moveUp: { id: 'memoTypes.moveUpNamed', defaultMessage: 'Move {name} up' },
  moveDown: { id: 'memoTypes.moveDownNamed', defaultMessage: 'Move {name} down' },
  remove: { id: 'memoTypes.removeNamed', defaultMessage: 'Remove {name}' },
  changesLead: {
    id: 'memoTypes.changes.leadVersions',
    defaultMessage: 'What version {number} changes compared with version {against}.',
  },
  days: { id: 'memoTypes.changes.days', defaultMessage: '{count, plural, one {# day} other {# days}}' },
  retention: {
    id: 'memoTypes.changes.retention',
    defaultMessage:
      '{count, plural, one {# year} other {# years}}, counted from {from, select, APPROVAL {approval} other {closure}}',
  },
  attachmentsAtLeast: {
    id: 'memoTypes.changes.attachments',
    defaultMessage: '{count, plural, one {At least # attachment} other {At least # attachments}}',
  },
  units: { id: 'memoTypes.changes.units', defaultMessage: 'Only people in {units}' },
  subtree: { id: 'memoTypes.changes.subtree', defaultMessage: '{name} with the units below it' },
  templateFile: { id: 'memoTypes.changes.templateFile', defaultMessage: '{name}, {size}' },
  digits: { id: 'memoTypes.changes.digits', defaultMessage: '{name} ({digits} digits)' },
})
