import { useQuery } from '@tanstack/react-query'
import { defineMessages, type IntlShape } from 'react-intl'
import { getPasswordRulesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { PasswordRules } from '@/api/generated/types.gen'

const counted = defineMessages<{
  TOO_SHORT: { min: number }
  TOO_LONG: { max: number }
  hint: { min: number }
  lead: { min: number }
}>({
  TOO_SHORT: { id: 'password.tooShort', defaultMessage: 'Use at least {min} characters.' },
  TOO_LONG: { id: 'password.tooLong', defaultMessage: 'Use at most {max} characters.' },
  hint: {
    id: 'password.hint',
    defaultMessage: 'At least {min} characters. A long phrase is easier to remember than a complex word.',
  },
  lead: {
    id: 'password.lead',
    defaultMessage: 'Use at least {min} characters. A long phrase is easier to remember than a complex word.',
  },
})

const messages = defineMessages({
  BREACHED: {
    id: 'password.breached',
    defaultMessage: 'This password appears in known data breaches. Choose another one.',
  },
  CONTAINS_IDENTITY: {
    id: 'password.containsIdentity',
    defaultMessage: 'Do not use your name or email in the password.',
  },
  INCORRECT: { id: 'password.incorrect', defaultMessage: 'The current password is not correct.' },
  other: { id: 'password.other', defaultMessage: 'Choose another password.' },
  tooShortAny: { id: 'password.tooShort.any', defaultMessage: 'Use a longer password.' },
  tooLongAny: { id: 'password.tooLong.any', defaultMessage: 'Use a shorter password.' },
  hintAny: { id: 'password.hint.any', defaultMessage: 'A long phrase is easier to remember than a complex word.' },
  missing: { id: 'password.missing', defaultMessage: 'Enter a password.' },
})

/** A password problem from the API (`errors[]`): its code and, for `TOO_SHORT`, the organisation's minimum. */
export interface PasswordProblem {
  code?: string
  minLength?: number | null
}

/**
 * The user-facing text for a password problem from the API: its code (`errors[].code`) or the whole field problem.
 * The minimum comes from the problem (`minLength`, E06-h), else from the organisation's [rules]; it is never written in
 * the code.
 */
export function passwordProblemMessage(
  intl: IntlShape,
  problem: string | PasswordProblem | undefined,
  rules?: PasswordRules,
): string {
  const { code, minLength } = typeof problem === 'object' ? problem : { code: problem, minLength: undefined }
  if (code === 'TOO_SHORT') {
    const min = minLength ?? rules?.minLength
    return min ? intl.formatMessage(counted.TOO_SHORT, { min }) : intl.formatMessage(messages.tooShortAny)
  }
  if (code === 'TOO_LONG') {
    return rules
      ? intl.formatMessage(counted.TOO_LONG, { max: rules.maxLength })
      : intl.formatMessage(messages.tooLongAny)
  }
  if (code === 'BREACHED' || code === 'CONTAINS_IDENTITY' || code === 'INCORRECT') {
    return intl.formatMessage(messages[code])
  }
  return intl.formatMessage(messages.other)
}

/** The hint under a new password: the organisation's minimum once it is known, the advice alone until then. */
export function passwordHint(intl: IntlShape, rules: PasswordRules | undefined): string {
  return rules ? intl.formatMessage(counted.hint, { min: rules.minLength }) : intl.formatMessage(messages.hintAny)
}

/** The lead above a lone new-password field (the reset link's screen): the hint as a sentence to follow. */
export function passwordLead(intl: IntlShape, rules: PasswordRules | undefined): string {
  return rules ? intl.formatMessage(counted.lead, { min: rules.minLength }) : intl.formatMessage(messages.hintAny)
}

/** Said under an empty new-password field (Rules §6: the button is never disabled for it). */
export function passwordMissing(intl: IntlShape): string {
  return intl.formatMessage(messages.missing)
}

/** The organisation's password rules (`GET /auth/password-rules`, anonymous, E06-h), read once a page wants them. */
export function usePasswordRules(): PasswordRules | undefined {
  return useQuery({ ...getPasswordRulesOptions(), staleTime: 10 * 60_000 }).data
}
