import { useQuery } from '@tanstack/react-query'
import { defineMessages, type IntlShape } from 'react-intl'
import { getPasswordRulesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { all, atLeast, formatFormError, formMessages, required, type FormError } from '@/components/ui/form-core'
import type { PasswordRules } from '@/api/generated/types.gen'

const counted = defineMessages<{
  hint: { min: number }
  lead: { min: number }
}>({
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
    defaultMessage: 'This password contains your name or email address.',
  },
  INCORRECT: { id: 'password.incorrect', defaultMessage: 'The current password is not correct.' },
  other: { id: 'password.other', defaultMessage: 'This password cannot be used.' },
  tooShortAny: { id: 'password.tooShort.any', defaultMessage: 'This password is too short.' },
  tooLongAny: { id: 'password.tooLong.any', defaultMessage: 'This password is too long.' },
  hintAny: { id: 'password.hint.any', defaultMessage: 'A long phrase is easier to remember than a complex word.' },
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
    return min
      ? kitMessage(intl, { ...formMessages.atLeast, values: { min } })
      : intl.formatMessage(messages.tooShortAny)
  }
  if (code === 'TOO_LONG') {
    return rules
      ? kitMessage(intl, { ...formMessages.atMost, values: { max: rules.maxLength } })
      : intl.formatMessage(messages.tooLongAny)
  }
  if (code === 'BREACHED' || code === 'CONTAINS_IDENTITY' || code === 'INCORRECT') {
    return intl.formatMessage(messages[code])
  }
  return intl.formatMessage(messages.other)
}

/** A kit message in words ("At least 15 characters.", owner feedback 2026-12-19: one wording for a length). */
function kitMessage(intl: IntlShape, message: FormError): string {
  return formatFormError(intl, message) ?? ''
}

/** The hint under a new password: the organisation's minimum once it is known, the advice alone until then. */
export function passwordHint(intl: IntlShape, rules: PasswordRules | undefined): string {
  return rules ? intl.formatMessage(counted.hint, { min: rules.minLength }) : intl.formatMessage(messages.hintAny)
}

/** The lead above a lone new-password field (the reset link's screen): the hint as a sentence to follow. */
export function passwordLead(intl: IntlShape, rules: PasswordRules | undefined): string {
  return rules ? intl.formatMessage(counted.lead, { min: rules.minLength }) : intl.formatMessage(messages.hintAny)
}

/**
 * Said under an empty new-password field: the kit's "Required." (owner feedback 2026-12-19: one wording for an empty
 * field). Kept for forms not yet on the kit; a kit form uses `newPasswordCheck`.
 */
export function passwordMissing(intl: IntlShape): string {
  return intl.formatMessage(formMessages.required)
}

/**
 * The check of a new password in the browser (owner feedback 2026-12-19): "Required.", then the organisation's minimum
 * ("At least 15 characters.") once the rules are known; the server checks the rest (breaches, the person's name).
 */
export function newPasswordCheck(rules: PasswordRules | undefined) {
  return all(required, atLeast(rules?.minLength ?? 0))
}

/** The organisation's password rules (`GET /auth/password-rules`, anonymous, E06-h), read once a page wants them. */
export function usePasswordRules(): PasswordRules | undefined {
  return useQuery({ ...getPasswordRulesOptions(), staleTime: 10 * 60_000 }).data
}
