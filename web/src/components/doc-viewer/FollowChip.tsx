import { useId } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { lvm, lvmv } from '@/features/meetings/live/messages'
import { cn } from '@/lib/utils'
import type { BookFollow } from './follow-meeting'
import { fm } from './follow-messages'

/**
 * The follow chip in the viewer's bar (Phase 5 E08 T5, board D7, design §7) while the meeting is in progress:
 * "Now: item 6" while the pages follow; "Now: item 6 · Go to it" once the reader's own move paused them; "Now: item 6 ·
 * not in your book" (no title) for an item the copy does not carry. The move is said in a polite live region; focus
 * never moves.
 */
export function FollowChip({ follow, className }: { follow: BookFollow | undefined; className?: string }) {
  const intl = useIntl()
  const nowId = useId()
  // No follow (the meeting is not under way): no chip and no live region, so a dialog over the viewer hides the bar whole.
  if (!follow) return null
  const now = follow.now
  const words = now
    ? now.number
      ? intl.formatMessage(lvmv.chip, { item: now.number })
      : intl.formatMessage(fm.movedOn)
    : ''
  const notInBook = now && !now.pages ? intl.formatMessage(fm.notInBook) : ''
  return (
    <>
      <p aria-live="polite" className="sr-only">
        {words ? [words, notInBook].filter(Boolean).join(', ') : ''}
      </p>
      {now ? (
        <span
          role="group"
          aria-label={intl.formatMessage(fm.label)}
          className={cn(
            'inline-flex min-h-8 shrink-0 items-center gap-2 rounded-full border border-status-ok-border bg-status-ok-bg ps-3 pe-1 text-sm whitespace-nowrap text-status-ok-fg touch:min-h-11',
            !now.pages || follow.following ? 'pe-3' : undefined,
            className,
          )}
        >
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
          <span id={nowId} className="font-medium">
            {words}
          </span>
          {!now.pages ? (
            <>
              <span aria-hidden="true" className="before:content-['·']" />
              <span>{notInBook}</span>
            </>
          ) : !follow.following ? (
            <>
              <span aria-hidden="true" className="before:content-['·']" />
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                aria-describedby={nowId}
                onClick={follow.goToIt}
              >
                {intl.formatMessage(lvm.goToIt)}
              </Button>
            </>
          ) : null}
        </span>
      ) : null}
    </>
  )
}
