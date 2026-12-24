import { Bell, BellRing } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { pm } from './page/page-messages'
import { useWatch, watchReason } from './watch'
import { WatchTip } from './WatchTip'

/**
 * Watch a memo (flow J; redesign E05 D15; 2026-12-14: notifications only, a visible bell beside More options): an icon
 * toggle with `aria-pressed`, named "Watch", saying in its tooltip what pressing it does and, while on, why updates
 * come. Hidden when the status cannot be read, and for the memo's authors, who always follow it.
 */
export function FollowToggle({ memoId }: { memoId: string }) {
  const intl = useIntl()
  const hintId = useId()
  const { status, busy, toggle, authored } = useWatch(memoId)
  if (!status || authored) return null
  const watching = status.watching
  const reason = watchReason(intl, status)
  return (
    <>
      <WatchTip tip={intl.formatMessage(watching ? pm.watchingTitle : pm.watchTitle)}>
        {(tipId) => (
          <Button
            variant="outline"
            size="icon"
            // Its own tooltip says what pressing does, not its name.
            data-icon-tip={undefined}
            aria-label={intl.formatMessage(pm.watch)}
            aria-pressed={watching}
            // While on, why updates come says more than the tooltip; the pressed state says a click stops it.
            aria-describedby={reason ? hintId : tipId}
            disabled={busy}
            onClick={() => void toggle()}
          >
            {watching ? <BellRing aria-hidden="true" className="text-primary" /> : <Bell aria-hidden="true" />}
          </Button>
        )}
      </WatchTip>
      {reason ? (
        <span id={hintId} className="sr-only">
          {reason}
        </span>
      ) : null}
    </>
  )
}
