import { defineMessages } from 'react-intl'

/**
 * Texts of the register of declarations across committees (Phase 4 E04 T8, flow U): `/declarations`, its filters, the
 * table and the Excel export. In the `declarations` catalogue part, which the route loads.
 */
export const gm = defineMessages({
  title: { id: 'declarations.register.title', defaultMessage: 'Register of declarations of interest' },
  lead: {
    id: 'declarations.register.lead',
    defaultMessage: 'Declarations of interest in the committees you oversee. A row opens the meeting’s declarations.',
  },
  filters: { id: 'declarations.register.filters', defaultMessage: 'Filter the register' },
  committee: { id: 'declarations.register.committee', defaultMessage: 'Committee' },
  noCommittees: { id: 'declarations.register.noCommittees', defaultMessage: 'No committees found.' },
  member: { id: 'declarations.register.member', defaultMessage: 'Member' },
  noMembers: { id: 'declarations.register.noMembers', defaultMessage: 'No members found.' },
  state: { id: 'declarations.register.state', defaultMessage: 'State' },
  meetingDate: { id: 'declarations.register.meetingDate', defaultMessage: 'Meeting date' },
  from: { id: 'declarations.register.from', defaultMessage: 'From' },
  to: { id: 'declarations.register.to', defaultMessage: 'To' },
  show: { id: 'declarations.register.show', defaultMessage: 'Show declarations' },
  order: { id: 'declarations.register.order', defaultMessage: 'Newest first.' },
  export: { id: 'declarations.register.export', defaultMessage: 'Export' },
  exportNote: {
    id: 'declarations.register.exportNote',
    defaultMessage: 'Export takes the rows under these filters, at most 20,000, and is recorded in the audit log.',
  },
  exported: { id: 'declarations.register.exported', defaultMessage: 'The workbook has been downloaded.' },
  tooMany: {
    id: 'declarations.register.tooMany',
    defaultMessage: 'You have exported this register several times in the last hour. Try again later.',
  },
  exportFailed: {
    id: 'declarations.register.exportFailed',
    defaultMessage: 'The export did not work. Try again in a moment.',
  },
  caption: { id: 'declarations.register.caption', defaultMessage: 'Declarations of interest, newest first' },
  colItem: { id: 'declarations.register.col.item', defaultMessage: 'Item' },
  colMember: { id: 'declarations.register.col.member', defaultMessage: 'Member' },
  colInterest: { id: 'declarations.register.col.interest', defaultMessage: 'Interest' },
  colDecision: { id: 'declarations.register.col.decision', defaultMessage: 'Decision' },
  colState: { id: 'declarations.register.col.state', defaultMessage: 'State' },
  restrictedInterest: { id: 'declarations.register.restrictedInterest', defaultMessage: '(restricted item)' },
  noDecision: { id: 'declarations.register.noDecision', defaultMessage: '—' },
  empty: { id: 'declarations.register.empty', defaultMessage: 'No declarations match these filters.' },
  refusedTitle: { id: 'declarations.register.refusedTitle', defaultMessage: 'You cannot read this register' },
  forbidden: {
    id: 'declarations.register.forbidden',
    defaultMessage:
      'This register is for auditors and administrators, and for the secretaries and chairs of each committee.',
  },
  notFound: {
    id: 'declarations.register.notFound',
    defaultMessage: 'You cannot read the declarations of that committee. Choose another one.',
  },
})

export const gmv = defineMessages<{
  meetingOf: { committee: string }
  where: { meeting: string; date: string }
  dates: { from: string; to: string }
  datesFrom: { from: string }
  datesTo: { to: string }
}>({
  meetingOf: { id: 'declarations.register.meetingOf', defaultMessage: '{committee} meeting' },
  where: { id: 'declarations.register.where', defaultMessage: '{meeting} · {date}' },
  dates: { id: 'declarations.register.dates', defaultMessage: '{from} – {to}' },
  datesFrom: { id: 'declarations.register.datesFrom', defaultMessage: 'from {from}' },
  datesTo: { id: 'declarations.register.datesTo', defaultMessage: 'to {to}' },
})
