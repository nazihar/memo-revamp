import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Lock } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { listOpenTaskKindsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { releaseClaimedTask } from '@/api/generated/sdk.gen'
import type { AdminTaskResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { AdminList, RowMenu } from '@/components/admin/AdminList'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { useShowMore } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormDialog } from '@/components/ui/form-dialog'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { dueLabel } from '@/features/memo/due'
import { memoTitles, mm, mmv } from '@/features/memo/memo-messages'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { dueTone } from '@/lib/due'
import { newIdempotencyKey } from '@/lib/idempotency'
import { referenceOf } from '@/features/memo/memo-fields'
import { ReassignDialog } from './ReassignDialog'
import { OPEN_TASKS_KEY, openTasksOptions } from './task-search'
import { tm, tmv } from './tasks-messages'

export type OpenTasksTab = 'OPEN' | 'BLOCKED' | 'OVERDUE'

const DUES = ['OVERDUE', 'SOON', 'LATER', 'NONE'] as const
type Due = (typeof DUES)[number]

/** The subject types a task can be on, and where each opens. */
const MEMO = 'memo'
const ACTION_ITEM = 'action-item'

/**
 * `/admin/workflow/tasks` (redesign E07 T3, design §4.1, the Tasks boards): every open task, blocked first, on the
 * admin list: tabs with the server's counts (X1), a search by title or number and filters by memo type, due date and
 * approver (feature updates, item 17), the memo's type (X2), and each row's menu with Reassign
 * (eligibility per candidate, X3) and Release (a step claimed from a queue). Opens on [show]'s tab.
 */
export function OpenTasksPage({ show = 'OPEN' }: { show?: OpenTasksTab }) {
  const intl = useIntl()
  const ids = useId()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<OpenTasksTab>(show)
  const [words, setWords] = useState('')
  const [kinds, setKinds] = useState<string[]>([])
  const [due, setDue] = useState<Due>()
  const [approver, setApprover] = useState<Picked>()
  const types = useQuery(listOpenTaskKindsOptions())
  const query = {
    filter: tab,
    ...(words ? { q: words } : {}),
    ...(kinds.length > 0 ? { kinds } : {}),
    ...(due ? { due } : {}),
    ...(approver ? { assigneeId: approver.id } : {}),
  }
  const list = useShowMore(
    (limit) => openTasksOptions({ ...query, limit }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  // The totals come with the first page, whatever the tab (X1).
  const first = list.query.data?.pages[0]
  const [reassigning, setReassigning] = useState<AdminTaskResponse>()
  const [releasing, setReleasing] = useState<AdminTaskResponse>()
  const refresh = () => queryClient.invalidateQueries({ queryKey: OPEN_TASKS_KEY })

  const columns: DataTableColumn<AdminTaskResponse>[] = [
    {
      id: 'memo',
      phone: 'title',
      header: intl.formatMessage(tm.colMemo),
      cell: ({ row }) => {
        const task = row.original
        const s = task.subject
        const title = s.restricted ? intl.formatMessage(memoTitles.restricted) : (s.title ?? '')
        return (
          <div className="flex min-w-0 flex-col gap-0.5" data-row-title>
            <span className="flex items-center gap-1.5 font-medium">
              {s.restricted ? <Lock aria-hidden="true" className="size-3.5 shrink-0" /> : null}
              {s.restricted ? (
                title
              ) : s.type === MEMO ? (
                <Link
                  to="/memos/$memoId"
                  params={{ memoId: s.id }}
                  className="underline-offset-4 hover:underline"
                  dir="auto"
                >
                  {title}
                </Link>
              ) : s.type === ACTION_ITEM ? (
                <Link
                  to="/actions/$actionId"
                  params={{ actionId: s.id }}
                  className="underline-offset-4 hover:underline"
                  dir="auto"
                >
                  {title}
                </Link>
              ) : (
                <span dir="auto">{title}</span>
              )}
            </span>
            <span className="text-xs text-muted-foreground">
              {s.restricted
                ? intl.formatMessage(tm.restrictedHint)
                : intl.formatMessage(mmv.referenceRound, {
                    reference: referenceOf(intl, task.subject.reference),
                    round: task.round,
                  })}
            </span>
          </div>
        )
      },
    },
    {
      id: 'type',
      header: intl.formatMessage(tm.colType),
      cell: ({ row }) => row.original.subject.typeName ?? '',
    },
    {
      id: 'assignee',
      phone: { line: 1 },
      phoneLabel: true,
      header: intl.formatMessage(tm.colAssignee),
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className={row.original.assignee ? undefined : 'text-muted-foreground italic'}>
            {row.original.assignee?.name ?? intl.formatMessage(tm.nobody)}
          </span>
          {row.original.blocked ? <Badge tone="warn">{intl.formatMessage(tm[row.original.blocked])}</Badge> : null}
        </span>
      ),
    },
    {
      id: 'since',
      phone: 'hidden',
      header: intl.formatMessage(tm.colSince),
      cell: ({ row }) => intl.formatDate(row.original.createdAt, { dateStyle: 'medium' }),
    },
    {
      id: 'due',
      // A line of its own: beside the title a long date left it no room (feature updates, item 21).
      phone: { line: 2 },
      header: intl.formatMessage(tm.colDue),
      cell: ({ row }) =>
        row.original.dueAt ? (
          <Badge tone={dueTone(row.original.dueAt)} className="whitespace-nowrap">
            {dueLabel(intl, row.original.dueAt)}
          </Badge>
        ) : (
          <span className="text-muted-foreground">{intl.formatMessage(tm.noDue)}</span>
        ),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(tm.colActions)}</span>,
      cell: ({ row }) => (
        <RowMenu
          name={referenceOf(intl, row.original.subject.reference)}
          actions={[
            {
              label: intl.formatMessage(tm.reassign),
              onSelect: () => {
                setReassigning(row.original)
              },
            },
            {
              label: intl.formatMessage(tm.release),
              hint: intl.formatMessage(tm.releaseHint),
              onSelect: () => {
                setReleasing(row.original)
              },
            },
          ]}
        />
      ),
    },
  ]

  const tabs: { value: OpenTasksTab; label: string; count?: number | undefined }[] = [
    { value: 'OPEN', label: intl.formatMessage(tm.tabOpen), count: first?.total ?? undefined },
    { value: 'BLOCKED', label: intl.formatMessage(tm.tabBlocked), count: first?.blocked ?? undefined },
    { value: 'OVERDUE', label: intl.formatMessage(tm.tabOverdue), count: first?.overdue ?? undefined },
  ]

  return (
    <section aria-labelledby="workflow-tasks-title">
      <PageHeader
        title={<span id="workflow-tasks-title">{intl.formatMessage(tm.title)}</span>}
        description={intl.formatMessage(tm.lead)}
        actions={
          <Button variant="outline" render={<Link to="/admin/workflow/substitutions" />}>
            {intl.formatMessage(tm.substitutions)}
          </Button>
        }
      />
      <AdminList
        tabs={{
          label: intl.formatMessage(tm.tabs),
          items: tabs,
          value: tab,
          onValueChange: (value) => {
            setTab(value as OpenTasksTab)
          },
        }}
        filter={{
          label: intl.formatMessage(tm.search),
          placeholder: intl.formatMessage(tm.searchPlaceholder),
          value: words,
          onValueChange: setWords,
        }}
        filters={[
          {
            id: 'type',
            label: intl.formatMessage(tm.typeFilter),
            kind: 'many',
            options: (types.data ?? []).map((t) => ({ value: t.id, label: t.name })),
            value: kinds,
            onChange: setKinds,
          },
          {
            id: 'due',
            label: intl.formatMessage(tm.colDue),
            kind: 'one',
            options: DUES.map((d) => ({ value: d, label: intl.formatMessage(tm[`due${d}`]) })),
            value: due ? [due] : [],
            onChange: (chosen) => {
              setDue(DUES.find((d) => d === chosen.at(-1)))
            },
          },
        ]}
        custom={[
          {
            id: 'approver',
            label: intl.formatMessage(tm.approverFilter),
            value: approver?.label,
            onClear: () => {
              setApprover(undefined)
            },
            className: 'w-80',
            render: (close) => (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${ids}-approver`} className="max-sm:sr-only">
                  {intl.formatMessage(tm.approverFilter)}
                </Label>
                <PeoplePicker
                  id={`${ids}-approver`}
                  kind="user"
                  value={approver}
                  onChange={(next) => {
                    setApprover(next)
                    close()
                  }}
                />
              </div>
            ),
          },
        ]}
        results={first?.matching ?? undefined}
        empty={{ title: intl.formatMessage(tm.emptyTitle), description: intl.formatMessage(tm.emptyLead) }}
        noMatch={{
          title: intl.formatMessage(tm.noMatch),
          description: intl.formatMessage(
            words || kinds.length > 0 || due
              ? tm.noMatchFilters
              : approver
                ? tm.noMatchApprover
                : tab === 'OVERDUE'
                  ? tm.noMatchOverdue
                  : tm.noMatchBlocked,
          ),
        }}
        caption={intl.formatMessage(tm.caption)}
        columns={columns}
        getRowId={(row) => row.taskId}
        rowState={(row) => (row.blocked ? 'muted' : undefined)}
        note={intl.formatMessage(tm.note)}
        {...list.table}
      />
      {reassigning ? (
        <ReassignDialog
          task={reassigning}
          onClose={() => {
            setReassigning(undefined)
          }}
          onDone={refresh}
        />
      ) : null}
      {releasing ? (
        <ReleaseDialog
          task={releasing}
          onClose={() => {
            setReleasing(undefined)
          }}
          onDone={refresh}
        />
      ) : null}
    </section>
  )
}

const RELEASE_REFUSALS = ['NOT_CLAIMED', 'TASK_NOT_OPEN', 'WRONG_STATE'] as const

/** Gives a claimed step back to everyone it was offered to; a step nobody claimed is refused in the dialog. */
function ReleaseDialog({
  task,
  onClose,
  onDone,
}: {
  task: AdminTaskResponse
  onClose: () => void
  onDone: () => Promise<unknown>
}) {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const [key] = useState(() => newIdempotencyKey())
  return (
    <FormDialog
      title={intl.formatMessage(tmv.releaseFor, { reference: referenceOf(intl, task.subject.reference) })}
      description={intl.formatMessage(tm.releaseLead)}
      submitLabel={intl.formatMessage(tm.releaseConfirm)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      problemMessage={(problem) => {
        const reason = isProblem(problem) ? problem.reason : undefined
        const known = RELEASE_REFUSALS.find((r) => r === reason)
        return known ? intl.formatMessage(tm[known]) : intl.formatMessage(mm.failed)
      }}
      onSubmit={async () => {
        await withStepUp(() =>
          releaseClaimedTask({
            path: { taskId: task.taskId },
            headers: { 'Idempotency-Key': key },
            throwOnError: true,
          }),
        )
        toast.show(intl.formatMessage(mm.done), 'success')
        await onDone()
        onClose()
      }}
      onClose={onClose}
    />
  )
}
