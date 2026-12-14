import { useInfiniteQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { type ReactNode, useId } from 'react'
import { useIntl } from 'react-intl'
import type { MyMemoPage } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { isolated, referenceOf } from '@/features/memo/memo-fields'
import { mmv } from '@/features/memo/memo-messages'
import type { InboxSearch } from './inbox-params'
import { lm, lmv } from './memo-list-messages'
import { memoListBody, myMemosOptions } from './memo-list'

/** How many memos sent back the group shows; an author rarely has more than a few. */
const SHOWN = 20

/**
 * Waiting for you's memos sent back (2026-12-14): a returned memo makes no task for its author, so the memos returned to
 * the reader are listed above their tasks, each with who sent it back, when and why, and "Change and resubmit". The
 * words and memo types of the toolbar apply; nothing shows when none is back with the reader.
 */
export function ReturnedMemos({
  search,
  hash,
  empty,
}: {
  search: InboxSearch
  hash: string
  /** What shows once the read finds none: "Nothing matches." when only these are asked for; else nothing. */
  empty?: ReactNode
}) {
  const intl = useIntl()
  const heading = useId()
  const query = useInfiniteQuery({
    ...myMemosOptions(memoListBody('RETURNED', search, hash, SHOWN)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: MyMemoPage) => last.nextCursor ?? undefined,
  })
  const items = query.data?.pages[0]?.items ?? []
  if (items.length === 0) return query.isSuccess ? (empty ?? null) : null
  return (
    <section aria-labelledby={heading} className="rounded-lg border border-status-warn-border bg-status-warn-bg/40">
      <h2 id={heading} className="flex items-center gap-2 px-4 pt-3 text-sm font-semibold">
        {intl.formatMessage(lm.returnedTitle)}
        <Badge tone="warn">{intl.formatNumber(query.data?.pages[0]?.total ?? items.length)}</Badge>
      </h2>
      <ul className="divide-y">
        {items.map((item) => {
          const reference = referenceOf(intl, item.reference)
          const line =
            item.round > 1 ? intl.formatMessage(mmv.referenceRound, { reference, round: item.round }) : reference
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link
                  to="/memos/$memoId"
                  params={{ memoId: item.id }}
                  className="truncate font-medium hover:underline focus-visible:underline"
                >
                  {item.subject}
                </Link>
                <span className="text-xs text-muted-foreground">
                  {item.returned
                    ? intl.formatMessage(lmv.sentBackBy, {
                        reference: line,
                        name: isolated(item.returned.by.name),
                        date: intl.formatDate(item.returned.at, { day: 'numeric', month: 'short' }),
                      })
                    : line}
                </span>
                {item.returned?.remark ? (
                  // The remark is in its writer's language: isolated, so it keeps its own direction inside the page's quotes.
                  <q className="line-clamp-2 text-sm text-text-2">
                    <bdi>{item.returned.remark}</bdi>
                  </q>
                ) : null}
              </div>
              <Button variant="outline" size="sm" render={<Link to="/memos/$memoId" params={{ memoId: item.id }} />}>
                {intl.formatMessage(lm.resubmit)}
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
