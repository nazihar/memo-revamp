// The account actions' rules (redesign E07 T4, design §4.2): what may be done to an account, in the board's order, and a
// refused action in words. The confirmations are in user-actions.tsx; the server decides regardless.
import type { IntlShape } from 'react-intl'
import type { AdminUser } from '@/api/generated/types.gen'
import { isProblem, PROBLEM, problemType } from '@/api/http'
import type { Refusal } from '@/components/ui/form'
import { um, umv } from './users-messages'

export type UserStatus = AdminUser['status']
export type UserAction =
  'resendInvitation' | 'edit' | 'unlock' | 'reactivate' | 'mfaReset' | 'revokeSessions' | 'deactivate'

/** The statuses in the board's order, for the Users tabs. */
export const USER_STATUSES: readonly UserStatus[] = ['ACTIVE', 'INVITED', 'LOCKED', 'DEACTIVATED']

/**
 * What may be done to [user], in the board's order with Deactivate last: Unlock a locked account, Reactivate a
 * deactivated one, Reset two-step sign-in of someone who has it, Sign out everywhere and Deactivate anyone still active.
 * Someone who has not accepted the invitation can get it again; anyone not deactivated can have their name or email
 * corrected. Nothing that signs out or ends one's own account ([self]).
 */
export function userActionsFor(user: Pick<AdminUser, 'status' | 'mfaEnrolled'>, self: boolean): UserAction[] {
  const open = user.status !== 'DEACTIVATED'
  return [
    ...(user.status === 'LOCKED' ? (['unlock'] as const) : []),
    ...(user.status === 'DEACTIVATED' ? (['reactivate'] as const) : []),
    ...(user.status === 'INVITED' ? (['resendInvitation'] as const) : []),
    ...(open ? (['edit'] as const) : []),
    ...(user.mfaEnrolled && !self ? (['mfaReset'] as const) : []),
    ...(open && !self ? (['revokeSessions', 'deactivate'] as const) : []),
  ]
}

/** Only Deactivate ends something: it is the red one, last after a separator (Rules §9). */
export const isEnding = (action: UserAction) => action === 'deactivate'

export function userActionLabel(intl: IntlShape, action: UserAction): string {
  return intl.formatMessage(um[action])
}

/** "Arif Rahman (you)" for the viewer's own account. */
export function displayName(intl: IntlShape, user: Pick<AdminUser, 'displayName'>, self: boolean): string {
  return self ? intl.formatMessage(umv.you, { name: user.displayName }) : user.displayName
}

/** A refused account action in words, for the dialog's "Not done"; a cancelled step-up says nothing. */
export function userActionRefusal(intl: IntlShape, error: unknown): Refusal {
  if (problemType(error) === PROBLEM.stepUpRequired) return {}
  if (!isProblem(error)) return intl.formatMessage(um.failed)
  switch (error.reason) {
    case 'SELF':
      return intl.formatMessage(um.self)
    case 'LAST_ADMIN':
      return intl.formatMessage(um.lastAdmin)
    case 'STATUS':
      return intl.formatMessage(um.wrongState)
  }
  if (problemType(error) === PROBLEM.rateLimited) return intl.formatMessage(um.tooManyMails)
  if (error.status === 412) return intl.formatMessage(um.changed)
  return intl.formatMessage(um.failed)
}
