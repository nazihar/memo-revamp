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
})
