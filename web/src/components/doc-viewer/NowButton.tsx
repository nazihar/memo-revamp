import { ArrowRight } from 'lucide-react'
import { useIntl } from 'react-intl'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { lvmv } from '@/features/meetings/live/messages'
import { cn } from '@/lib/utils'
import type { BookFollow } from './follow-meeting'
import { fm, fmv } from './follow-messages'

/** Between the parts, so that what is read aloud and copied has its words apart (a flex row draws no space). */
const SPACE = ' '

/**
 * "Now Item 5" while the meeting is in progress (Phase 5 E08 T5, design §7; the look of feature updates, item 10): the
 * item being discussed, and the way to it. The pages follow the meeting until the reader moves by themselves; pressing it
 * goes to the item and follows again. An item the copy does not carry is said ("not in your book") and moves nothing.
 * The move is also said in a polite live region; focus never moves. [title] adds the item's title and an arrow: the
 * phone's strip under the bar.
 */
export function NowButton({ follow, title }: { follow: BookFollow | undefined; title?: string | undefined }) {
  const intl = useIntl()
  // No follow (the meeting is not under way): no button and no live region, so a dialog over the viewer hides the bar whole.
  if (!follow) return null
  const { now } = follow
  const strip = title !== undefined
  const said = now
    ? now.number
      ? intl.formatMessage(lvmv.chip, { item: now.number })
      : intl.formatMessage(fm.movedOn)
    : ''
  const notInBook = now && !now.pages ? intl.formatMessage(fm.notInBook) : ''
  const words = now?.number
    ? title
      ? intl.formatMessage(fmv.itemTitled, { number: now.number, title })
      : intl.formatMessage(fmv.item, { number: now.number })
    : intl.formatMessage(fm.movedOn)
  const badge = <Badge tone="now">{intl.formatMessage(fm.now)}</Badge>
  const look = 'border-info-fg bg-card text-info-fg'
  return (
    <>
      <p aria-live="polite" className="sr-only">
        {said ? [said, notInBook].filter(Boolean).join(', ') : ''}
      </p>
      {!now ? null : now.pages ? (
        <Button
          variant="outline"
          className={cn(look, 'ps-1.5 touch:ps-2', strip && 'w-full min-w-0 justify-start')}
          onClick={follow.goToIt}
        >
          {badge}
          {SPACE}
          <span dir="auto" className={cn(strip && 'min-w-0 flex-1 truncate text-start')}>
            {words}
          </span>
          {strip ? <ArrowRight aria-hidden="true" className="rtl:rotate-180" /> : null}
        </Button>
      ) : (
        <span
          role="group"
          aria-label={intl.formatMessage(fm.label)}
          className={cn(
            'inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border ps-1.5 pe-3 text-sm font-medium whitespace-nowrap touch:min-h-11 touch:ps-2',
            look,
          )}
        >
          {badge}
          {SPACE}
          <span>{words}</span>
          {SPACE}
          <span className="font-normal before:me-1.5 before:content-['·']">{notInBook}</span>
        </span>
      )}
    </>
  )
}
