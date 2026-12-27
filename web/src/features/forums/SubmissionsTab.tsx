import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { FileText } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useIntl } from 'react-intl'
import { listForumSubmissionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ForumPolicyResponse, ForumResponse } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { RowActions } from '@/components/page/RowActions'
import { EmptyState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Count } from '@/components/ui/count'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { openPapersOptions, paperTone, triageName, type Submission, type SubmissionStatus } from './papers'
import { pm } from './papers-messages'
import { sm, smt, smv } from './submission-messages'
import { actionsFor, ageInDays, triages, waitingTooLong, type TriageAction } from './submissions'
import { TriageDialog } from './TriageDialogs'

/** Between a tab's name and its count, so the tab's name reads "Waiting 2" (as the admin list's tabs). */
const SPACE = ' '

type Filter = 'waiting' | 'accepted' | 'deferred' | 'closed'
const FILTERS: Filter[] = ['waiting', 'accepted', 'deferred', 'closed']
const OF_FILTER: Record<Exclude<Filter, 'closed'>, SubmissionStatus> = {
  waiting: 'QUEUED',
  accepted: 'ACCEPTED',
  deferred: 'DEFERRED',
}
const CLOSED: SubmissionStatus[] = ['DECIDED', 'RETURNED', 'DECLINED', 'WITHDRAWN', 'REFERRED']

/**
 * The Papers tab (flow M1, design E02 §10; named Submissions until 2026-12-15): the committee's papers, oldest first, by Waiting, Accepted, Deferred
 * and Closed, with purpose, memo (or "Restricted"), sender, age, flags and status. Secretaries and administrators get a
 * Triage menu per open paper ("Triage ▾", a bottom sheet titled "Triage {reference}" on phones); the chair reads. On
 * phones each paper is a card (redesign E09 T4): the memo, the purpose, "From {name} · waiting {n} days" and the flags.
 */
export function SubmissionsTab({ forum, policy }: { forum: ForumResponse; policy?: ForumPolicyResponse }) {
  const intl = useIntl()
  const [filter, setFilter] = useState<Filter>('waiting')
  const [open, setOpen] = useState<{ action: TriageAction; submission: Submission }>()
  const openPapers = useQuery(openPapersOptions(forum.id))
  const closed = useQuery({
    ...listForumSubmissionsOptions({ path: { forumId: forum.id }, query: { status: CLOSED } }),
    enabled: filter === 'closed',
  })
  const canTriage = triages(forum)
  const phone = usePhone()
  const query = filter === 'closed' ? closed : openPapers
  const rows =
    filter === 'closed' ? (closed.data ?? []) : (openPapers.data ?? []).filter((s) => s.status === OF_FILTER[filter])
  const count = (f: Filter) =>
    f === 'closed' ? undefined : (openPapers.data ?? []).filter((s) => s.status === OF_FILTER[f]).length
  const labels: Record<Filter, string> = {
    waiting: intl.formatMessage(sm.waiting),
    accepted: intl.formatMessage(sm.accepted),
    deferred: intl.formatMessage(sm.deferred),
    closed: intl.formatMessage(sm.closed),
  }
  const empties: Record<Filter, string> = {
    waiting: intl.formatMessage(sm.emptyWaiting),
    accepted: intl.formatMessage(sm.emptyAccepted),
    deferred: intl.formatMessage(sm.emptyDeferred),
    closed: intl.formatMessage(sm.emptyClosed),
  }

  // Memoised: a cell function is a component to the table, so new functions would remount the row menus.
  const columns = useMemo(
    (): DataTableColumn<Submission>[] => [
      {
        id: 'purpose',
        phone: 'meta',
        header: intl.formatMessage(sm.colPurpose),
        cell: ({ row }) => intl.formatMessage(pm[row.original.purpose]),
      },
      {
        id: 'memo',
        phone: 'title',
        header: intl.formatMessage(sm.colMemo),
        cell: ({ row }) => <MemoCell submission={row.original} />,
      },
      {
        id: 'from',
        phone: { line: 1 },
        header: intl.formatMessage(sm.colFrom),
        cell: ({ row }) =>
          phone
            ? intl.formatMessage(smv.fromLine, { name: row.original.submittedBy.name })
            : row.original.submittedBy.name,
      },
      {
        id: 'waiting',
        phone: { line: 1 },
        header: intl.formatMessage(sm.colWaiting),
        cell: ({ row }) => {
          const days = ageInDays(row.original.submittedAt)
          return (
            <time
              dateTime={row.original.submittedAt}
              title={intl.formatDate(row.original.submittedAt, { dateStyle: 'medium' })}
            >
              {intl.formatMessage(phone ? smv.waitingLine : smv.age, { days })}
            </time>
          )
        },
      },
      {
        id: 'flags',
        phone: { line: 2 },
        header: intl.formatMessage(sm.colFlags),
        cell: ({ row }) => <Flags submission={row.original} />,
      },
      {
        id: 'status',
        phone: 'badge',
        header: intl.formatMessage(sm.colStatus),
        cell: ({ row }) => (
          <Badge tone={paperTone[row.original.status]}>{intl.formatMessage(pm[row.original.status])}</Badge>
        ),
      },
      {
        id: 'actions',
        phone: 'actions',
        header: () => <span className="sr-only">{intl.formatMessage(sm.colActions)}</span>,
        cell: ({ row }) => (
          <PaperActions
            submission={row.original}
            canTriage={canTriage}
            onAction={(action) => {
              setOpen({ action, submission: row.original })
            }}
          />
        ),
      },
    ],
    [intl, canTriage, phone],
  )

  return (
    <div className="flex flex-col gap-4">
      <Tabs
        value={filter}
        onValueChange={(next) => {
          const f = FILTERS.find((x) => x === next)
          if (f) setFilter(f)
        }}
        className="flex flex-col gap-4"
      >
        {/* Owner feedback 2026-12-19: pills on phones, and a count is the Count bubble after a space ("Waiting 2"). */}
        <TabsList look={phone ? 'pills' : 'segmented'} activateOnFocus={false} aria-label={intl.formatMessage(sm.show)}>
          {FILTERS.map((f) => {
            const n = count(f)
            return (
              <TabsTrigger key={f} value={f}>
                {labels[f]}
                {n ? SPACE : null}
                {n ? <Count>{intl.formatNumber(n)}</Count> : null}
              </TabsTrigger>
            )
          })}
        </TabsList>
        <TabsContent value={filter}>
          <DataTable
            caption={intl.formatMessage(smv.caption, { name: forum.name })}
            columns={columns}
            rows={rows}
            getRowId={(row) => row.id}
            state={query.isPending ? 'loading' : query.isError ? 'error' : 'ready'}
            error={{ error: query.error, onRetry: () => void query.refetch() }}
            empty={<EmptyState icon={FileText} title={empties[filter]} />}
          />
        </TabsContent>
      </Tabs>
      {open ? (
        <TriageDialog
          action={open.action}
          submission={open.submission}
          policy={policy?.submissionPolicy}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      ) : null}
    </div>
  )
}

/** The memo's number and subject, linked to the memo; "Restricted" when the reader is not cleared for it. */
function MemoCell({ submission }: { submission: Submission }) {
  const intl = useIntl()
  const memo = submission.memo
  // The paper's page: a click on the row's background opens it too (openRow).
  return (
    <Link
      to="/committees/$forumId/submissions/$submissionId"
      params={{ forumId: submission.forumId, submissionId: submission.id }}
      className="flex flex-col underline-offset-4 hover:underline"
    >
      {memo ? (
        <>
          {memo.reference ? (
            <span dir="ltr" className="w-fit font-medium">
              {memo.reference}
            </span>
          ) : null}
          <span dir="auto">{memo.subject}</span>
        </>
      ) : (
        <>
          <span className="font-medium">{intl.formatMessage(pm.restricted)}</span>
          <span className="text-xs text-muted-foreground">{intl.formatMessage(pm.restrictedHint)}</span>
        </>
      )}
    </Link>
  )
}

/** "Waiting too long" (the secretaries were reminded), "For information only" (the memo did not wait), "Sent again". */
function Flags({ submission }: { submission: Submission }) {
  const intl = useIntl()
  const flags = [
    waitingTooLong(submission) ? (
      <Badge key="long" tone="warn">
        <span
          title={intl.formatMessage(smv.remindedAt, {
            date: intl.formatDate(submission.remindedAt ?? undefined, { dateStyle: 'medium' }),
          })}
        >
          {intl.formatMessage(sm.waitingLong)}
        </span>
      </Badge>
    ) : null,
    submission.waits ? null : (
      <Badge key="info" tone="muted">
        {intl.formatMessage(submission.sentBy ? sm.forDiscussion : sm.forInformation)}
      </Badge>
    ),
    submission.previousId ? (
      <Badge key="again" tone="neutral">
        {intl.formatMessage(sm.resubmitted)}
      </Badge>
    ) : null,
  ].filter(Boolean)
  return flags.length ? <span className="flex flex-wrap gap-1">{flags}</span> : null
}

/**
 * The Triage menu (flow M1) for those who triage: "Triage ▾" named "Triage {reference}", a menu on desktop and a bottom
 * sheet on phones (redesign E09 T4); otherwise a link to the paper. Either is the row's one outline button at its end
 * (owner feedback 2026-12-19), and Decline, which ends the paper, is the menu's last item, in red.
 */
function PaperActions({
  submission,
  canTriage,
  onAction,
}: {
  submission: Submission
  canTriage: boolean
  onAction: (action: TriageAction) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const navigate = useNavigate()
  const actions = canTriage ? actionsFor(submission) : []
  const params = { forumId: submission.forumId, submissionId: submission.id }
  if (actions.length === 0) {
    return (
      <RowActions>
        <Button
          variant="outline"
          size="sm"
          render={<Link to="/committees/$forumId/submissions/$submissionId" params={params} />}
        >
          {intl.formatMessage(sm.openPaper)}
        </Button>
      </RowActions>
    )
  }
  const labels: Record<TriageAction, string> = {
    accept: intl.formatMessage(sm.accept),
    defer: intl.formatMessage(sm.defer),
    return: intl.formatMessage(sm.returnIt),
    decline: intl.formatMessage(sm.decline),
    refer: intl.formatMessage(smt.refer, terms),
    cover: intl.formatMessage(sm.coverSheet),
  }
  const item = (action: TriageAction) => (
    <ResponsiveMenuItem
      key={action}
      destructive={action === 'decline'}
      onSelect={() => {
        onAction(action)
      }}
    >
      {labels[action]}
    </ResponsiveMenuItem>
  )
  return (
    <RowActions>
      <ResponsiveMenu
        text={intl.formatMessage(sm.triage)}
        label={intl.formatMessage(smv.triageFor, { memo: triageName(intl, submission) })}
      >
        {actions.filter((a) => a !== 'decline').map(item)}
        <ResponsiveMenuSeparator />
        <ResponsiveMenuItem
          onSelect={() => {
            void navigate({ to: '/committees/$forumId/submissions/$submissionId', params })
          }}
        >
          {intl.formatMessage(sm.openPaper)}
        </ResponsiveMenuItem>
        {actions.includes('decline') ? (
          <>
            <ResponsiveMenuSeparator />
            {item('decline')}
          </>
        ) : null}
      </ResponsiveMenu>
    </RowActions>
  )
}
