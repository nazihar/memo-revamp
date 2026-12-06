import { defineMessages } from 'react-intl'

/**
 * The operator's sign-in and two-step setup (redesign E08 T1, design §4.1; the OpSignIn and OpEnrol boards), ids kept
 * from `platform-messages.ts`. All `platform.*`, so they load with the console's part and never with the organisation's
 * `signIn` part.
 */
export const sm = defineMessages({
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

  codeTitle: { id: 'platform.code.title', defaultMessage: 'Enter your code' },
  codeLead: { id: 'platform.code.lead', defaultMessage: 'Enter the 6-digit code from your authenticator app.' },
  code: { id: 'platform.code', defaultMessage: 'Code' },
  continue: { id: 'platform.code.submit', defaultMessage: 'Continue' },
  codeInvalid: { id: 'platform.code.invalid', defaultMessage: 'That code is not valid. Try the next one.' },
  startOver: { id: 'platform.signin.startOver', defaultMessage: 'Sign in as someone else' },
  lost: {
    id: 'platform.signin.lost',
    defaultMessage:
      'Lost your authenticator app? Operators have no recovery codes. Ask whoever runs the platform’s servers to reset your two-step sign-in.',
  },
  footer: { id: 'platform.signin.footer', defaultMessage: 'For the people who run the platform.' },

  enrolTitle: { id: 'platform.enrol.title', defaultMessage: 'Set up two-step sign-in' },
  enrolLead: {
    id: 'platform.enrol.lead',
    defaultMessage: 'Scan the code with an authenticator app, or type the key, then enter the 6-digit code it shows.',
  },
  enrolQr: { id: 'platform.enrol.qr', defaultMessage: 'QR code for your authenticator app' },
  enrolManual: { id: 'platform.enrol.manual', defaultMessage: 'Cannot scan? Type this key in the app instead:' },
  copyKey: { id: 'platform.enrol.copyKey', defaultMessage: 'Copy the key' },
  keyCopied: { id: 'platform.enrol.keyCopied', defaultMessage: 'Key copied.' },
  copyFailed: { id: 'platform.enrol.copyFailed', defaultMessage: 'Could not copy. Select the key and copy it.' },

  linkTitle: { id: 'platform.link.title', defaultMessage: 'Choose your password' },
  linkPassword: { id: 'platform.link.password', defaultMessage: 'New password (at least 15 characters)' },
  linkSubmit: { id: 'platform.link.submit', defaultMessage: 'Set password' },
  linkWeak: {
    id: 'platform.link.weak',
    defaultMessage:
      'Choose a longer password that is not on a list of breached passwords and does not contain your name.',
  },
  expiredTitle: { id: 'platform.link.expired.title', defaultMessage: 'This link no longer works' },
  linkInvalid: {
    id: 'platform.link.invalid',
    defaultMessage: 'This link is no longer valid. Ask for a new one to be generated on the server.',
  },
  expiredNote: {
    id: 'platform.link.expired.note',
    defaultMessage:
      'A link works once, and only for a short time. Whoever runs the platform’s servers can make a new one.',
  },
  goToSignIn: { id: 'platform.link.signIn', defaultMessage: 'Go to sign in' },
})

/** Texts with values. */
export const smv = defineMessages<{
  linkLead: { name: string; email: string }
  footerExample: { example: string }
}>({
  linkLead: { id: 'platform.link.lead', defaultMessage: 'Operator account for {name} ({email}).' },
  footerExample: {
    id: 'platform.signin.footerExample',
    defaultMessage: 'Organisations sign in at their own address, such as {example}.',
  },
})
