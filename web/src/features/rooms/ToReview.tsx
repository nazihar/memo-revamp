import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import type { MyRoomResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { viewerZone } from '@/features/meetings/time'
import { cn } from '@/lib/utils'
import { useRoomsToReview } from './to-review'
import { tr, trv } from './to-review-messages'
import { shortWhen, until } from './words'

/** One room waiting for the reader: "MCC R2/2026 · committee", its title, what waits and when it closes, and Review. */
export function ToReviewRow({ room, className }: { room: MyRoomResponse; className?: string }) {
  const intl = useIntl()
  const zone = intl.timeZone ?? viewerZone()
  const name = room.label ?? room.title ?? room.committee
  return (
    <li className={cn('flex items-center gap-3 max-sm:flex-col max-sm:items-stretch', className)}>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap gap-x-1.5 text-meta text-muted-foreground">
          {room.label ? <span className="font-mono">{room.label}</span> : null}
          {room.label ? <span aria-hidden="true" className="before:content-['·']" /> : null}
          <span>{room.committee}</span>
        </span>
        {room.title ? (
          <span className="text-[15px] font-semibold" dir="auto">
            {room.title}
          </span>
        ) : null}
        <span className="text-meta text-muted-foreground">
          {intl.formatMessage(trv.pending, {
            count: room.pending,
            when: shortWhen(intl, room.closesAt, zone),
            relative: until(intl, room.closesAt),
          })}
        </span>
      </span>
      <Button
        aria-label={intl.formatMessage(trv.reviewAria, { name })}
        render={<Link to="/meetings/$meetingId" params={{ meetingId: room.meetingId }} />}
      >
        {intl.formatMessage(tr.review)}
      </Button>
    </li>
  )
}

/**
 * "To review" (Phase 5 E09 T7, board R5): on Home and in director mode, the review rooms the person is invited to,
 * closing soonest first, each with what waits for their sign-off and Review. Nothing at all while there is none.
 */
export function ToReview({ className }: { className?: string }) {
  const intl = useIntl()
  const rooms = useRoomsToReview()
  const list = rooms.data?.rooms ?? []
  if (!list.length) return null
  return (
    <section
      aria-labelledby="rooms-to-review"
      className={cn('flex min-w-0 flex-col gap-1 rounded-[10px] border bg-card p-4 text-card-foreground', className)}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="rooms-to-review" className="text-base font-semibold">
          {intl.formatMessage(tr.title)}
        </h2>
        <p className="text-meta text-muted-foreground">{intl.formatMessage(tr.lead)}</p>
      </div>
      <ul aria-label={intl.formatMessage(tr.title)} className="flex flex-col">
        {list.map((room) => (
          <ToReviewRow key={room.meetingId} room={room} className="border-t border-hover py-3 first:border-t-0" />
        ))}
      </ul>
    </section>
  )
}
