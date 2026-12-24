import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  countUsersOptions,
  getMailLogOptions,
  listAllMemoTypesOptions,
  listDoaVersionsOptions,
  listForumTypesOptions,
  listImportBatchesOptions,
  listOpenTasksOptions,
  listWorkflowDefinitionsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { ImportBatchSummary } from '@/api/generated/types.gen'
import { adminItems, adminSections, navigation, sectionLabels } from '@/app/navigation'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { useMyAccess } from '@/features/access/access'
import { useSession, viewerOf } from '@/features/auth/session'
import { useTerms } from '@/features/terms/terms'
import { entrySentences, om, omv } from './overview-messages'

/** Between an entry's name, its chip and its sentence, so a screen reader reads "Users 1 locked Invite people…". */
const SPACE = ' '

/** An import that has not ended still needs someone to finish, stop or close it. */
const ENDED: readonly ImportBatchSummary['state'][] = ['COMPLETED', 'CLOSED', 'ABANDONED']
/** How many batches the overview reads to count those in progress (an organisation runs a few at a time). */
const IMPORTS_READ = 50

interface WaitingLine {
  key: string
  text: string
  link: (children: ReactNode, className: string) => ReactNode
}

type CountMessage = typeof omv.badgeLocked

/**
 * What is waiting for the viewer (design §4.1): tasks waiting for reassignment (X1), versions in review that someone
 * else submitted (read from the four version lists), failed emails (E07-c), locked accounts (E07-d) and imports in
 * progress. Each read runs only for a viewer who may open its page; one that fails leaves its line out.
 */
function useWaiting() {
  const intl = useIntl()
  const session = useSession()
  const signedIn = session.data?.state === 'AUTHENTICATED'
  const me = session.data?.user?.id
  const access = useMyAccess(signedIn)
  const may = (permission: string) => access.data?.permissions.some((p) => p.key === permission) ?? false

  const tasks = useQuery({ ...listOpenTasksOptions({ query: { limit: 1 } }), enabled: may('workflow.tasks.reassign') })
  const memoTypes = useQuery({ ...listAllMemoTypesOptions(), enabled: may('memo.types.approve') })
  const workflows = useQuery({ ...listWorkflowDefinitionsOptions(), enabled: may('workflow.definitions.approve') })
  const doa = useQuery({ ...listDoaVersionsOptions(), enabled: may('workflow.doa.approve') })
  const forumTypes = useQuery({ ...listForumTypesOptions(), enabled: may('forum.types.approve') })
  const mail = useQuery({
    ...getMailLogOptions({ query: { status: 'FAILED', limit: 1 } }),
    enabled: may('notification.settings.manage'),
  })
  const users = useQuery({ ...countUsersOptions(), enabled: may('identity.users.manage') })
  const imports = useQuery({
    ...listImportBatchesOptions({ query: { limit: IMPORTS_READ } }),
    enabled: may('memo.import'),
  })

  // Four eyes: a version the viewer submitted is someone else's to review.
  const othersReview = (submitter?: { id?: string | null } | null) => !submitter?.id || submitter.id !== me
  const reviews = {
    memoTypes: (memoTypes.data ?? []).filter(
      (t) => t.pending?.state === 'IN_REVIEW' && othersReview(t.pending.submittedBy),
    ),
    workflows: (workflows.data ?? []).filter(
      (w) => w.openVersion?.state === 'IN_REVIEW' && othersReview(w.openVersion.submittedBy),
    ),
    doa: (doa.data ?? []).filter((v) => v.state === 'IN_REVIEW' && othersReview(v.submittedBy)),
    forumTypes: (forumTypes.data ?? []).filter(
      (t) => t.openState === 'IN_REVIEW' && t.openVersion != null && othersReview(t.openSubmittedBy),
    ),
  }
  const counts = {
    blocked: tasks.data?.blocked ?? 0,
    failed: mail.data?.total ?? 0,
    locked: users.data?.locked ?? 0,
    imports: (imports.data?.batches ?? []).filter((b) => !ENDED.includes(b.state)).length,
  }
  const doaLabel = navigation.find((i) => i.id === 'doa')?.label

  const lines: WaitingLine[] = []
  if (counts.blocked > 0) {
    lines.push({
      key: 'blocked',
      text: intl.formatMessage(omv.blocked, { count: counts.blocked }),
      link: (children, className) => (
        <Link to="/admin/workflow/tasks" className={className}>
          {children}
        </Link>
      ),
    })
  }
  for (const t of reviews.memoTypes) {
    const number = t.pending?.number ?? 0
    lines.push({
      key: `memoType-${t.id}`,
      text: intl.formatMessage(omv.review, { name: t.name, number }),
      link: (children, className) => (
        <Link
          to="/admin/memo-types/$typeId"
          params={{ typeId: t.id }}
          search={{ version: number }}
          className={className}
        >
          {children}
        </Link>
      ),
    })
  }
  for (const w of reviews.workflows) {
    const number = w.openVersion?.number ?? 0
    lines.push({
      key: `workflow-${w.key}`,
      text: intl.formatMessage(omv.review, { name: w.name, number }),
      link: (children, className) => (
        <Link to="/admin/workflows/$key" params={{ key: w.key }} search={{ version: number }} className={className}>
          {children}
        </Link>
      ),
    })
  }
  for (const v of reviews.doa) {
    lines.push({
      key: `doa-${String(v.number)}`,
      text: intl.formatMessage(omv.review, { name: doaLabel ? intl.formatMessage(doaLabel) : '', number: v.number }),
      link: (children, className) => (
        <Link to="/admin/workflow/doa" search={{ version: v.number }} className={className}>
          {children}
        </Link>
      ),
    })
  }
  for (const t of reviews.forumTypes) {
    const number = t.openVersion ?? 0
    lines.push({
      key: `forumType-${t.id}`,
      text: intl.formatMessage(omv.review, { name: t.name, number }),
      link: (children, className) => (
        <Link
          to="/admin/committee-types/$typeId"
          params={{ typeId: t.id }}
          search={{ version: number }}
          className={className}
        >
          {children}
        </Link>
      ),
    })
  }
  const plain = (
    key: string,
    count: number,
    message: CountMessage,
    to: '/admin/email' | '/admin/users' | '/admin/imports',
  ) => {
    if (count <= 0) return
    lines.push({
      key,
      text: intl.formatMessage(message, { count }),
      link: (children, className) => (
        <Link to={to} className={className}>
          {children}
        </Link>
      ),
    })
  }
  plain('failed', counts.failed, omv.failedEmails, '/admin/email')
  plain('locked', counts.locked, omv.locked, '/admin/users')
  plain('imports', counts.imports, omv.imports, '/admin/imports')

  // Each entry's chip: the same counts, on the page that settles them.
  const badges: Record<string, string> = {}
  const badge = (id: string, count: number, message: CountMessage) => {
    if (count > 0) badges[id] = intl.formatMessage(message, { count })
  }
  badge('users', counts.locked, omv.badgeLocked)
  badge('memoTypes', reviews.memoTypes.length, omv.badgeReview)
  badge('workflows', reviews.workflows.length, omv.badgeReview)
  badge('doa', reviews.doa.length, omv.badgeReview)
  badge('forumTypes', reviews.forumTypes.length, omv.badgeReview)
  badge('workflowTasks', counts.blocked, omv.badgeWaiting)
  badge('email', counts.failed, omv.badgeFailed)
  badge('imports', counts.imports, omv.badgeImports)

  // "Nothing is waiting" only once every read the viewer may make has answered.
  const reads = [tasks, memoTypes, workflows, doa, forumTypes, mail, users, imports]
  const settled = access.isSuccess && reads.every((q) => !q.isLoading)
  return { lines, badges, settled }
}

/**
 * `/admin` (redesign E07 T3, design §4.1, the AdminOverview boards): "Waiting for you" first, with only the lines
 * that have a count; then every administration page the viewer may open, grouped by `adminSections` (D1, D2), each
 * with its sentence and, where something waits on it, a chip.
 */
export function AdminHomePage() {
  const intl = useIntl()
  const session = useSession()
  const terms = useTerms()
  const access = useMyAccess(session.data?.state === 'AUTHENTICATED')
  const items = adminItems(viewerOf(session.data, access.data))
  const waiting = useWaiting()
  const byId = new Map(items.map((i) => [i.id, i]))
  const groups = adminSections
    .filter((s) => s.id !== 'overview')
    .map((s) => ({ id: s.id, items: s.pages.flatMap((id) => byId.get(id) ?? []) }))
    .filter((g) => g.items.length > 0)

  return (
    <section aria-labelledby="admin-title" className="flex flex-col gap-5">
      <PageHeader
        className="mb-0"
        title={<span id="admin-title">{intl.formatMessage(om.title)}</span>}
        description={intl.formatMessage(om.lead)}
      />
      {waiting.lines.length > 0 ? (
        <section
          aria-labelledby="admin-waiting"
          className="flex flex-col gap-2 rounded-lg border border-status-warn-border bg-status-warn-bg px-4 py-3"
        >
          <h2 id="admin-waiting" className="text-base font-semibold text-status-warn-fg">
            {intl.formatMessage(om.waitingTitle)}
          </h2>
          <ul className="flex flex-col gap-1.5">
            {waiting.lines.map((line) => (
              <li key={line.key}>
                {line.link(
                  <>
                    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-status-warn-fg" />
                    <span className="flex-1">{line.text}</span>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
                    />
                  </>,
                  'flex min-h-8 items-center gap-2 rounded-sm text-sm text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring touch:min-h-11',
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : waiting.settled ? (
        <section aria-labelledby="admin-waiting" className="rounded-lg border bg-card px-4 py-3">
          <h2 id="admin-waiting" className="text-base font-semibold">
            {intl.formatMessage(om.waitingTitle)}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{intl.formatMessage(om.nothingWaiting)}</p>
        </section>
      ) : null}
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {groups.map((group) => {
          const Icon = group.items[0]?.icon
          const headingId = `admin-section-${group.id}`
          const name = intl.formatMessage(sectionLabels[group.id], terms)
          const only = group.items.length === 1 ? group.items[0] : undefined
          const named = only !== undefined && intl.formatMessage(only.label, terms) === name
          return (
            <section
              key={group.id}
              aria-labelledby={headingId}
              className="flex flex-col rounded-lg border bg-card p-2 text-card-foreground"
            >
              {/* A card with one page of its own name (Committee types) is that page's link, not the name twice. */}
              <h2
                id={headingId}
                className={named ? 'sr-only' : 'flex items-center gap-2 px-2.5 pt-2 pb-1.5 text-base font-semibold'}
              >
                {Icon && !named ? <Icon aria-hidden="true" className="size-4 text-muted-foreground" /> : null}
                {name}
              </h2>
              <ul className="flex flex-col">
                {group.items.map((item) => {
                  const sentence = entrySentences[item.id]
                  const chip = waiting.badges[item.id]
                  return (
                    <li key={item.id}>
                      <Link
                        to={item.to}
                        className="flex min-h-13 items-center gap-2.5 rounded-md py-2 ps-3 pe-2.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        {named && Icon ? (
                          <Icon aria-hidden="true" className="size-4 shrink-0 self-start text-muted-foreground" />
                        ) : null}
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className={named ? 'text-base font-semibold' : 'font-medium'}>
                              {intl.formatMessage(item.label, terms)}
                            </span>
                            {chip ? SPACE : null}
                            {chip ? <Badge tone="warn">{chip}</Badge> : null}
                          </span>
                          {sentence ? SPACE : null}
                          {sentence ? (
                            <span className="text-xs text-muted-foreground">{intl.formatMessage(sentence, terms)}</span>
                          ) : null}
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                        />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(om.footer)}</p>
    </section>
  )
}
