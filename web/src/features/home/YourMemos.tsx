import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { FilePlus2 } from 'lucide-react'
import type { IntlShape } from 'react-intl'
import { useIntl } from 'react-intl'
import type { BoxItem } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { inboxSearch } from '@/features/inbox/inbox-params'
import { referenceOf } from '@/features/memo/memo-fields'
import { memoTitles, statusLabels } from '@/features/memo/memo-messages'
import { statusIcon, statusTone } from '@/features/memo/memo-status'
import { cn } from '@/lib/utils'
import { hm, hmv } from './home-messages'
import { CARD_LIST, CARD_ROW, CardError, CardSkeleton, HeaderLink, HomeSection } from './HomeSection'
import { draftsQuery, inReviewQuery, MINE_SHOWN, returnedQuery, sinceWords } from './mine'

/** The line under a memo: why it is where it is (design §3.2). */
function lineOf(intl: IntlShape, memo: BoxItem): string {
  const reference = referenceOf(intl, memo.reference)
  if (memo.status === 'DRAFT') return intl.formatMessage(hmv.draftLine, { when: sinceWords(intl, memo.updatedAt) })
  if (memo.status === 'RETURNED') {
    const when = sinceWords(intl, memo.returned?.at ?? memo.updatedAt)
    const remark = memo.returned?.remark?.trim()
    return remark
      ? intl.formatMessage(hmv.returnedLine, { reference, when, remark })
      : intl.formatMessage(hmv.returnedBare, { reference, when })
  }
  if (memo.withForum) return intl.formatMessage(hmv.withForum, { reference, committee: memo.withForum })
  if (memo.holders.length > 0) {
    return intl.formatMessage(hmv.waitingFor, { reference, holders: intl.formatList(memo.holders.map((h) => h.name)) })
  }
  return reference
}

/**
 * "Your memos" (design §3.2): up to four of the person's own memos, returned first (on the subtle ground, "back with you
 * since {when}" and the remark), then in review ("waiting for {holders}" or "with the {committee}"), then drafts ("Not
 * submitted · changed {when}"), each a link to the memo with its status. "Ongoing" goes to the Inbox's Ongoing tab, narrowed to the memos you wrote.
 */
export function YourMemos() {
  const intl = useIntl()
  const reads = [useQuery(returnedQuery), useQuery(inReviewQuery), useQuery(draftsQuery)]
  const failed = reads.find((r) => r.isError)
  const memos = reads.flatMap((r) => r.data?.items ?? []).slice(0, MINE_SHOWN)
  return (
    <HomeSection
      id="home-mine"
      title={intl.formatMessage(hm.mineTitle)}
      link={
        <HeaderLink to="/inbox" search={inboxSearch('progress', { part: 'wrote' })}>
          {intl.formatMessage(hm.mineLink)}
        </HeaderLink>
      }
    >
      {reads.some((r) => r.isPending) ? (
        <CardSkeleton rows={MINE_SHOWN} />
      ) : failed ? (
        <CardError
          title={intl.formatMessage(hm.mineFailed)}
          error={failed.error}
          onRetry={() => {
            for (const r of reads) if (r.isError) void r.refetch()
          }}
        />
      ) : memos.length === 0 ? (
        <div className={cn(CARD_LIST, 'flex flex-wrap items-center justify-between gap-3 px-4 py-3')}>
          <p className="text-[0.8125rem] text-muted-foreground">{intl.formatMessage(hm.mineEmpty)}</p>
          <Button variant="outline" render={<Link to="/memos/new" />}>
            <FilePlus2 aria-hidden="true" />
            {intl.formatMessage(memoTitles.newMemo)}
          </Button>
        </div>
      ) : (
        <ul className={CARD_LIST}>
          {memos.map((memo) => (
            <li
              key={memo.id}
              className={cn(
                CARD_ROW,
                'flex items-center gap-3 py-2.5 ps-4 pe-3.5',
                memo.status === 'RETURNED' && 'bg-sidebar',
              )}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link
                  to="/memos/$memoId"
                  params={{ memoId: memo.id }}
                  dir="auto"
                  className="truncate font-medium [text-align:match-parent] underline-offset-4 hover:underline touch:min-h-11 touch:content-center"
                >
                  {memo.subject}
                </Link>
                <span
                  className={cn(
                    'text-xs text-muted-foreground',
                    // The remark may be long: two lines, not one.
                    memo.status === 'RETURNED' ? 'line-clamp-2' : 'truncate',
                  )}
                >
                  {lineOf(intl, memo)}
                </span>
              </div>
              <Badge tone={statusTone[memo.status]} icon={statusIcon[memo.status]} className="whitespace-nowrap">
                {intl.formatMessage(statusLabels[memo.status])}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  )
}
