import { BellRing } from 'lucide-react'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { remindMemo } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'
import { newIdempotencyKey } from '@/lib/idempotency'
import { prm } from './progress-messages'

const rmv = defineMessages<{ sentToday: { time: string }; sentOn: { date: string } }>({
  sentToday: {
    id: 'memoPage.progress.remind.today',
    defaultMessage: 'Reminder sent today at {time}. You can send the next one tomorrow.',
  },
  sentOn: { id: 'memoPage.progress.remind.last', defaultMessage: 'Last reminder: {date}' },
})

/**
 * The initiator's reminder to whoever has the memo now (owner's update 25): Send a reminder, at most once a day, and when
 * the last one went. The server says whether one can be sent (REMIND), so nothing shows while a committee has the memo.
 */
export function ReminderPart({
  view,
  onReminded,
  onProblem,
}: {
  view: MemoView
  onReminded: (next: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const last = view.reminder?.lastSentAt
  const can = view.allowedActions.includes('REMIND')
  if (!can && !last) return null
  const remind = async () => {
    setBusy(true)
    const { data, error } = await remindMemo({
      path: { id: view.id },
      headers: { 'Idempotency-Key': newIdempotencyKey() },
    })
    setBusy(false)
    if (data) {
      toast.show(intl.formatMessage(prm.reminded), 'success')
      onReminded(data)
    } else {
      onProblem(isProblem(error) ? error : undefined)
    }
  }
  return (
    <div className="flex shrink-0 flex-col items-end gap-1 max-sm:w-full max-sm:items-stretch">
      {can ? (
        <Button variant="outline" className="bg-card" disabled={busy} onClick={() => void remind()}>
          <BellRing aria-hidden="true" />
          {intl.formatMessage(prm.remind)}
        </Button>
      ) : null}
      {last ? (
        <span className="max-w-64 text-end text-xs text-muted-foreground max-sm:max-w-none max-sm:text-center">
          {view.reminder?.sentToday
            ? intl.formatMessage(rmv.sentToday, { time: intl.formatTime(last) })
            : intl.formatMessage(rmv.sentOn, { date: intl.formatDate(last, { day: 'numeric', month: 'short' }) })}
        </span>
      ) : null}
    </div>
  )
}
