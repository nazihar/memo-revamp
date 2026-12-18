import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { LockKeyhole } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  listClassificationLevelsOptions,
  listForumMeetingsInfiniteOptions,
  listForumMembersOptions,
  listForumsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { searchDecisionRegister } from '@/api/generated/sdk.gen'
import type { ForumPolicyResponse, ForumResponse, MemberResponse } from '@/api/generated/types.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { meaningLabels } from '@/features/forum-types/labels'
import { ft } from '@/features/forum-types/messages'
import { quorumNotes, quorumSentence } from '@/features/forum-types/quorum-words'
import { papersOf, ruleOf } from '@/features/forum-types/settings'
import { OPEN } from '@/features/meetings/shared'
import { useTerms } from '@/features/terms/terms'
import { fm, fmr, fmt, fmv } from './messages'
import { attributeNames, formatDay, memberName, today } from './shared'
import { smv } from './submission-messages'

/**
 * "About this committee" (2026-12-15, the old Policy tab folded in): a side sheet (a tall bottom sheet on phones) in
 * four groups. People: the chair, the vice-chairs, the secretaries and the members in office, with a way to the list.
 * Where it sits: its type and what the type is for, its classification, the committee it reports to and those that
 * report to it. Its code: the code, the short name and its latest numbers. Its rules: the type's policy as short rows
 * (quorum, outcomes, member marks, terms, papers), led by where they come from. A dissolved committee says when and
 * why first. Administrators get Edit at its foot.
 */
export function AboutSheet({
  forum,
  policy,
  policyError,
  onRetry,
  onClose,
  onEdit,
  onMembers,
}: {
  forum: ForumResponse
  /** The policy today; undefined while it loads. */
  policy?: ForumPolicyResponse
  policyError?: unknown
  onRetry: () => void
  onClose: () => void
  onEdit?: () => void
  onMembers: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      side="end"
      title={intl.formatMessage(fmt.about, terms)}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {intl.formatMessage(fm.close)}
          </Button>
          {onEdit ? <Button onClick={onEdit}>{intl.formatMessage(fm.edit)}</Button> : null}
        </>
      }
    >
      <div className="flex flex-col gap-6">
        {forum.status === 'DISSOLVED' && forum.dissolvedOn ? (
          <div role="note" className="flex flex-col gap-1 rounded-lg border bg-muted px-3.5 py-3 text-sm">
            <strong className="font-semibold">
              {intl.formatMessage(fmv.dissolvedOn, { date: formatDay(intl, forum.dissolvedOn) })}
            </strong>
            {forum.dissolvedReason ? <span dir="auto">{forum.dissolvedReason}</span> : null}
            <span className="text-muted-foreground">{intl.formatMessage(fm.stillReadable)}</span>
          </div>
        ) : null}
        <People forum={forum} onMembers={onMembers} />
        <Where forum={forum} policy={policy} />
        <Code forum={forum} />
        {policy ? (
          <Rules policy={policy} />
        ) : policyError ? (
          <ErrorState error={policyError} onRetry={onRetry} />
        ) : (
          <LoadingState rows={3} />
        )}
      </div>
    </Dialog>
  )
}

function Group({ id, title, lead, children }: { id: string; title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={`about-${id}`} className="flex flex-col">
      <h3 id={`about-${id}`} className="mb-1.5 text-sm font-semibold">
        {title}
      </h3>
      {lead}
      <dl className="border-b">{children}</dl>
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 border-t py-2.5 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col items-start gap-1 text-sm">{children}</dd>
    </div>
  )
}

const LINK = 'underline decoration-border-strong underline-offset-4 hover:decoration-foreground'

/** "Abdul Kader · Managing Director" for a position seat; the person's name otherwise. */
function holder(intl: ReturnType<typeof useIntl>, m: MemberResponse): string {
  if (m.kind === 'POSITION' && m.person) {
    return intl.formatMessage(fmv.holderPost, { name: m.person.name, post: memberName(intl, m) })
  }
  return memberName(intl, m)
}

function People({ forum, onMembers }: { forum: ForumResponse; onMembers: () => void }) {
  const intl = useIntl()
  const members = useQuery(listForumMembersOptions({ path: { forumId: forum.id }, query: { on: today() } }))
  const rows = members.data ?? []
  const chairs = rows.filter((m) => m.role === 'CHAIR')
  const vices = rows.filter((m) => m.role === 'VICE_CHAIR')
  const secretaries = forum.secretaries.map((s) => s.name)
  const none = intl.formatMessage(fm.nobodyYet)
  const names = (list: MemberResponse[]) =>
    list.length ? list.map((m) => <span key={m.id}>{holder(intl, m)}</span>) : <span>{none}</span>
  return (
    <Group id="people" title={intl.formatMessage(fm.aboutPeople)}>
      <Row label={intl.formatMessage(fm.chair)}>
        {members.isPending ? <Skeleton className="h-4 w-40" /> : names(chairs)}
      </Row>
      {vices.length ? (
        <Row label={intl.formatMessage(fmv.viceChairs, { count: vices.length })}>{names(vices)}</Row>
      ) : null}
      <Row label={intl.formatMessage(fmv.secretaryLabel, { count: Math.max(1, secretaries.length) })}>
        {secretaries.length ? secretaries.map((n) => <span key={n}>{n}</span>) : <span>{none}</span>}
      </Row>
      <Row label={intl.formatMessage(fm.inOfficeLabel)}>
        {members.data ? (
          <span>
            {intl.formatMessage(fmv.inOfficeCount, {
              count: rows.length,
              voting: rows.filter((m) => m.voting).length,
            })}
          </span>
        ) : null}
        <button type="button" onClick={onMembers} className={`text-start touch:min-h-11 ${LINK}`}>
          {intl.formatMessage(fm.seeMembers)}
        </button>
      </Row>
    </Group>
  )
}

function Where({ forum, policy }: { forum: ForumResponse; policy?: ForumPolicyResponse }) {
  const intl = useIntl()
  const levels = useQuery(listClassificationLevelsOptions())
  const forums = useQuery(listForumsOptions())
  const classificationId = forum.classificationId ?? policy?.defaultClassificationId
  const classification = levels.data?.find((l) => l.id === classificationId)?.name
  const children = (forums.data ?? []).filter((f) => f.parentId === forum.id && f.status === 'ACTIVE')
  const link = (id: string, name: string, code?: string) => (
    <Link key={id} to="/committees/$forumId" params={{ forumId: id }} className={LINK}>
      {code ? intl.formatMessage(fmv.nameWithCode, { name, code }) : name}
    </Link>
  )
  return (
    <Group id="where" title={intl.formatMessage(fm.aboutWhere)}>
      <Row label={intl.formatMessage(fm.aboutType)}>
        <span>{forum.typeName}</span>
        {policy?.description ? (
          <span dir="auto" className="text-muted-foreground">
            {policy.description}
          </span>
        ) : null}
      </Row>
      {classification ? (
        <Row label={intl.formatMessage(fm.classification)}>
          <Badge tone="neutral">
            <LockKeyhole aria-hidden="true" />
            {classification}
          </Badge>
        </Row>
      ) : null}
      <Row label={intl.formatMessage(fm.reportsTo)}>
        {forum.parentId && forum.parentName ? (
          link(forum.parentId, forum.parentName, forums.data?.find((f) => f.id === forum.parentId)?.code)
        ) : (
          <span>{intl.formatMessage(fm.reportsToNone)}</span>
        )}
      </Row>
      {children.length ? (
        <Row label={intl.formatMessage(fm.reportingToIt)}>{children.map((c) => link(c.id, c.name, c.code))}</Row>
      ) : null}
    </Group>
  )
}

/** The code, the short name and the latest numbers it gave: the latest resolution the viewer may see, the next meeting. */
function Code({ forum }: { forum: ForumResponse }) {
  const intl = useIntl()
  const latest = useQuery({
    queryKey: ['forumLatestResolution', forum.id],
    queryFn: async ({ signal }) => {
      const { data } = await searchDecisionRegister({
        body: { forumIds: [forum.id], resolutionsOnly: true, sort: 'NEWEST', limit: 1 },
        signal,
        throwOnError: true,
      })
      return data.rows[0]?.resolutionNumber ?? null
    },
    // Invitees and observers have no register: the line is left out.
    retry: false,
    staleTime: 60_000,
  })
  const page = { path: { forumId: forum.id }, query: { status: OPEN } }
  const meetings = useInfiniteQuery({
    ...listForumMeetingsInfiniteOptions(page),
    initialPageParam: page,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })
  const next = meetings.data?.pages.flatMap((p) => p.items).find((m) => m.status !== 'DRAFT' && m.label)
  const mono = 'font-mono text-[0.8125rem]'
  return (
    <Group id="code" title={intl.formatMessage(fm.aboutCode)}>
      <Row label={intl.formatMessage(fm.code)}>
        <span>
          {intl.formatMessage(fmv.codeLine, {
            code: forum.code,
            shortName: forum.shortName,
          })}
        </span>
      </Row>
      {latest.data || next?.label ? (
        <Row label={intl.formatMessage(fm.numbers)}>
          {latest.data ? (
            <span className={mono} dir="ltr">
              {intl.formatMessage(fmv.latestResolution, { number: latest.data })}
            </span>
          ) : null}
          {next?.label ? (
            <span className={mono} dir="ltr">
              {intl.formatMessage(fmv.nextMeetingLabel, { label: next.label })}
            </span>
          ) : null}
        </Row>
      ) : null}
    </Group>
  )
}

function Rules({ policy }: { policy: ForumPolicyResponse }) {
  const intl = useIntl()
  const terms = useTerms()
  const access = useMyAccess()
  const typeAdmin = holds(access.data, PERMISSION.forumTypesManage) || holds(access.data, PERMISSION.forumTypesApprove)
  const rule = ruleOf(policy.quorum)
  const t = policy.termPolicy
  const papers = papersOf(policy.submissionPolicy)
  return (
    <Group
      id="rules"
      title={intl.formatMessage(fm.aboutRules)}
      lead={
        <p className="mb-2.5 flex flex-wrap gap-x-1 text-sm text-muted-foreground">
          <span>
            {intl.formatMessage(fmr.rulesFrom, {
              ...terms,
              type: policy.typeName,
              version: intl.formatNumber(policy.version),
            })}
          </span>
          {typeAdmin ? (
            <Link to="/admin/committee-types/$typeId" params={{ typeId: policy.typeId }} className={LINK}>
              {intl.formatMessage(fmt.policyLink, terms)}
            </Link>
          ) : null}
        </p>
      }
    >
      <Row label={intl.formatMessage(ft.tabQuorum)}>
        <span>{quorumSentence(intl, rule, attributeNames(policy))}</span>
        <ul className="list-disc ps-4 text-muted-foreground">
          {quorumNotes(intl, rule).map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </Row>
      <Row label={intl.formatMessage(ft.tabOutcomes)}>
        <ul className="flex flex-col gap-1.5">
          {policy.outcomes
            .flatMap((o) => (o.kind ? [{ ...o, kind: o.kind }] : []))
            .map((o) => {
              const meaning = intl.formatMessage(meaningLabels[o.kind], terms)
              const label = o.label ?? meaning
              return (
                <li key={o.kind} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span dir="auto">{label}</span>
                  {label !== meaning ? (
                    <span className="text-muted-foreground">{intl.formatMessage(fmv.countsAs, { meaning })}</span>
                  ) : null}
                  {o.resolution ? <Badge tone="neutral">{intl.formatMessage(fm.numbered)}</Badge> : null}
                </li>
              )
            })}
        </ul>
      </Row>
      {policy.memberAttributes.length ? (
        <Row label={intl.formatMessage(fm.marks)}>
          <span>{intl.formatList(policy.memberAttributes.map((a) => a.label))}</span>
          <span className="text-muted-foreground">{intl.formatMessage(fm.marksHint)}</span>
        </Row>
      ) : null}
      <Row label={intl.formatMessage(ft.tabTerms)}>
        <span>
          {t.termMonths
            ? intl.formatMessage(fmv.termMonths, { months: t.termMonths })
            : intl.formatMessage(fm.noTermMonths)}
        </span>
        {t.maxTerms ? <span>{intl.formatMessage(fmv.maxTerms, { max: t.maxTerms })}</span> : null}
        {t.reminderDays?.length ? (
          <span>
            {intl.formatMessage(fmv.reminders, {
              days: intl.formatList(
                t.reminderDays.map((d) => intl.formatNumber(d)),
                { type: 'conjunction' },
              ),
            })}
          </span>
        ) : null}
      </Row>
      <Row label={intl.formatMessage(ft.papers)}>
        <span>
          {intl.formatMessage(smv.deadline, { days: papers.deadlineWorkingDays ?? 5, mode: papers.lateMode })}
        </span>
      </Row>
    </Group>
  )
}
