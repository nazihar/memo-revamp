// The sign-in screens’ words, shared by the password step and the code steps (`LoginCodeSteps`, loaded on demand).
import { defineMessages } from 'react-intl'

export const loginMessages = defineMessages({
  title: { id: 'login.title', defaultMessage: 'Sign in' },
  lead: { id: 'login.lead', defaultMessage: 'Use your work email and password.' },
  email: { id: 'login.email', defaultMessage: 'Email' },
  password: { id: 'login.password', defaultMessage: 'Password' },
  submit: { id: 'login.submit', defaultMessage: 'Sign in' },
  forgot: { id: 'login.forgot', defaultMessage: 'Forgot your password?' },
  invalid: {
    id: 'login.invalid',
    defaultMessage:
      'The email or password is incorrect, or the account is temporarily locked. Try again or reset your password.',
  },
  tooMany: { id: 'login.tooMany', defaultMessage: 'Too many attempts. Wait a few minutes and try again.' },
  failed: { id: 'login.failed', defaultMessage: 'Signing in did not work. Try again.' },
  codeTitle: { id: 'login.code.title', defaultMessage: 'Enter your code' },
  codeLead: {
    id: 'login.code.lead',
    defaultMessage: 'Open your authenticator app and enter the 6-digit code for memo.',
  },
  recoveryLead: {
    id: 'login.recovery.lead',
    defaultMessage: 'Enter one of the recovery codes you saved when you set up two-step sign-in. Each code works once.',
  },
  code: { id: 'login.code', defaultMessage: 'Code' },
  recoveryCode: { id: 'login.recoveryCode', defaultMessage: 'Recovery code' },
  verify: { id: 'login.verify', defaultMessage: 'Continue' },
  useRecovery: { id: 'login.useRecovery', defaultMessage: 'Use a recovery code instead' },
  useCode: { id: 'login.useCode', defaultMessage: 'Use the code from my app' },
  codeInvalid: {
    id: 'login.code.invalid',
    defaultMessage: 'That code is not valid. Check the time on your phone and try again.',
  },
  recoveryInvalid: {
    id: 'signIn.recovery.invalid',
    defaultMessage: 'That recovery code is not valid, or it was used already. Check it and try again.',
  },
  startOver: { id: 'login.startOver', defaultMessage: 'Sign in as someone else' },
})
