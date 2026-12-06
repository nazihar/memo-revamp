import { Link } from '@tanstack/react-router'
import { CalendarDays, Check, Eye, FileText, ShieldCheck, UserCog, type LucideIcon } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { NotificationView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import type { DayGroup } from '@/lib/day-groups'
import { cn } from '@/lib/utils'
import { contextLine, isUrgent, rowTime } from './context-line'
import { categoryLabel, nmv, npv, notificationText } from './notification-messages'

/** Each category's tile (the board; Meeting invitations has its own, E06-D7). */
const TILES: Record<string, { icon: LucideIcon; className: string } | undefined> = {
  WORKFLOW: { icon: FileText, className: 'bg-muted text-foreground' },
  WATCHING: { icon: Eye, className: 'bg-info-bg text-info-fg' },
  SECURITY: { icon: ShieldCheck, className: 'bg-status-warn-bg text-status-warn-fg' },
  ADMINISTRATION: { icon: UserCog, className: 'bg-muted text-text-2' },
  CALENDAR: { icon: CalendarDays, className: 'bg-status-ok-bg text-status-ok-fg' },
}
const URGENT_TILE = 'bg-status-danger-bg text-status-danger-fg'

/** A notification's link; a memo's carries `from=notifications`, so its page leads back here (E05's back links). */
function RowLink({
  link,
  onClick,
  className,
  children,
}: {
  link: string
  onClick: () => void
  className: string
  children: ReactNode
}) {
  const memoId = /^\/memos\/([^/?#]+)$/.exec(link)?.[1]
  return memoId ? (
    <Link
      to="/memos/$memoId"
      params={{ memoId }}
      search={{ from: 'notifications' }}
      onClick={onClick}
      className={className}
    >
      {children}
    </Link>
  ) : (
    <Link to={link} onClick={onClick} className={className}>
      {children}
    </Link>
  )
}

/**
 * One notification on the Notifications page (redesign E06 §4.2): the unread dot (red for the urgent kinds), the
 * category's tile, the text (read out "Unread: …" first while unread), the second line from its context, the time and,
 * while unread, Mark as read. Opening it marks it read and follows its link; one without a link is plain text. On
 * phones the tile goes and the line under the text is the category and the time.
 */
export function NotificationRow({
  item,
  group,
  phone,
  onOpen,
  onMarkRead,
}: {
  item: NotificationView
  group: DayGroup
  phone: boolean
  onOpen: () => void
  onMarkRead: () => void
}) {
  const intl = useIntl()
  const text = notificationText(intl, item.kind, item.params)
  const second = contextLine(intl, item)
  const time = rowTime(intl, item.createdAt, group)
  const urgent = isUrgent(item.kind)
  const tile = TILES[item.category] ?? TILES.WORKFLOW
  const Icon = tile?.icon ?? FileText
  const body = (
    <>
      <span className={cn('leading-5', phone ? 'text-[15px]' : 'text-sm', item.read ? 'text-text-1' : 'font-semibold')}>
        {item.read ? (
          text
        ) : (
          <>
            <span aria-hidden="true">{text}</span>
            <span className="sr-only">{intl.formatMessage(nmv.unreadItem, { text })}</span>
          </>
        )}
      </span>
      {second ? (
        <span data-slot="context-line" className="truncate text-xs leading-4 text-muted-foreground">
          {second}
        </span>
      ) : null}
      {phone ? (
        <span className="text-xs leading-4 text-muted-foreground">
          {intl.formatMessage(npv.meta, { category: categoryLabel(intl, item.category), time })}
        </span>
      ) : null}
    </>
  )
  const bodyClasses = 'flex min-w-0 flex-1 flex-col gap-0.5'
  const rowRef = useRef<HTMLDivElement>(null)
  // Mark as read goes once pressed: the focus moves to the row's link (or its text), not to the page's start.
  const markRead = () => {
    ;(
      rowRef.current?.querySelector<HTMLElement>('a') ?? rowRef.current?.querySelector<HTMLElement>('[tabindex]')
    )?.focus()
    onMarkRead()
  }
  return (
    <div
      ref={rowRef}
      data-unread={item.read ? undefined : ''}
      className={cn(
        'flex gap-3',
        phone ? 'items-start py-3 ps-3 pe-2' : 'items-center py-2.5 ps-2.5 pe-2',
        item.read ? 'hover:bg-hover' : 'bg-muted/50 hover:bg-hover',
      )}
    >
      <span
        aria-hidden="true"
        data-slot="unread-dot"
        data-urgent={urgent && !item.read ? '' : undefined}
        className={cn(
          'shrink-0 rounded-full',
          phone ? 'mt-1.5 size-2' : 'size-1.5',
          item.read ? 'bg-transparent' : urgent ? 'bg-destructive' : 'bg-primary',
        )}
      />
      {phone ? null : (
        <span
          aria-hidden="true"
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-lg',
            urgent ? URGENT_TILE : tile?.className,
          )}
        >
          <Icon className="size-4" />
        </span>
      )}
      {item.link ? (
        <RowLink
          link={item.link}
          onClick={onOpen}
          className={cn(bodyClasses, 'rounded-sm text-foreground hover:[&>span:first-child]:underline')}
        >
          {body}
        </RowLink>
      ) : (
        <div tabIndex={-1} className={cn(bodyClasses, 'outline-none')}>
          {body}
        </div>
      )}
      {phone ? null : (
        <time
          dateTime={item.createdAt}
          className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
        >
          {time}
        </time>
      )}
      {item.read ? (
        phone ? null : (
          <span aria-hidden="true" className="w-7 shrink-0" />
        )
      ) : (
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0 text-text-3"
          aria-label={intl.formatMessage(npv.markRead, { text })}
          onClick={markRead}
        >
          <Check aria-hidden="true" />
        </Button>
      )}
    </div>
  )
}
