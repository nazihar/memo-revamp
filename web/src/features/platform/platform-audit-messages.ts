import { defineMessage, defineMessages, type MessageDescriptor } from 'react-intl'

/** The platform audit's words (redesign E08 T4, design §4.5), in the `platform` catalogue part. */
export const pam = defineMessages({
  title: { id: 'platform.audit.title', defaultMessage: 'Platform audit' },
  lead: {
    id: 'platform.audit.lead',
    defaultMessage:
      'What operators and platform jobs did, newest first. Organisations also see actions that concern them.',
  },
  caption: { id: 'platform.audit.caption', defaultMessage: 'Platform audit entries, newest first' },
  filters: { id: 'platform.audit.filters', defaultMessage: 'Filter the entries' },
  period: { id: 'platform.audit.period', defaultMessage: 'Dates' },
  action: { id: 'platform.audit.filter', defaultMessage: 'Search actions' },
  actionPlaceholder: { id: 'platform.audit.filter.placeholder', defaultMessage: 'Search actions, for example tenant…' },
  clearFilters: { id: 'platform.audit.clearFilters', defaultMessage: 'Clear filters' },
  show: { id: 'platform.audit.show', defaultMessage: 'Show entries' },
  afterTo: { id: 'platform.audit.afterTo', defaultMessage: 'The From day is after the To day.' },
  tooLong: { id: 'platform.audit.tooLong', defaultMessage: 'At most one year at a time.' },
  colTime: { id: 'platform.audit.col.time', defaultMessage: 'Time' },
  colWho: { id: 'platform.audit.col.who', defaultMessage: 'Who' },
  colAction: { id: 'platform.audit.col.action', defaultMessage: 'Action' },
  colObject: { id: 'platform.audit.col.object', defaultMessage: 'Object' },
  anonymous: { id: 'platform.audit.anonymous', defaultMessage: 'Not signed in' },
  system: { id: 'platform.audit.system', defaultMessage: 'System' },
  formerOperator: { id: 'platform.audit.formerOperator', defaultMessage: 'An operator no longer here' },
  organisation: { id: 'platform.audit.object.tenant', defaultMessage: 'Organisation' },
  operator: { id: 'platform.audit.object.operator', defaultMessage: 'Operator' },
  empty: { id: 'platform.audit.empty', defaultMessage: 'Nothing in this period.' },
  emptyText: { id: 'platform.audit.empty.text', defaultMessage: 'Try a longer period, or clear the filters.' },
})

/** Words with values. */
export const pamv = defineMessages<{
  times: { zone: string }
}>({
  times: {
    id: 'platform.audit.times',
    defaultMessage: 'Times are in {zone}. Organisations also see the actions that concern them, in their own audit.',
  },
})

/** The object with what it is called, `{type}` and `{label}`; plain, since the label is a link for an organisation. */
export const objectMessage: MessageDescriptor = defineMessage({
  id: 'platform.audit.object',
  defaultMessage: '{type} · {label}',
})
