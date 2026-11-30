import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Lock } from 'lucide-react'
import type { IntlShape } from 'react-intl'
import { useIntl } from 'react-intl'
import { listMyTasksOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { InboxItem } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { useSession } from '@/features/auth/session'
import { isOverdue } from '@/features/memo/due'
import { referenceOf } from '@/features/memo/memo-fields'
import { mm } from '@/features/memo/memo-messages'
import { cn } from '@/lib/utils'
import { dueWords } from './due'
import { hm, hmv } from './home-messages'
import { CARD_LIST, CARD_ROW, CardEmpty, CardError, CardSkeleton, HeaderLink, HomeSection } from './HomeSection'

/** How many tasks the card shows (the Home board: the next five). */
const NEXT_TASKS = 5

/**
 * The read behind "Needs your decision": the caller's open tasks, due first. Until E04 T2 serves
 * `POST /inbox/tasks/query` it is `GET /inbox/tasks?sort=due`; T11 moves the card onto `queryMyTasks` with the action
 * words, the total and the summary's "none due this week".
 */
const nextTasksQuery = { query: { sort: 'due', limit: NEXT_TASKS } }

/**
 * "Needs your decision" (design §3.2): the next five tasks, due first. Each row is the memo's subject (a link to the
 * memo; "Restricted memo" and no link when the reader may not see it), then "{reference} · {what to do}" with a note
 * (acting for someone, claimed, shared), and the due chip. Under the rows, whether more wait in the Inbox.
 */
export function NeedsDecision() {
  const intl = useIntl()
  const tasks = useQuery(listMyTasksOptions(nextTasksQuery))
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
              <TaskRow key={item.taskId} item={item} me={me} />
            ))}
          </ul>
          {/* T11 replaces this with "{n} more in your Inbox, none due this week." from the total and the summary. */}
          <p className="text-xs text-muted-foreground">
            {intl.formatMessage(tasks.data.nextCursor ? hm.tasksMore : hm.tasksNoMore)}
          </p>
        </>
      )}
    </HomeSection>
  )
}

function TaskRow({ item, me }: { item: InboxItem; me: string | undefined }) {
  const intl = useIntl()
  const note = noteOf(intl, item, me)
  const second = [item.memo.restricted ? undefined : referenceOf(intl, item.memo.reference), actionOf(intl, item), note]
    .filter((part): part is string => Boolean(part))
    .reduce((first, next) => intl.formatMessage(hmv.dot, { first, second: next }))
  return (
    <li className={cn(CARD_ROW, 'flex items-center gap-3 py-2.5 ps-4 pe-3.5')}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {item.memo.restricted ? (
          <span className="flex items-center gap-1.5 font-medium">
            <Lock aria-hidden="true" className="size-3.5 shrink-0" />
            {intl.formatMessage(mm.restricted)}
          </span>
        ) : (
          <Link
            to="/memos/$memoId"
            params={{ memoId: item.memo.id }}
            className="truncate font-medium underline-offset-4 hover:underline touch:min-h-11 touch:content-center"
          >
            {item.memo.subject}
          </Link>
        )}
        <span className="truncate text-xs text-muted-foreground">{second}</span>
      </div>
      {item.dueAt ? <DueChip dueAt={item.dueAt} /> : null}
    </li>
  )
}

/**
 * What the person does on the task. Until T2 serves the action (Approve, Recommend, Give opinion, Answer), a decision is
 * named by its step ("Head of credit approval"), an opinion and a question by what they ask.
 */
function actionOf(intl: IntlShape, item: InboxItem): string {
  if (item.kind === 'OPINION') return intl.formatMessage(hm.actionOpinion)
  if (item.kind === 'CLARIFY') return intl.formatMessage(hm.actionAnswer)
  return item.stepName ?? intl.formatMessage(hm.actionDecide)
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

/**
 * The due chip: solid red once overdue (the Badge's `overdue` tone, kept for that), neutral otherwise. "Due soon" gets
 * its amber tone in T6 / T11, from T2's `dueSoonBefore` (the business calendar decides what soon is).
 */
function DueChip({ dueAt }: { dueAt: string }) {
  const intl = useIntl()
  const overdue = isOverdue(dueAt)
  return (
    <Badge tone={overdue ? 'overdue' : 'neutral'} icon={null} className="whitespace-nowrap">
      {dueWords(intl, dueAt)}
    </Badge>
  )
}
