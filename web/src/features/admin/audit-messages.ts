import { defineMessages, type IntlShape, type MessageDescriptor } from 'react-intl'

/** The Audit page's texts (redesign E07 T11, design §4.9); moved here from `admin-messages.ts`. */
export const aum = defineMessages({
  title: { id: 'admin.audit.title', defaultMessage: 'Audit' },
  lead: {
    id: 'admin.audit.lead',
    defaultMessage: 'Every change in your organisation, newest first. The record cannot be altered without it showing.',
  },
  filters: { id: 'admin.audit.filters', defaultMessage: 'Filter the entries' },
  period: { id: 'admin.audit.period', defaultMessage: 'Dates' },
  action: { id: 'admin.audit.action', defaultMessage: 'Search actions' },
  actionPlaceholder: { id: 'admin.audit.action.placeholder', defaultMessage: 'Search actions, for example authz…' },
  objectType: { id: 'admin.audit.objectType', defaultMessage: 'Object type' },
  clearFilters: { id: 'admin.audit.clearFilters', defaultMessage: 'Clear filters' },
  show: { id: 'admin.audit.show', defaultMessage: 'Show entries' },
  afterTo: { id: 'admin.audit.afterTo', defaultMessage: 'The From day is after the To day.' },
  tooLong: { id: 'admin.audit.tooLong', defaultMessage: 'At most one year at a time.' },
  caption: { id: 'admin.audit.caption', defaultMessage: 'Audit entries, newest first' },
  colTime: { id: 'admin.audit.col.time', defaultMessage: 'Time' },
  colActor: { id: 'admin.audit.col.actor', defaultMessage: 'Who' },
  colAction: { id: 'admin.audit.col.action', defaultMessage: 'Action' },
  colObject: { id: 'admin.audit.col.object', defaultMessage: 'Object' },
  colChange: { id: 'admin.audit.col.change', defaultMessage: 'Change' },
  details: { id: 'admin.audit.details', defaultMessage: 'Details' },
  hide: { id: 'admin.audit.hide', defaultMessage: 'Hide' },
  diffCaption: { id: 'admin.audit.diff.caption', defaultMessage: 'What changed' },
  field: { id: 'admin.audit.field', defaultMessage: 'Field' },
  before: { id: 'admin.audit.before', defaultMessage: 'Before' },
  after: { id: 'admin.audit.after', defaultMessage: 'After' },
  system: { id: 'admin.audit.system', defaultMessage: 'System' },
  platform: { id: 'admin.audit.platform', defaultMessage: 'Platform operator' },
  anonymous: { id: 'admin.audit.anonymous', defaultMessage: 'Not signed in' },
  empty: { id: 'admin.audit.empty', defaultMessage: 'Nothing in this period.' },
  emptyText: { id: 'admin.audit.empty.text', defaultMessage: 'Try a longer period, or clear the filters.' },
  export: { id: 'admin.audit.export', defaultMessage: 'Export' },
  exportTitle: { id: 'admin.audit.export.title', defaultMessage: 'Export audit entries' },
  exportHint: {
    id: 'admin.audit.export.hint',
    defaultMessage:
      'A ZIP file with the entries, a manifest and the steps to verify it. Without filters it proves nothing is missing.',
  },
  exported: { id: 'admin.audit.exported', defaultMessage: 'Export downloaded.' },
  tooMany: { id: 'admin.audit.tooMany', defaultMessage: 'Too many exports this hour. Try again later.' },
})

/** Texts with values. */
export const auv = defineMessages<{
  times: { zone: string }
  period: { from: string; to: string }
  filtered: { filters: string }
  actionFilter: { value: string }
  objectTypeFilter: { value: string }
  oneChange: { field: string; before: string; after: string }
  fieldsChanged: { fields: string; more: number }
  object: { type: string; label: string }
}>({
  times: {
    id: 'admin.audit.times',
    defaultMessage: 'Times are in {zone}. Older entries load as you ask for them.',
  },
  period: { id: 'admin.audit.export.period', defaultMessage: 'Entries from {from} to {to}.' },
  filtered: {
    id: 'admin.audit.export.filtered',
    defaultMessage:
      'Filtered: {filters}. Only the matching entries are exported, so the export cannot prove that nothing is missing.',
  },
  actionFilter: { id: 'admin.audit.filter.action', defaultMessage: 'Action starts with “{value}”' },
  objectTypeFilter: { id: 'admin.audit.filter.objectType', defaultMessage: 'Object type “{value}”' },
  oneChange: { id: 'admin.audit.change.one', defaultMessage: '{field}: {before} → {after}' },
  fieldsChanged: {
    id: 'admin.audit.change.many',
    defaultMessage: '{more, plural, =0 {{fields}} one {{fields} and # more} other {{fields} and # more}}',
  },
  object: { id: 'admin.audit.object', defaultMessage: '{type} · {label}' },
})

/** An audit entry's object type in words (redesign E07 X11). */
const typeNames = defineMessages({
  user: { id: 'admin.audit.type.user', defaultMessage: 'User' },
  role: { id: 'admin.audit.type.role', defaultMessage: 'Role' },
  grant: { id: 'admin.audit.type.grant', defaultMessage: 'Role given' },
  clearance: { id: 'admin.audit.type.clearance', defaultMessage: 'Clearance' },
  classification: { id: 'admin.audit.type.classification', defaultMessage: 'Classification' },
  unit: { id: 'admin.audit.type.unit', defaultMessage: 'Unit' },
  position: { id: 'admin.audit.type.position', defaultMessage: 'Position' },
  assignment: { id: 'admin.audit.type.assignment', defaultMessage: 'Assignment' },
  legalEntity: { id: 'admin.audit.type.legalEntity', defaultMessage: 'Legal entity' },
  reportingLine: { id: 'admin.audit.type.reportingLine', defaultMessage: 'Reporting line' },
  tenant: { id: 'admin.audit.type.tenant', defaultMessage: 'Organisation' },
  setting: { id: 'admin.audit.type.setting', defaultMessage: 'Setting' },
  term: { id: 'admin.audit.type.term', defaultMessage: 'Term' },
  mailServer: { id: 'admin.audit.type.mailServer', defaultMessage: 'Mail server' },
  memo: { id: 'admin.audit.type.memo', defaultMessage: 'Memo' },
  memoType: { id: 'admin.audit.type.memoType', defaultMessage: 'Memo type' },
  numbering: { id: 'admin.audit.type.numbering', defaultMessage: 'Numbering' },
  distributionList: { id: 'admin.audit.type.distributionList', defaultMessage: 'Distribution list' },
  importBatch: { id: 'admin.audit.type.importBatch', defaultMessage: 'Import batch' },
  file: { id: 'admin.audit.type.file', defaultMessage: 'File' },
  workflow: { id: 'admin.audit.type.workflow', defaultMessage: 'Workflow' },
  doa: { id: 'admin.audit.type.doa', defaultMessage: 'Delegation of authority' },
  queue: { id: 'admin.audit.type.queue', defaultMessage: 'Queue' },
  substitution: { id: 'admin.audit.type.substitution', defaultMessage: 'Substitution' },
  calendar: { id: 'admin.audit.type.calendar', defaultMessage: 'Business calendar' },
  task: { id: 'admin.audit.type.task', defaultMessage: 'Task' },
  route: { id: 'admin.audit.type.route', defaultMessage: 'Route' },
  committee: { id: 'admin.audit.type.committee', defaultMessage: 'Committee' },
  committeeType: { id: 'admin.audit.type.committeeType', defaultMessage: 'Committee type' },
  committeeMember: { id: 'admin.audit.type.committeeMember', defaultMessage: 'Committee member' },
  paper: { id: 'admin.audit.type.paper', defaultMessage: 'Paper' },
  meeting: { id: 'admin.audit.type.meeting', defaultMessage: 'Meeting' },
  minutes: { id: 'admin.audit.type.minutes', defaultMessage: 'Minutes' },
  actionItem: { id: 'admin.audit.type.actionItem', defaultMessage: 'Action item' },
  editing: { id: 'admin.audit.type.editing', defaultMessage: 'Editing session' },
  search: { id: 'admin.audit.type.search', defaultMessage: 'Search' },
  savedSearch: { id: 'admin.audit.type.savedSearch', defaultMessage: 'Saved search' },
  operator: { id: 'admin.audit.type.operator', defaultMessage: 'Platform operator' },
  audit: { id: 'admin.audit.type.audit', defaultMessage: 'Audit' },
})

/** The object types the modules record, by the string an entry carries. */
const TYPES: Readonly<Record<string, keyof typeof typeNames>> = {
  'identity.user': 'user',
  user: 'user',
  'authz.role': 'role',
  'authz.grant': 'grant',
  'authz.clearance': 'clearance',
  'authz.classification': 'classification',
  'org.unit': 'unit',
  'org.position': 'position',
  'org.assignment': 'assignment',
  'org.legal_entity': 'legalEntity',
  'org.reporting_line': 'reportingLine',
  tenant: 'tenant',
  'tenant.setting': 'setting',
  'tenant.term': 'term',
  'notification.smtp': 'mailServer',
  memo: 'memo',
  'memo.type': 'memoType',
  'memo.numbering': 'numbering',
  'memo.distribution_list': 'distributionList',
  'import.batch': 'importBatch',
  file: 'file',
  'file.version': 'file',
  'file.upload': 'file',
  workflow_definition_version: 'workflow',
  workflow_doa_version: 'doa',
  workflow_queue: 'queue',
  workflow_substitution: 'substitution',
  workflow_calendar: 'calendar',
  workflow_task: 'task',
  workflow_instance: 'route',
  forum: 'committee',
  forum_type: 'committeeType',
  forum_member: 'committeeMember',
  forum_submission: 'paper',
  meeting: 'meeting',
  minutes: 'minutes',
  action: 'actionItem',
  'docedit.session': 'editing',
  search: 'search',
  'search.saved': 'savedSearch',
  'platform.operator': 'operator',
  audit: 'audit',
  'audit.chain': 'audit',
}

/** An entry's object type in words ("User" for `identity.user`); undefined for a type not listed here. */
export function objectTypeName(type: string): MessageDescriptor | undefined {
  const key = Object.hasOwn(TYPES, type) ? TYPES[type] : undefined
  return key ? typeNames[key] : undefined
}

/**
 * The Object type filter's choices (owner feedback 2026-12-19: a filter button in place of a typed field): every type
 * the modules record, by its name; a name that several types share says the type after it ("User (identity.user)").
 */
export function objectTypeChoices(intl: IntlShape): { value: string; label: string }[] {
  const names = Object.entries(TYPES).map(([type, key]) => ({ type, name: intl.formatMessage(typeNames[key]) }))
  const shared = (name: string) => names.filter((n) => n.name === name).length > 1
  return names
    .map(({ type, name }) => ({ value: type, label: shared(name) ? `${name} (${type})` : name }))
    .sort((a, b) => a.label.localeCompare(b.label, intl.locale))
}
