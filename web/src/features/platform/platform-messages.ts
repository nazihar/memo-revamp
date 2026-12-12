import { defineMessages } from 'react-intl'

/**
 * Operator console texts (design E07 §7; the bar: redesign E03 T7): the bar's and the words the pages share. Each page
 * keeps its own in a file of its own, ids kept (E08 design §3.4): sign-in in `signin-messages.ts`, Organisations in
 * `tenants-messages.ts`, Platform audit in `platform-audit-messages.ts`, Status in `PlatformStatusPage.tsx`. Operators
 * see registry data and the platform's status only; no text here names tenant content.
 */
export const pm = defineMessages({
  console: { id: 'platform.console', defaultMessage: 'Platform administration' },
  navTenants: { id: 'platform.nav.tenants', defaultMessage: 'Organisations' },
  navAudit: { id: 'platform.nav.audit', defaultMessage: 'Platform audit' },
  // The platform's status per service (ADR-0016 amendment 2026-12-12); its page's words are the health.* ids.
  navStatus: { id: 'platform.nav.status', defaultMessage: 'Status' },
  signOut: { id: 'platform.signOut', defaultMessage: 'Sign out' },
  menu: { id: 'platform.bar.menu', defaultMessage: 'Pages, language and theme' },
  menuCurrent: { id: 'platform.bar.current', defaultMessage: ', current' },
  notServed: {
    id: 'platform.notServed',
    defaultMessage: 'The platform console is not available at this address.',
  },
  failed: { id: 'platform.login.failed', defaultMessage: 'That did not work. Try again.' },

  cancel: { id: 'platform.cancel', defaultMessage: 'Cancel' },
  stale: { id: 'platform.stale', defaultMessage: 'Someone changed this meanwhile. The page shows the current state.' },
  back: { id: 'platform.back', defaultMessage: 'Back to Organisations' },
})

/** Texts with values. */
export const pmv = defineMessages<{
  operatorLine: { email: string }
  signOutNamed: { name: string }
}>({
  operatorLine: { id: 'platform.bar.operator', defaultMessage: 'Operator · {email}' },
  signOutNamed: { id: 'platform.bar.signOut', defaultMessage: 'Sign out, {name}' },
})
