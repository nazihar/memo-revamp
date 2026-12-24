import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronRight, SlidersHorizontal } from 'lucide-react'
import { useState, type ReactElement } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { getMyUnreadCountQueryKey, listMyNotificationsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { markAllNotificationsRead, markNotificationRead } from '@/api/generated/sdk.gen'
import type { NotificationView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { useCataloguePart } from '@/i18n/LocaleProvider'
import { cn } from '@/lib/utils'
import { categoryLabel, nm, nmv, notificationText } from './notification-messages'

const messages = defineMessages<{
  seeAll: NoMessageValues
  meta: { category: string; time: string }
  loading: NoMessageValues
  failed: NoMessageValues
  retry: NoMessageValues
}>({
  seeAll: { id: 'notifications.bellSeeAll', defaultMessage: 'See all notifications' },
  meta: { id: 'notifications.bellMeta', defaultMessage: '{category} · {time}' },
  loading: { id: 'notifications.bellLoading', defaultMessage: 'Loading your notifications…' },
  failed: { id: 'notifications.bellFailed', defaultMessage: 'Your notifications could not be loaded.' },
  retry: { id: 'notifications.bellRetry', defaultMessage: 'Try again' },
})

/** How many notifications the bell shows (Rules §5: the five latest). */
const LATEST_COUNT = 5
const LATEST = { query: { limit: LATEST_COUNT } }

/**
 * The bell's popover (redesign E03 T4, Rules §5), loaded by [NotificationBell] when first wanted: "Notifications" with
 * Mark all as read, the five latest (unread ones in bold, read out as "Unread: …"), See all notifications and a link to
 * Notification settings. Opening a notification marks it read and goes to its page. Non-modal: Escape or a press
 * outside closes it, and focus goes back to the bell.
 */
export default function BellPanel({
  defaultOpen,
  trigger,
  unread,
}: {
  defaultOpen?: boolean
  /** The bell's button, as [NotificationBell] draws it. */
  trigger: ReactElement
  /** The unread count the bell polls. */
  unread: number
}) {
  const [open, setOpen] = useState(defaultOpen ?? false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent align="end" className="w-95 gap-0 overflow-hidden p-0">
        <Recent
          unread={unread}
          close={() => {
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

/** The popover's content; mounted while it is open, so the five latest are read again each time it opens. */
function Recent({ unread, close }: { unread: number; close: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const kinds = useCataloguePart('notificationKinds')
  const list = useQuery(listMyNotificationsOptions(LATEST))
  const [marking, setMarking] = useState(false)
  const items = list.data?.items ?? []
  const anyUnread = unread > 0 || items.some((item) => !item.read)

  const refresh = async () => {
    // The bell's five and the Notifications page's list share the operation's id: both are out of date.
    await queryClient.invalidateQueries({ queryKey: [{ _id: 'listMyNotifications' }] })
    await queryClient.invalidateQueries({ queryKey: getMyUnreadCountQueryKey() })
  }
  const markAll = async () => {
    setMarking(true)
    try {
      await markAllNotificationsRead({ throwOnError: true })
      await refresh()
    } finally {
      setMarking(false)
    }
  }
  const markRead = async (item: NotificationView) => {
    if (item.read) return
    await markNotificationRead({ path: { id: item.id }, throwOnError: true })
    await refresh()
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b py-2 ps-3.5 pe-2">
        <PopoverTitle className="text-sm font-semibold">{intl.formatMessage(nm.title)}</PopoverTitle>
        <Button variant="outline" size="sm" disabled={!anyUnread || marking} onClick={() => void markAll()}>
          {intl.formatMessage(nm.markAll)}
        </Button>
      </div>
      {list.isPending || !kinds ? (
        <div>
          <span className="sr-only">{intl.formatMessage(messages.loading)}</span>
          {Array.from({ length: LATEST_COUNT }, (_, i) => (
            <div key={i} className={cn('flex flex-col gap-1.5 px-3.5 py-2.5', i > 0 && 'border-t border-hover')}>
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      ) : list.isError ? (
        <div className="flex flex-col items-start gap-2 px-3.5 py-4">
          <p className="text-sm">{intl.formatMessage(messages.failed)}</p>
          <Button variant="outline" size="sm" onClick={() => void list.refetch()}>
            {intl.formatMessage(messages.retry)}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p className="px-3.5 py-4 text-sm text-muted-foreground">{intl.formatMessage(nm.empty)}</p>
      ) : (
        <ul>
          {items.map((item, i) => (
            <li key={item.id} className={cn(i > 0 && 'border-t border-hover', !item.read && 'bg-muted/60')}>
              <Item
                item={item}
                onOpen={() => {
                  close()
                  void markRead(item)
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between gap-2 border-t py-1.5 ps-2 pe-1.5">
        <Button variant="outline" size="sm" render={<Link to="/notifications" onClick={close} />}>
          {intl.formatMessage(messages.seeAll)}
          <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-text-3"
          aria-label={intl.formatMessage(nm.prefsTitle)}
          render={<Link to="/me/notifications" onClick={close} />}
        >
          <SlidersHorizontal aria-hidden="true" />
        </Button>
      </div>
    </>
  )
}

/** One notification: a link to its page (a button when it has none); opening it marks it read. */
function Item({ item, onOpen }: { item: NotificationView; onOpen: () => void }) {
  const intl = useIntl()
  const text = notificationText(intl, item.kind, item.params)
  const time = intl.formatDate(item.createdAt, { dateStyle: 'medium', timeStyle: 'short' })
  const body = (
    <>
      <span
        aria-hidden="true"
        className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', item.read ? 'bg-transparent' : 'bg-primary')}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn('text-meta leading-4.5', item.read ? 'text-text-1' : 'font-semibold')}>
          {item.read ? (
            text
          ) : (
            <>
              <span aria-hidden="true">{text}</span>
              <span className="sr-only">{intl.formatMessage(nmv.unreadItem, { text })}</span>
            </>
          )}
        </span>
        <span className="text-xs text-muted-foreground">
          {intl.formatMessage(messages.meta, { category: categoryLabel(intl, item.category), time })}
        </span>
      </span>
    </>
  )
  const classes =
    'flex w-full items-start gap-2.5 py-2.5 ps-2.5 pe-3.5 text-start hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring touch:min-h-11'
  if (item.link) {
    return (
      <Link to={item.link} onClick={onOpen} className={classes}>
        {body}
      </Link>
    )
  }
  return (
    <button type="button" onClick={onOpen} className={classes}>
      {body}
    </button>
  )
}
