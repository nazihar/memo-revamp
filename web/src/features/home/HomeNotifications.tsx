import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useIntl, type IntlShape } from 'react-intl'
import { getMyUnreadCountQueryKey, listMyNotificationsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { markNotificationRead } from '@/api/generated/sdk.gen'
import type { NotificationView } from '@/api/generated/types.gen'
import { nmv, notificationText } from '@/features/notifications/notification-messages'
import { useCataloguePart } from '@/i18n/LocaleProvider'
import { cn } from '@/lib/utils'
import { hm } from './home-messages'
import { CARD_LIST, CARD_ROW, CardEmpty, CardError, CardSkeleton, HeaderLink, HomeSection } from './HomeSection'

/** How many notifications the card shows (the Home board: the four latest). */
const LATEST = { query: { limit: 4 } }

/** "08:42" today, "yesterday", then "10 Nov" (the Home board). */
function whenOf(intl: IntlShape, iso: string, now: Date = new Date()): string {
  const at = new Date(iso)
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((day(now) - day(at)) / 86_400_000)
  if (days <= 0) return intl.formatTime(at, { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return intl.formatRelativeTime(-1, 'day', { numeric: 'auto' })
  return intl.formatDate(at, { day: 'numeric', month: 'short' })
}

/**
 * "Notifications" on Home (design §3.2): the four latest, unread ones bold with a dot and read out as "Unread: …" (the
 * bell's rules, E03 T4). A link marks its notification read and goes to its page; one without a page is plain text.
 */
export function HomeNotifications() {
  const intl = useIntl()
  const queryClient = useQueryClient()
  // The words of each kind are in their own catalogue part, loaded when a list of notifications shows.
  const kinds = useCataloguePart('notificationKinds')
  const list = useQuery(listMyNotificationsOptions(LATEST))
  const items = list.data?.items ?? []
  const open = async (item: NotificationView) => {
    if (item.read) return
    await markNotificationRead({ path: { id: item.id }, throwOnError: true })
    // The bell's five, the Notifications page and this card share the operation's id.
    await queryClient.invalidateQueries({ queryKey: [{ _id: 'listMyNotifications' }] })
    await queryClient.invalidateQueries({ queryKey: getMyUnreadCountQueryKey() })
  }
  return (
    <HomeSection
      id="home-notes"
      title={intl.formatMessage(hm.notesTitle)}
      link={<HeaderLink to="/notifications">{intl.formatMessage(hm.seeAll)}</HeaderLink>}
    >
      {list.isPending || !kinds ? (
        <CardSkeleton rows={4} />
      ) : list.isError ? (
        <CardError title={intl.formatMessage(hm.notesFailed)} error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <CardEmpty>{intl.formatMessage(hm.notesEmpty)}</CardEmpty>
      ) : (
        <ul className={CARD_LIST}>
          {items.map((item) => (
            <li key={item.id} className={CARD_ROW}>
              <Row item={item} onOpen={() => void open(item).catch(() => undefined)} />
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  )
}

function Row({ item, onOpen }: { item: NotificationView; onOpen: () => void }) {
  const intl = useIntl()
  const text = notificationText(intl, item.kind, item.params)
  const body = (
    <>
      <span
        aria-hidden="true"
        className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', item.read ? 'bg-transparent' : 'bg-primary')}
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={cn('text-[0.8125rem] leading-4.5', item.read ? 'text-text-1' : 'font-semibold')}>
          {item.read ? (
            text
          ) : (
            <>
              <span aria-hidden="true">{text}</span>
              <span className="sr-only">{intl.formatMessage(nmv.unreadItem, { text })}</span>
            </>
          )}
        </span>
        <span className="text-xs text-muted-foreground">{whenOf(intl, item.createdAt)}</span>
      </span>
    </>
  )
  const classes = 'flex items-start gap-2.5 py-2.5 ps-3 pe-3.5'
  return item.link ? (
    <Link to={item.link} onClick={onOpen} className={cn(classes, 'hover:bg-accent touch:min-h-11')}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  )
}
