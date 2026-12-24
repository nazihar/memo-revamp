// The account actions' confirmations (redesign E07 T4, design §4.2), shared by the Users list's row menu and a user's
// page; the rules of what to offer are in user-action-rules.ts. A confirmation names the person, says what happens, goes
// through step-up, and keeps a refusal inside itself as "Not done" (Rules §9); it never toasts a refusal.
import { useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import {
  deactivateUser,
  reactivateUser,
  resendInvitation,
  resetUserMfa,
  revokeUserSessions,
  unlockUser,
} from '@/api/generated/sdk.gen'
import type { AdminUser } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Badge, type Tone } from '@/components/ui/badge'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { EditUserDialog } from './EditUserDialog'
import { isEnding, userActionLabel, userActionRefusal, type UserAction, type UserStatus } from './user-action-rules'
import { um, umv } from './users-messages'

const statusTone: Record<UserStatus, Tone> = { INVITED: 'info', ACTIVE: 'ok', LOCKED: 'danger', DEACTIVATED: 'neutral' }

export function UserStatusBadge({ status }: { status: UserStatus }) {
  const intl = useIntl()
  return <Badge tone={statusTone[status]}>{intl.formatMessage(um[status])}</Badge>
}

/** The actions a confirmation is enough for; Edit has a form of its own (`EditUserDialog`). */
type ConfirmedAction = Exclude<UserAction, 'edit'>

const titles = {
  resendInvitation: umv.confirmResend,
  deactivate: umv.confirmDeactivate,
  reactivate: umv.confirmReactivate,
  unlock: umv.confirmUnlock,
  mfaReset: umv.confirmMfaReset,
  revokeSessions: umv.confirmRevokeSessions,
} as const

const explanations = {
  resendInvitation: um.explainResend,
  deactivate: um.explainDeactivate,
  reactivate: um.explainReactivate,
  unlock: um.explainUnlock,
  mfaReset: um.explainMfaReset,
  revokeSessions: um.explainRevokeSessions,
} as const

function run(action: ConfirmedAction, user: AdminUser): Promise<unknown> {
  const path = { id: user.id }
  // Lifecycle actions are guarded by the account's version: a change made meanwhile is refused (412), not overwritten.
  const headers = { 'If-Match': `"${String(user.version)}"` }
  switch (action) {
    case 'resendInvitation':
      return resendInvitation({ path, throwOnError: true })
    case 'deactivate':
      return deactivateUser({ path, headers, throwOnError: true })
    case 'reactivate':
      return reactivateUser({ path, headers, throwOnError: true })
    case 'unlock':
      return unlockUser({ path, headers, throwOnError: true })
    case 'mfaReset':
      return resetUserMfa({ path, headers, throwOnError: true })
    case 'revokeSessions':
      return revokeUserSessions({ path, throwOnError: true })
  }
}

/** One account action: Edit opens its form, any other its confirmation. */
export function UserActionDialog({
  user,
  action,
  onClose,
}: {
  user: AdminUser
  action: UserAction
  onClose: () => void
}) {
  return action === 'edit' ? (
    <EditUserDialog user={user} onClose={onClose} />
  ) : (
    <ConfirmUserAction user={user} action={action} onClose={onClose} />
  )
}

/**
 * The confirmation of one account action. [user] is the account as the page has it now: after a refusal the page reloads
 * it, so a second try goes with the new version.
 */
function ConfirmUserAction({
  user,
  action,
  onClose,
}: {
  user: AdminUser
  action: ConfirmedAction
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  return (
    <FormDialog
      title={intl.formatMessage(titles[action], { name: user.displayName })}
      description={intl.formatMessage(explanations[action])}
      submitLabel={userActionLabel(intl, action)}
      cancelLabel={intl.formatMessage(um.cancel)}
      destructive={isEnding(action)}
      problemMessage={(error) => {
        // The account changed or was refused: read it again, so the page (and a second try) has the current state.
        if (isProblem(error)) void queryClient.invalidateQueries()
        return userActionRefusal(intl, error)
      }}
      onSubmit={async () => {
        await withStepUp(() => run(action, user))
        toast.show(
          action === 'resendInvitation'
            ? intl.formatMessage(umv.sent, { email: user.email })
            : intl.formatMessage(um.done),
        )
        onClose()
        await queryClient.invalidateQueries()
      }}
      onClose={onClose}
    >
      <ConfirmDetail title={user.displayName} detail={user.email} />
    </FormDialog>
  )
}

/** What a confirmation acts on, in a box under its explanation (the boards' confirmations). */
export function ConfirmDetail({ title, detail }: { title: string; detail?: string | undefined }) {
  return (
    <div data-slot="confirm-detail" className="rounded-md border bg-muted/50 px-3 py-2 text-sm">
      <p className="font-medium">{title}</p>
      {detail ? <p className="text-muted-foreground">{detail}</p> : null}
    </div>
  )
}
