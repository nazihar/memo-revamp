import { Bell, BellRing } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { pm } from './page/page-messages'
import { useWatch, watchReason } from './watch'

/**
 * Watch a memo (flow J; redesign E05 D15): one toggle, "Watch" or "Watching" with `aria-pressed`, and why updates come
 * as its hint. Hidden when the status cannot be read.
 */
export function FollowToggle({ memoId, className }: { memoId: string; className?: string }) {
  const intl = useIntl()
  const hintId = useId()
  const { status, busy, toggle } = useWatch(memoId)
  if (!status) return null
  const watching = status.watching
  const reason = watchReason(intl, status)
  return (
    <span className={className ?? 'inline-flex flex-wrap items-center gap-2'}>
      <Button
        variant="outline"
        aria-pressed={watching}
        aria-describedby={reason ? hintId : undefined}
        disabled={busy}
        onClick={() => void toggle()}
      >
        {watching ? <BellRing aria-hidden="true" /> : <Bell aria-hidden="true" />}
        {intl.formatMessage(watching ? pm.watching : pm.watch)}
      </Button>
      {reason ? (
        <span id={hintId} className="text-xs text-muted-foreground">
          {reason}
        </span>
      ) : null}
    </span>
  )
}
