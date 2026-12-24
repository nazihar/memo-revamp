import { useQuery, useQueryClient, type InfiniteData, type Query } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Bell, CheckCheck, Settings } from 'lucide-react'
import { useIntl } from 'react-intl'
import {
  getMyUnreadCountOptions,
  getMyUnreadCountQueryKey,
  listMyNotificationsInfiniteOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { markAllNotificationsRead, markNotificationRead } from '@/api/generated/sdk.gen'
import type { NotificationPage, NotificationView } from '@/api/generated/types.gen'
import { ListFooter } from '@/components/page/ListFooter'
import { useShownNote } from '@/components/page/list-footer-messages'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState, LoadingState, pageStateFor } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ListFilters } from '@/components/page/ListFilters'
import { groupByDay } from '@/lib/day-groups'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { categoryLabel, nm, np, npv } from './notification-messages'
import { NotificationRow } from './NotificationRow'
import { CATEGORIES, type NotificationsSearch } from './notifications-search'
import { Count } from '@/components/ui/count'

const GROUP_TITLE = { today: np.today, yesterday: np.yesterday, thisWeek: np.thisWeek, older: np.older } as const

type ListKey = { _id?: string; _infinite?: boolean } | undefined

/** This page's lists (the infinite queries), not the bell's five or Home's four. */
function isPageList(query: Query): boolean {
  const key = query.queryKey[0] as ListKey
  return key?._id === 'listMyNotifications' && key._infinite === true
}

/** The bell's and Home's lists, which read the same notifications. */
function isOtherList(query: Query): boolean {
  const key = query.queryKey[0] as ListKey
  return key?._id === 'listMyNotifications' && !key._infinite
}

/**
 * `/notifications` (redesign E06 §4.2): my notifications, newest first, in day groups. All and Unread are tabs and Kind
 * a filter of the list kit (owner feedback 2026-12-19: `ListFilters`, so phones get the Filters sheet), combined, both
 * in the address (`?show=unread&category=…`); the server filters (E06-a). Each row has its second line from the
 * server's context (E06-b) and Mark as read; the last group ends in the list's foot (`ListFooter`) with Show more by
 * cursor, 50 at a time (25 on phones). On phones the tabs are pills.
 */
export function NotificationsPage({ search }: { search: NotificationsSearch }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const phone = usePhone()
  const shownNote = useShownNote()
  const unreadOnly = search.show === 'unread'
  const category = search.category
  const list = useShowMore(
    (limit) =>
      listMyNotificationsInfiniteOptions({
        query: { limit, ...(unreadOnly ? { unread: true } : {}), ...(category ? { category: [category] } : {}) },
      }),
    (page: NotificationPage) => ({ items: page.items, next: page.nextCursor }),
  )
  const unreadCount = useQuery(getMyUnreadCountOptions()).data?.count ?? 0
  const items = list.rows
  const groups = groupByDay(items, (n) => n.createdAt)

  const go = (next: NotificationsSearch) =>
    void navigate({
      to: '/notifications',
      search: { ...(next.show ? { show: next.show } : {}), ...(next.category ? { category: next.category } : {}) },
    })

  /** Marks the items [read] picks as read in this page's lists, in place: a row read in Unread stays until reloaded. */
  const markInPlace = (read: (item: NotificationView) => boolean) => {
    queryClient.setQueriesData<InfiniteData<NotificationPage>>({ predicate: isPageList }, (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((item) => (read(item) ? { ...item, read: true } : item)),
            })),
          }
        : data,
    )
    void queryClient.invalidateQueries({ queryKey: getMyUnreadCountQueryKey() })
    void queryClient.invalidateQueries({ predicate: isOtherList })
  }
  const markOne = async (item: NotificationView) => {
    if (item.read) return
    try {
      await markNotificationRead({ path: { id: item.id }, throwOnError: true })
      markInPlace((n) => n.id === item.id)
    } catch {
      // The dot stays; the next read of the list says what the server has.
    }
  }
  const markAll = async () => {
    try {
      await markAllNotificationsRead({ throwOnError: true })
      markInPlace(() => true)
    } catch {
      // As above.
    }
  }

  const views = (
    <TabsList look={phone ? 'pills' : 'segmented'} aria-label={intl.formatMessage(np.show)} activateOnFocus={false}>
      <TabsTrigger value="all">{intl.formatMessage(np.all)}</TabsTrigger>
      <TabsTrigger value="unread">
        {intl.formatMessage(np.unread)}
        {unreadCount > 0 ? (
          <>
            {' '}
            <Count>{intl.formatNumber(unreadCount)}</Count>
          </>
        ) : null}
      </TabsTrigger>
    </TabsList>
  )
  const kinds = (
    <ListFilters
      label={intl.formatMessage(np.filtersLabel)}
      filters={[
        {
          id: 'kind',
          label: intl.formatMessage(np.kind),
          kind: 'one',
          options: CATEGORIES.map((c) => ({ value: c, label: categoryLabel(intl, c) })),
          value: category ? [category] : [],
          onChange: (values) => {
            go({ ...search, category: CATEGORIES.find((c) => c === values[values.length - 1]) })
          },
        },
      ]}
      showLabel={intl.formatMessage(np.showNotifications)}
      onClear={() => {
        go({ ...search, category: undefined })
      }}
    />
  )

  const emptyTitle = category
    ? intl.formatMessage(npv.emptyCategory, { category: categoryLabel(intl, category) })
    : intl.formatMessage(unreadOnly ? np.emptyUnread : np.emptyAll)
  const body =
    list.table.state === 'loading' ? (
      <LoadingState rows={6} rowHeight={56} />
    ) : list.table.state === 'error' ? (
      pageStateFor(list.query.error, { onRetry: () => void list.query.refetch() })
    ) : items.length === 0 ? (
      <EmptyState
        icon={Bell}
        title={emptyTitle}
        description={intl.formatMessage(np.emptyLead)}
        {...(category
          ? {
              onClearFilters: () => {
                go({ ...search, category: undefined })
              },
            }
          : {})}
      />
    ) : (
      <div className="flex flex-col gap-4">
        {groups.map(({ group, items: rows }, index) => {
          const headingId = `notifications-${group}`
          return (
            <section key={group} aria-labelledby={headingId} className="flex flex-col gap-1.5">
              <h2 id={headingId} className="px-1 text-xs font-medium text-muted-foreground">
                {intl.formatMessage(GROUP_TITLE[group])}
              </h2>
              <div className="overflow-hidden rounded-[10px] border bg-card">
                <ul className="flex flex-col divide-y divide-hover">
                  {rows.map((item) => (
                    <li key={item.id}>
                      <NotificationRow
                        item={item}
                        group={group}
                        phone={phone}
                        onOpen={() => void markOne(item)}
                        onMarkRead={() => void markOne(item)}
                      />
                    </li>
                  ))}
                </ul>
                {index === groups.length - 1 ? (
                  <ListFooter
                    note={shownNote(items.length)}
                    hasMore={list.table.more.hasMore}
                    loading={list.table.more.loading}
                    failed={list.table.more.failed ?? false}
                    onShowMore={list.table.more.onShowMore}
                  />
                ) : null}
              </div>
            </section>
          )
        })}
      </div>
    )

  return (
    <section aria-labelledby="notifications-title">
      <PageHeader
        title={<span id="notifications-title">{intl.formatMessage(nm.title)}</span>}
        description={intl.formatMessage(nm.lead)}
        actions={
          <>
            <Button variant="outline" disabled={unreadCount === 0} onClick={() => void markAll()}>
              <CheckCheck aria-hidden="true" />
              {intl.formatMessage(nm.markAll)}
            </Button>
            {phone ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={intl.formatMessage(nm.prefsTitle)}
                render={<Link to="/me/notifications" />}
              >
                <Settings aria-hidden="true" />
              </Button>
            ) : (
              <Button variant="outline" render={<Link to="/me/notifications" />}>
                <Settings aria-hidden="true" />
                {intl.formatMessage(np.settings)}
              </Button>
            )}
          </>
        }
      />
      <Tabs
        value={unreadOnly ? 'unread' : 'all'}
        onValueChange={(value: string) => {
          go({ ...search, show: value === 'unread' ? 'unread' : undefined })
        }}
        className="gap-4"
      >
        <div className={cn('flex gap-2', phone ? 'flex-col items-start' : 'flex-wrap items-center')}>
          {views}
          {kinds}
        </div>
        <TabsContent value={unreadOnly ? 'unread' : 'all'}>{body}</TabsContent>
      </Tabs>
    </section>
  )
}
