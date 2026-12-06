import { defineMessages } from 'react-intl'

/** Operator console texts (design E07 §7; the bar: redesign E03 T7). Operators see registry data only; no text here names tenant content. */
export const pm = defineMessages({
  console: { id: 'platform.console', defaultMessage: 'Platform administration' },
  navTenants: { id: 'platform.nav.tenants', defaultMessage: 'Organisations' },
  navAudit: { id: 'platform.nav.audit', defaultMessage: 'Platform audit' },
  signOut: { id: 'platform.signOut', defaultMessage: 'Sign out' },
  menu: { id: 'platform.bar.menu', defaultMessage: 'Pages, language and theme' },
  menuCurrent: { id: 'platform.bar.current', defaultMessage: ', current' },
  notServed: {
    id: 'platform.notServed',
    defaultMessage: 'The platform console is not available at this address.',
  },

  loginTitle: { id: 'platform.login.title', defaultMessage: 'Operator sign-in' },
  loginLead: {
    id: 'platform.login.lead',
    defaultMessage: 'Platform operators only. Two-step sign-in is always required.',
  },
  email: { id: 'platform.login.email', defaultMessage: 'Email' },
  password: { id: 'platform.login.password', defaultMessage: 'Password' },
  signIn: { id: 'platform.login.submit', defaultMessage: 'Sign in' },
  invalid: {
    id: 'platform.login.invalid',
    defaultMessage: 'The email or password is incorrect, or the account is locked for a while.',
  },
  tooMany: { id: 'platform.login.tooMany', defaultMessage: 'Too many attempts. Wait a few minutes and try again.' },
  failed: { id: 'platform.login.failed', defaultMessage: 'That did not work. Try again.' },
  codeTitle: { id: 'platform.code.title', defaultMessage: 'Enter your code' },
  codeLead: { id: 'platform.code.lead', defaultMessage: 'Enter the 6-digit code from your authenticator app.' },
  code: { id: 'platform.code', defaultMessage: 'Code' },
  continue: { id: 'platform.code.submit', defaultMessage: 'Continue' },
  codeInvalid: { id: 'platform.code.invalid', defaultMessage: 'That code is not valid. Try the next one.' },
  enrolTitle: { id: 'platform.enrol.title', defaultMessage: 'Set up two-step sign-in' },
  enrolLead: {
    id: 'platform.enrol.lead',
    defaultMessage: 'Scan the code with an authenticator app, or type the key, then enter the 6-digit code it shows.',
  },
  enrolQr: { id: 'platform.enrol.qr', defaultMessage: 'QR code for your authenticator app' },
  enrolKey: { id: 'platform.enrol.key', defaultMessage: 'Key' },

  linkTitle: { id: 'platform.link.title', defaultMessage: 'Choose your password' },
  linkInvalid: {
    id: 'platform.link.invalid',
    defaultMessage: 'This link is no longer valid. Ask for a new one to be generated on the server.',
  },
  linkPassword: { id: 'platform.link.password', defaultMessage: 'New password (at least 15 characters)' },
  linkSubmit: { id: 'platform.link.submit', defaultMessage: 'Set password' },
  linkWeak: {
    id: 'platform.link.weak',
    defaultMessage:
      'Choose a longer password that is not on a list of breached passwords and does not contain your name.',
  },

  cancel: { id: 'platform.cancel', defaultMessage: 'Cancel' },
  stale: { id: 'platform.stale', defaultMessage: 'Someone changed this meanwhile. The page shows the current state.' },
  back: { id: 'platform.back', defaultMessage: 'Back to Organisations' },

  auditTitle: { id: 'platform.audit.title', defaultMessage: 'Platform audit' },
  auditLead: {
    id: 'platform.audit.lead',
    defaultMessage:
      'What operators and platform jobs did, newest first. Organisations also see actions that concern them.',
  },
  auditCaption: { id: 'platform.audit.caption', defaultMessage: 'Platform audit entries, newest first' },
  colTime: { id: 'platform.col.time', defaultMessage: 'Time' },
  colAction: { id: 'platform.col.action', defaultMessage: 'Action' },
  colActor: { id: 'platform.col.actor', defaultMessage: 'Actor' },
  colObject: { id: 'platform.col.object', defaultMessage: 'Object' },
  auditFilter: { id: 'platform.audit.filter', defaultMessage: 'Action starts with' },
})

/** Texts with values. */
export const pmv = defineMessages<{
  linkLead: { name: string; email: string }
  operatorLine: { email: string }
  signOutNamed: { name: string }
}>({
  linkLead: { id: 'platform.link.lead', defaultMessage: 'Operator account for {name} ({email}).' },
  operatorLine: { id: 'platform.bar.operator', defaultMessage: 'Operator · {email}' },
  signOutNamed: { id: 'platform.bar.signOut', defaultMessage: 'Sign out, {name}' },
})
