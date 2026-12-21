import { Clock3 } from 'lucide-react'
import { useIntl } from 'react-intl'
import { useLive } from '@/lib/live/live'
import { lvm } from './messages'

/**
 * The live status in the header of a meeting in progress (design §9 L5, board B8): "Live" (a dot and the word) while
 * the stream holds this meeting's topic, "Updates every 15 seconds" while the page polls instead (live off, blocked,
 * failing or idle). Nothing while the stream is still opening. No status anywhere else, and no modal or toast.
 */
export function LiveStatus({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  const live = useLive()
  const on = live.state === 'live' && live.meetingId === meetingId && live.topics.includes('meeting')
  return (
    <span role="status" className="inline-flex print:hidden">
      {on ? (
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-status-ok-fg">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-status-ok-fg" />
          {intl.formatMessage(lvm.live)}
        </span>
      ) : live.state === 'connecting' ? null : (
        <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Clock3 aria-hidden="true" className="size-3.5 shrink-0" />
          {intl.formatMessage(lvm.polling)}
        </span>
      )}
    </span>
  )
}
