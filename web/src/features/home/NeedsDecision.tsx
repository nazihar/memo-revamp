import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Lock } from 'lucide-react'
import type { IntlShape } from 'react-intl'
import { useIntl } from 'react-intl'
import { queryMyTasks } from '@/api/generated/sdk.gen'
import type { InboxItem, InboxPage } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Badge } from '@/components/ui/badge'
import { useSession } from '@/features/auth/session'
import { myTasksBody, queueState, type TaskQueue } from '@/features/inbox/queue'
import { useInboxSummary } from '@/features/inbox/summary'
import { referenceOf } from '@/features/memo/memo-fields'
import { memoTitles } from '@/features/memo/memo-messages'
import { cn } from '@/lib/utils'
import { dueTone } from '@/lib/due'
import { dueWords } from './due'
import { hm, hmv } from './home-messages'
import { CARD_LIST, CARD_ROW, CardEmpty, CardError, CardSkeleton, HeaderLink, HomeSection } from './HomeSection'

/** How many tasks the card shows (the Home board: the next five). */
const NEXT_TASKS = 5

/** The card is My tasks due first, unfiltered: its links carry that queue, so the memo page offers the next task. */
const QUEUE: TaskQueue = { sort: 'due', types: [] }

const body = myTasksBody(QUEUE, NEXT_TASKS)

/**
 * The read behind "Needs your decision": `POST /inbox/tasks/query` due first, five rows, with the total. Its key starts
 * as My tasks' do (`{ _id: 'queryMyTasks' }`), so whatever refreshes My tasks (a claim, a bulk action) refreshes it too.
 */
const nextTasksQuery = {
  queryKey: [{ _id: 'queryMyTasks', home: true, body }] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<InboxPage> =>
    (await queryMyTasks({ body, signal, throwOnError: true })).data,
  // A refusal would only repeat; a lost connection may not.
  retry: (count: number, error: unknown) => count < 1 && !isProblem(error),
}

/** What the person does on the task: Approve, Recommend, Give opinion or Answer (the server's `action`). */
const ACTION = {
  APPROVE: hm.actionApprove,
  RECOMMEND: hm.actionRecommend,
  GIVE_OPINION: hm.actionOpinion,
  ANSWER: hm.actionAnswer,
} as const

/**
 * "Needs your decision" (design §3.2): the next five tasks, due first. Each row is the memo's subject (a link to the
 * memo carrying the My tasks queue; "Restricted memo" and no link when the reader may not see it), then "{reference} ·
 * {what to do}" with a note (acting for someone, claimed, shared), and the due chip, amber when due soon. Under the rows,
 * how many more wait in the Inbox, and ", none due this week" when every task due this week is among the five.
 */
export function NeedsDecision() {
  const intl = useIntl()
  const tasks = useQuery(nextTasksQuery)
  const summary = useInboxSummary()
  const me = useSession().data?.user?.id
  const items = tasks.data?.items ?? []
  return (
    <HomeSection
      id="home-tasks"
      title={intl.formatMessage(hm.tasksTitle)}
      link={<HeaderLink to="/inbox">{intl.formatMessage(hm.openInbox)}</HeaderLink>}
    >
      {tasks.isPending ? (
        <CardSkeleton rows={NEXT_TASKS} />
      ) : tasks.isError ? (
        <CardError
          title={intl.formatMessage(hm.tasksFailed)}
          error={tasks.error}
          onRetry={() => void tasks.refetch()}
        />
      ) : items.length === 0 ? (
        <CardEmpty>{intl.formatMessage(hm.tasksEmpty)}</CardEmpty>
      ) : (
        <>
          <ul className={CARD_LIST}>
            {items.map((item) => (
              <TaskRow key={item.taskId} item={item} me={me} soonBefore={tasks.data.dueSoonBefore} />
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {moreLine(intl, items.length, tasks.data.total ?? summary.data?.tasks, summary.data?.dueThisWeek)}
          </p>
        </>
      )}
    </HomeSection>
  )
}

/**
 * Under the rows: "3 more in your Inbox." while [total] is above the [shown]; with ", none due this week" once the
 * summary's due this week (overdue included) are all shown, which the order (due first) makes them; "Nothing else in
 * your Inbox." when the five are all.
 */
function moreLine(intl: IntlShape, shown: number, total: number | undefined, dueThisWeek: number | undefined): string {
  const more = (total ?? shown) - shown
  if (more <= 0) return intl.formatMessage(hm.tasksNoMore)
  const calm = dueThisWeek !== undefined && dueThisWeek <= shown
  return intl.formatMessage(calm ? hmv.tasksMoreCalm : hmv.tasksMore, { count: more })
}

function TaskRow({ item, me, soonBefore }: { item: InboxItem; me: string | undefined; soonBefore?: string | null }) {
  const intl = useIntl()
  const note = noteOf(intl, item, me)
  const second = [
    item.memo.restricted ? undefined : referenceOf(intl, item.memo.reference),
    intl.formatMessage(ACTION[item.action]),
    note,
  ]
    .filter((part): part is string => Boolean(part))
    .reduce((first, next) => intl.formatMessage(hmv.dot, { first, second: next }))
  return (
    <li className={cn(CARD_ROW, 'flex items-center gap-3 py-2.5 ps-4 pe-3.5')}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {item.memo.restricted ? (
          <span className="flex items-center gap-1.5 font-medium">
            <Lock aria-hidden="true" className="size-3.5 shrink-0" />
            {intl.formatMessage(memoTitles.restricted)}
          </span>
        ) : (
          <Link
            to="/memos/$memoId"
            params={{ memoId: item.memo.id }}
            state={queueState(QUEUE)}
            dir="auto"
            className="truncate font-medium [text-align:match-parent] underline-offset-4 hover:underline touch:min-h-11 touch:content-center"
          >
            {item.memo.subject}
          </Link>
        )}
        <span className="truncate text-xs text-muted-foreground">{second}</span>
      </div>
      {item.dueAt ? (
        <Badge tone={dueTone(item.dueAt, soonBefore)} className="whitespace-nowrap">
          {dueWords(intl, item.dueAt)}
        </Badge>
      ) : null}
    </li>
  )
}

/** The board's note after the action: "Acting for …", "Claimed by you", "Shared". */
function noteOf(intl: IntlShape, item: InboxItem, me: string | undefined): string | undefined {
  if (item.actingFor) return intl.formatMessage(hmv.actingFor, { name: item.actingFor.name })
  if (item.claimedBy) {
    return item.claimedBy.id === me
      ? intl.formatMessage(hm.claimedByYou)
      : intl.formatMessage(hmv.claimedBy, { name: item.claimedBy.name })
  }
  return item.shared ? intl.formatMessage(hm.shared) : undefined
}
