import { TriangleAlert } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { useLiveAgenda } from './live-agenda'
import { lvm, lvmv } from './messages'

/**
 * "Follow the meeting" for members (design §9 L2, board B8): on by default; the page goes to each new item in progress.
 * Pausing is the member's own scrolling or a paper opened; the switch turns it off and on by hand.
 */
export function FollowSwitch() {
  const intl = useIntl()
  const hint = useId()
  const live = useLiveAgenda()
  if (!live || live.presenter) return null
  return (
    <div className="flex flex-col gap-x-4 gap-y-1 rounded-md border bg-card px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between print:hidden">
      <Label className="text-sm font-medium max-sm:min-h-11">
        <Switch
          checked={live.following}
          aria-describedby={hint}
          onCheckedChange={(on) => {
            if (on) live.goToCurrent()
            else live.setFollowing(false)
          }}
        />
        {intl.formatMessage(lvm.follow)}
      </Label>
      <p id={hint} className="text-xs text-muted-foreground">
        {intl.formatMessage(lvm.followHint)}
      </p>
    </div>
  )
}

/**
 * "Now: item 6 · Go to it" (board B8): once a member's following has paused, sticky at the foot of the agenda's column.
 * "Go to it" takes the page to the item in progress (and the focus to it, as the chip goes) and follows again.
 */
export function FollowChip() {
  const intl = useIntl()
  const live = useLiveAgenda()
  if (!live || live.presenter || live.following || !live.current) return null
  const item = live.items.find((i) => i.id === live.current?.itemId)
  if (!item) return null
  return (
    <div className="pointer-events-none sticky bottom-4 z-[3] flex justify-center max-sm:bottom-20 print:hidden">
      <div className="pointer-events-auto inline-flex items-center gap-2.5 rounded-full bg-foreground py-1.5 ps-3.5 pe-1.5 text-sm text-background shadow-[0_6px_20px_rgba(0,0,0,0.2)]">
        <span>{intl.formatMessage(lvmv.chip, { item: item.ref })}</span>
        <span aria-hidden="true" className="before:content-['·']" />
        <button
          type="button"
          className="h-[30px] cursor-pointer rounded-full bg-background px-3 text-[13px] font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-sm:h-11"
          onClick={live.goToCurrent}
        >
          {intl.formatMessage(lvm.goToIt)}
        </button>
      </div>
    </div>
  )
}

/** The "Now" badge on the item in progress's card (board B8). */
export function NowBadge({ className }: { className?: string }) {
  const intl = useIntl()
  return (
    <span
      className={cn(
        'inline-flex min-h-[22px] w-fit shrink-0 items-center gap-1.5 rounded-sm border border-primary bg-primary px-2 text-xs leading-4 font-medium text-primary-foreground',
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {intl.formatMessage(lvm.now)}
    </span>
  )
}

/** For a member recused from the item in progress: "This item is in progress now. You will be asked to leave the room…". */
export function RecusedNow() {
  const intl = useIntl()
  return (
    <div className="flex gap-2.5 rounded-md border border-status-warn-border bg-status-warn-bg px-3.5 py-2.5 text-sm">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-warn-fg" />
      <div className="flex flex-col gap-0.5">
        <p className="font-semibold">{intl.formatMessage(lvm.recusedTitle)}</p>
        <p className="text-meta text-text-2">{intl.formatMessage(lvm.recusedLine)}</p>
      </div>
    </div>
  )
}
