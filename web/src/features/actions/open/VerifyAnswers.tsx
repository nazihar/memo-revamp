import { useState } from 'react'
import { useIntl } from 'react-intl'
import { verifyAction } from '@/api/generated/sdk.gen'
import type { ActionResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { newIdempotencyKey } from '@/lib/idempotency'
import { am } from '../messages'
import { ifMatch } from '../officer/shared'
import { om } from './messages'

/**
 * The two answers of whoever gave an action that was marked as done (board `memo-meeting/actions` 4): Close the action,
 * at once (it can be reopened), and Send it back, which asks what is missing. [room] is the phone's bar at the foot.
 */
export function VerifyAnswers({
  action,
  room,
  onSendBack,
  onDone,
  onRefused,
}: {
  action: ActionResponse
  room: boolean
  onSendBack: () => void
  onDone: (next: ActionResponse, said: string) => void
  onRefused: (problem: unknown) => void
}) {
  const intl = useIntl()
  const [busy, setBusy] = useState(false)
  const close = async () => {
    setBusy(true)
    try {
      const next = await verifyAction({
        path: { actionId: action.id },
        headers: { 'Idempotency-Key': newIdempotencyKey(), ...ifMatch(action) },
        body: { decision: 'CLOSE' },
        throwOnError: true,
      })
      onDone(next.data, intl.formatMessage(am.verifyClosed))
    } catch (problem) {
      onRefused(problem)
    } finally {
      setBusy(false)
    }
  }
  const look = room ? ({ size: 'room', className: 'flex-1' } as const) : ({ size: 'default' } as const)
  return (
    <div
      role="group"
      aria-label={intl.formatMessage(om.answers)}
      className={room ? 'flex min-w-0 flex-1 gap-2' : 'flex flex-wrap gap-2'}
    >
      <Button variant="outline" {...look} disabled={busy} onClick={onSendBack}>
        {intl.formatMessage(om.sendBack)}
      </Button>
      <Button {...look} disabled={busy} onClick={() => void close()}>
        {intl.formatMessage(om.closeIt)}
      </Button>
    </div>
  )
}
