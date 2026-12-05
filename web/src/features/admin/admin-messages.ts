import { defineMessages } from 'react-intl'

/** Tenant admin console texts (design E07 §7). */
export const am = defineMessages({
  homeTitle: { id: 'admin.home.title', defaultMessage: 'Administration' },
  homeLead: {
    id: 'admin.home.lead',
    defaultMessage: 'Settings for your whole organisation. You see the parts you may change.',
  },
  cardUsers: { id: 'admin.card.users', defaultMessage: 'Invite people, reset sign-in, end sessions.' },
  cardRoles: { id: 'admin.card.roles', defaultMessage: 'Who may do what, for the whole organisation or one part.' },
  cardClassifications: { id: 'admin.card.classifications', defaultMessage: 'Classification levels and clearances.' },
  cardEmail: { id: 'admin.card.email', defaultMessage: 'Your mail server and the delivery log.' },
  cardSecurity: {
    id: 'admin.card.security',
    defaultMessage: 'Two-step sign-in, session length, passwords and lockout.',
  },
  cardBranding: { id: 'admin.card.branding', defaultMessage: 'Logo and colours.' },
  cardLanguage: { id: 'admin.card.language', defaultMessage: 'Default language, time zone and your own words.' },
  cardAudit: { id: 'admin.card.audit', defaultMessage: 'Who changed what, and a verifiable export.' },

  invalid: { id: 'admin.invalid', defaultMessage: 'Check the highlighted fields.' },
  failed: { id: 'admin.failed', defaultMessage: 'That did not work. Try again.' },

  auditTitle: { id: 'admin.audit.title', defaultMessage: 'Audit' },
  auditLead: {
    id: 'admin.audit.lead',
    defaultMessage: 'Every change in your organisation, newest first. The record cannot be altered without it showing.',
  },
  from: { id: 'admin.audit.from', defaultMessage: 'From' },
  to: { id: 'admin.audit.to', defaultMessage: 'To' },
  action: { id: 'admin.audit.action', defaultMessage: 'Action starts with' },
  objectType: { id: 'admin.audit.objectType', defaultMessage: 'Object type' },
  auditCaption: { id: 'admin.audit.caption', defaultMessage: 'Audit entries, newest first' },
  colTime: { id: 'admin.audit.col.time', defaultMessage: 'Time' },
  colActor: { id: 'admin.audit.col.actor', defaultMessage: 'Who' },
  colAction: { id: 'admin.audit.col.action', defaultMessage: 'Action' },
  colObject: { id: 'admin.audit.col.object', defaultMessage: 'Object' },
  colChange: { id: 'admin.audit.col.change', defaultMessage: 'Change' },
  details: { id: 'admin.audit.details', defaultMessage: 'Details' },
  before: { id: 'admin.audit.before', defaultMessage: 'Before' },
  after: { id: 'admin.audit.after', defaultMessage: 'After' },
  system: { id: 'admin.audit.system', defaultMessage: 'System' },
  platform: { id: 'admin.audit.platform', defaultMessage: 'Platform operator' },
  anonymous: { id: 'admin.audit.anonymous', defaultMessage: 'Not signed in' },
  empty: { id: 'admin.audit.empty', defaultMessage: 'Nothing in this period.' },
  export: { id: 'admin.audit.export', defaultMessage: 'Export' },
  exportHint: {
    id: 'admin.audit.export.hint',
    defaultMessage:
      'A ZIP file with the entries, a manifest and the steps to verify it. Without filters it proves nothing is missing.',
  },
  exported: { id: 'admin.audit.exported', defaultMessage: 'Export downloaded.' },
  tooMany: { id: 'admin.audit.tooMany', defaultMessage: 'Too many exports this hour. Try again later.' },
})
