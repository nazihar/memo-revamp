import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Ban, CircleCheck, Download, EyeOff, FileCheck2, Gavel } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getResolutionOptions,
  listResolutionExtractsOptions,
  listResolutionExtractsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { issueResolutionExtract } from '@/api/generated/sdk.gen'
import type { ResolutionExtractResponse, ResolutionResponse } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { BackLink } from '@/components/page/BackLink'
import { StateBanner } from '@/components/page/StateBanner'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormDialog } from '@/components/ui/form-dialog'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { OpenInRegisterButton } from '@/features/decision-register/links'
import { CardFrame } from '@/features/memo/aside/state-card'
import { sgv } from '@/features/signatures/messages'
import { ExtractSignatures } from '@/features/signatures/SignaturesCard'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { rsm, rsmv } from './messages'
import { PageTitle } from '@/components/page/PageHeader'

/** How often an extract being made is asked about. */
export const EXTRACT_POLL_MS = 2_000

const day = (intl: IntlShape, at: string) => intl.formatDate(at, { dateStyle: 'medium' })
/** A local date (`YYYY-MM-DD`), as the reader's locale writes it. */
const date = (intl: IntlShape, d: string, style: 'medium' | 'long' = 'medium') =>
  intl.formatDate(`${d}T12:00:00Z`, { dateStyle: style, timeZone: 'UTC' })

/**
 * `/resolutions/$resolutionId` (flow AC2; 2026-12-17 the Resolution board, in the kit of the paper and the meeting): the
 * item's title with In force or Void, and under it the number, the committee, the meeting and the item; "Issue a
 * certified extract" at the header's end for a secretary who may (in a bar at the foot on phones); a banner that says
 * where it stands (in force since it was numbered and what the minutes say, void and why, or the reader's interest); the
 * resolution as a card; the certified extracts (AC3) as a card of rows, each with Open; and beside them "About this
 * resolution" (with Open in the register) and "The memo". A reader recused from the item, or a reader of its memo only,
 * gets the outcome, number, text and conditions (the server leaves the rest out).
 */
export function ResolutionPage({ resolutionId }: { resolutionId: string }) {
  const intl = useIntl()
  const phone = usePhone()
  const resolution = useQuery(getResolutionOptions({ path: { resolutionId } }))
  const [issuing, setIssuing] = useState(false)
  const [issued, setIssued] = useState<string>()
  if (resolution.isPending) return <LoadingState />
  if (resolution.isError) {
    return pageStateFor(resolution.error, {
      onRetry: () => void resolution.refetch(),
      missing: {
        title: intl.formatMessage(rsm.missing),
        description: intl.formatMessage(rsm.missingHint),
        actions: <Button render={<Link to="/decisions" />}>{intl.formatMessage(rsm.goToDecisions)}</Button>,
      },
    })
  }
  const r = resolution.data
  const issue = r.mayIssueExtract ? (
    <Button
      size={phone ? 'room' : 'default'}
      className={phone ? 'flex-1' : undefined}
      onClick={() => {
        setIssuing(true)
      }}
    >
      {intl.formatMessage(rsm.issue)}
    </Button>
  ) : null
  return (
    <section aria-labelledby="resolution-title" className={cn('flex flex-col gap-5', phone && issue && 'pb-20')}>
      <Header resolution={r}>
        {!phone && issue ? (
          <div role="toolbar" aria-label={intl.formatMessage(rsm.actions)} className="flex shrink-0 flex-wrap gap-2">
            {issue}
          </div>
        ) : null}
      </Header>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex max-w-[780px] min-w-0 flex-[999_1_520px] flex-col gap-4">
          <Banner resolution={r} />
          <TheResolution resolution={r} />
          {r.full ? <Extracts resolution={r} issued={issued} /> : null}
        </div>
        {r.full ? (
          <aside
            aria-label={intl.formatMessage(rsm.aboutAside)}
            className="flex max-w-[360px] min-w-0 flex-[1_1_300px] flex-col gap-4 max-sm:max-w-none"
          >
            <About resolution={r} />
            {r.memo ? <TheMemo resolution={r} /> : null}
          </aside>
        ) : null}
      </div>

      {phone && issue ? (
        <div
          role="toolbar"
          aria-label={intl.formatMessage(rsm.actions)}
          // Fixed to the bottom like the paper's bar; index.css keeps what the browser scrolls to above it.
          data-slot="decision-bar"
          className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
        >
          {issue}
        </div>
      ) : null}

      {issuing ? (
        <IssueDialog
          resolution={r}
          onIssued={(id) => {
            setIssued(id)
            setIssuing(false)
          }}
          onClose={() => {
            setIssuing(false)
          }}
        />
      ) : null}
    </section>
  )
}

/** The item's title with the state, and under it the number, committee, meeting and item, as the paper's header. */
function Header({ resolution: r, children }: { resolution: ResolutionResponse; children?: ReactNode }) {
  const intl = useIntl()
  const meeting = r.meetingLabel ?? undefined
  const meta: ReactNode[] = [
    <span key="number" dir="ltr" className="font-mono text-text-2">
      {r.number}
    </span>,
    intl.formatMessage(rsmv.resolutionOf, { committee: r.forumName }),
    meeting
      ? intl.formatMessage(rsmv.meetingOn, { meeting, date: date(intl, r.meetingDate) })
      : date(intl, r.meetingDate),
    r.itemNumber ? intl.formatMessage(rsmv.itemNumber, { number: r.itemNumber }) : null,
  ].filter(Boolean)
  return (
    <div className="flex flex-col gap-2">
      {r.full ? (
        <BackLink to={`/meetings/${r.meetingId}`} className="mb-0 w-fit">
          {meeting ? intl.formatMessage(rsmv.backTo, { meeting }) : intl.formatMessage(rsm.backToMeeting)}
        </BackLink>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <PageTitle id="resolution-title" dir="auto">
              {r.itemTitle ?? intl.formatMessage(rsmv.numberTitle, { number: r.number })}
            </PageTitle>
            {r.state === 'IN_FORCE' ? (
              <Badge tone="ok" icon={CircleCheck}>
                {intl.formatMessage(rsm.inForce)}
              </Badge>
            ) : (
              <Badge tone="neutral" icon={Ban}>
                {intl.formatMessage(rsm.void)}
              </Badge>
            )}
          </div>
          {/* Each part carries its dot in front; the dot that starts a line is clipped, so none dangles at a line's end. */}
          <p className="overflow-hidden text-meta text-muted-foreground">
            <span className="-ms-5 flex flex-wrap gap-y-1">
              {meta.map((part, i) => (
                <span key={i} className="flex min-w-0">
                  <span aria-hidden="true" className="w-5 shrink-0 text-center before:content-['·']" />
                  <span className="min-w-0">{part}</span>
                </span>
              ))}
            </span>
          </p>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Where it stands: the reader's interest, void and why, or in force and what the minutes say. */
function Banner({ resolution: r }: { resolution: ResolutionResponse }) {
  const intl = useIntl()
  const label = intl.formatMessage(rsm.whereItStands)
  if (r.viewerRecused) {
    return (
      <StateBanner
        label={label}
        tone="info"
        icon={EyeOff}
        title={intl.formatMessage(rsm.recused)}
        lines={[intl.formatMessage(rsm.recusedLine)]}
      />
    )
  }
  if (r.state === 'VOID') {
    return (
      <StateBanner
        label={label}
        tone="neutral"
        icon={Ban}
        title={
          r.voidedAt
            ? intl.formatMessage(rsmv.voidSince, { date: day(intl, r.voidedAt) })
            : intl.formatMessage(rsm.void)
        }
        lines={[intl.formatMessage(rsm.voidLine)]}
      >
        {r.voidReason ? (
          <blockquote
            dir="auto"
            className="rounded-md border bg-card px-3.5 py-2.5 text-sm leading-[22px] whitespace-pre-line max-sm:px-3"
          >
            {r.voidReason}
          </blockquote>
        ) : null}
      </StateBanner>
    )
  }
  const minutes = !r.full
    ? []
    : [
        r.minutesApprovedAt
          ? intl.formatMessage(rsmv.minutesApprovedLine, { date: day(intl, r.minutesApprovedAt) })
          : intl.formatMessage(rsm.minutesPendingLine),
      ]
  return (
    <StateBanner
      label={label}
      tone="ok"
      icon={Gavel}
      title={intl.formatMessage(rsmv.inForceSince, { date: day(intl, r.numberedAt) })}
      lines={minutes}
    />
  )
}

/** The resolution itself: the outcome in capitals, the text, the conditions and how long it holds. */
function TheResolution({ resolution: r }: { resolution: ResolutionResponse }) {
  const intl = useIntl()
  return (
    <CardFrame
      id="resolution-card"
      title={intl.formatMessage(rsm.theResolution)}
      sub={intl.formatMessage(rsm.theResolutionLead)}
    >
      <div className="flex flex-col gap-3 text-base leading-[22px]">
        <p className="text-lg leading-[26px] font-semibold tracking-[0.02em]">
          {r.outcomeLabel.toLocaleUpperCase(intl.locale)}
        </p>
        {r.text ? (
          <p dir="auto" className="whitespace-pre-line">
            {r.text}
          </p>
        ) : null}
        {r.conditions.length ? (
          <div className="flex flex-col gap-1">
            <p className="font-medium">{intl.formatMessage(rsm.conditions)}</p>
            <ol className="flex list-decimal flex-col gap-0.5 ps-5.5">
              {r.conditions.map((c, i) => (
                <li key={i} dir="auto">
                  {c}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {r.validUntil ? <p>{intl.formatMessage(rsmv.validUntil, { date: date(intl, r.validUntil, 'long') })}</p> : null}
      </div>
    </CardFrame>
  )
}

/** A row of a side card: the term in a column, its value beside it. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[108px_1fr] gap-2.5 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

/** Its number, committee, meeting, item, when it was numbered and the minutes; Open in the register for its readers. */
function About({ resolution: r }: { resolution: ResolutionResponse }) {
  const intl = useIntl()
  return (
    <CardFrame
      id="resolution-about"
      title={intl.formatMessage(rsm.about)}
      end={<OpenInRegisterButton forumId={r.forumId} resolutionNumber={r.number} />}
    >
      <dl className="flex flex-col divide-y divide-border/60 text-sm">
        <Row label={intl.formatMessage(rsm.number)}>
          <span dir="ltr" className="font-mono text-meta">
            {r.number}
          </span>
        </Row>
        <Row label={intl.formatMessage(rsm.committee)}>
          <Link
            to="/committees/$forumId"
            params={{ forumId: r.forumId }}
            className="underline underline-offset-4 hover:decoration-2"
          >
            {r.forumName}
          </Link>
        </Row>
        <Row label={intl.formatMessage(rsm.meeting)}>
          <span className="flex flex-col">
            <Link
              to="/meetings/$meetingId"
              params={{ meetingId: r.meetingId }}
              className="w-fit underline underline-offset-4 hover:decoration-2"
            >
              {r.meetingLabel ?? intl.formatMessage(rsm.meeting)}
            </Link>
            <span className="text-xs text-muted-foreground">{date(intl, r.meetingDate)}</span>
          </span>
        </Row>
        {r.itemNumber ? (
          <Row label={intl.formatMessage(rsm.item)}>
            <span dir="auto">
              {r.itemTitle
                ? intl.formatMessage(rsmv.itemTitle, { number: r.itemNumber, title: r.itemTitle })
                : r.itemNumber}
            </span>
          </Row>
        ) : null}
        <Row label={intl.formatMessage(rsm.numbered)}>{day(intl, r.numberedAt)}</Row>
        <Row label={intl.formatMessage(rsm.minutes)}>
          {r.minutesApprovedAt
            ? intl.formatMessage(rsmv.minutesApproved, { date: day(intl, r.minutesApprovedAt) })
            : intl.formatMessage(rsm.minutesNotApproved)}
        </Row>
      </dl>
    </CardFrame>
  )
}

/** The memo the decision moved on: its number and when, with Open the memo. */
function TheMemo({ resolution: r }: { resolution: ResolutionResponse }) {
  const intl = useIntl()
  if (!r.memo) return null
  return (
    <CardFrame
      id="resolution-memo"
      title={intl.formatMessage(rsm.theMemo)}
      end={
        <Button variant="outline" size="sm" render={<Link to="/memos/$memoId" params={{ memoId: r.memo.id }} />}>
          {intl.formatMessage(rsm.openMemo)}
        </Button>
      }
    >
      <dl className="flex flex-col divide-y divide-border/60 text-sm">
        <Row label={intl.formatMessage(rsm.number)}>
          {r.memo.reference ? (
            <span dir="ltr" className="font-mono text-meta">
              {r.memo.reference}
            </span>
          ) : (
            intl.formatMessage(rsm.notNumbered)
          )}
        </Row>
        {r.releasedAt ? (
          <Row label={intl.formatMessage(rsm.movedOn)}>
            {intl.formatMessage(rsmv.movedOnValue, { date: day(intl, r.releasedAt) })}
          </Row>
        ) : null}
      </dl>
    </CardFrame>
  )
}

/**
 * The certified extracts (flow AC3): each with when, who issued it, what it says about the minutes, its pages and its
 * fingerprint, and Open once made; one being made or that failed says so in its row. Readers who may not see extracts
 * (members, 403) see nothing of them.
 */
function Extracts({ resolution: r, issued }: { resolution: ResolutionResponse; issued: string | undefined }) {
  const intl = useIntl()
  const openRef = useRef<HTMLAnchorElement>(null)
  const extracts = useQuery({
    ...listResolutionExtractsOptions({ path: { resolutionId: r.id } }),
    retry: false,
    refetchInterval: (q) => (q.state.data?.some((e) => e.state === 'PENDING') ? EXTRACT_POLL_MS : false),
  })
  const ready = extracts.data?.find((e) => e.id === issued && e.state === 'READY')

  // The extract just issued: once it is made, its Open takes the focus ("the PDF opens" from there).
  useEffect(() => {
    if (ready) openRef.current?.focus()
  }, [ready])

  if (extracts.isPending || (extracts.isError && !r.mayIssueExtract)) return null
  const list = extracts.data ?? []
  return (
    <CardFrame
      id="resolution-extracts"
      title={intl.formatMessage(rsm.extracts)}
      sub={intl.formatMessage(rsm.extractsLead)}
    >
      <p role="status" className="sr-only">
        {issued && !ready ? intl.formatMessage(rsm.issued) : ''}
      </p>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(rsm.extractsNone)}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/60">
          {list.map((e) => (
            <ExtractRow key={e.id} extract={e} resolution={r} {...(e.id === issued ? { openRef } : {})} />
          ))}
        </ul>
      )}
    </CardFrame>
  )
}

function ExtractRow({
  extract: e,
  resolution: r,
  openRef,
}: {
  extract: ResolutionExtractResponse
  resolution: ResolutionResponse
  openRef?: RefObject<HTMLAnchorElement | null>
}) {
  const intl = useIntl()
  const url = `/api/v1/resolutions/${r.id}/extracts/${e.id}/content`
  const time = intl.formatDate(e.issuedAt, { dateStyle: 'medium', timeStyle: 'short' })
  const approved = e.minutesApproved ? 'yes' : 'no'
  return (
    <li className="flex min-h-13 flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      <span
        aria-hidden="true"
        className="flex size-8.5 shrink-0 items-center justify-center rounded-md bg-muted text-text-2"
      >
        <FileCheck2 className="size-4" />
      </span>
      <span className="flex min-w-0 flex-[1_1_12rem] flex-col gap-px">
        <span className="text-sm font-medium">{intl.formatMessage(rsmv.extractTitle, { time })}</span>
        <span className="text-xs text-muted-foreground">
          {e.pages
            ? intl.formatMessage(rsmv.extractSubPages, { name: e.issuedBy.name, approved, pages: e.pages })
            : intl.formatMessage(rsmv.extractSub, { name: e.issuedBy.name, approved })}
        </span>
        {e.sha256 && e.state === 'READY' ? (
          <span className="font-mono text-xs leading-4 break-all text-muted-foreground" dir="ltr">
            {intl.formatMessage(rsmv.fingerprint, { hash: e.sha256 })}
          </span>
        ) : null}
        {e.state === 'FAILED' ? (
          <span role="alert" className="mt-1 text-meta text-status-danger-fg">
            {intl.formatMessage(e.error === 'CHANGED' ? rsm.changedExtract : rsm.failedExtract)}
          </span>
        ) : e.state === 'READY' ? null : (
          <span className="text-xs text-text-2">{intl.formatMessage(rsm.pending)}</span>
        )}
      </span>
      {e.state === 'READY' ? (
        <Button
          variant="outline"
          size="sm"
          className="max-sm:w-full"
          aria-label={intl.formatMessage(rsmv.extractOpen, { time })}
          render={<a ref={openRef} href={url} download />}
        >
          <Download aria-hidden="true" />
          {intl.formatMessage(rsm.open)}
        </Button>
      ) : null}
      {e.state === 'READY' ? (
        <ExtractSignatures
          kind="RESOLUTION_EXTRACT"
          subjectId={e.id}
          ready
          manager={r.mayIssueExtract}
          forumId={r.forumId}
          what={intl.formatMessage(sgv.extractWhat, { number: r.number })}
          title={intl.formatMessage(rsmv.extractTitle, { time })}
        />
      ) : null}
    </li>
  )
}

/** "Issue a certified extract": what it will say, then the secretary's authenticator (step-up). */
function IssueDialog({
  resolution: r,
  onIssued,
  onClose,
}: {
  resolution: ResolutionResponse
  onIssued: (id: string) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const path = { path: { resolutionId: r.id } }
  const issue = async (): Promise<string | undefined> => {
    const key = newIdempotencyKey()
    try {
      const result = await withStepUp(() =>
        issueResolutionExtract({ ...path, headers: { 'Idempotency-Key': key }, throwOnError: true }),
      )
      onIssued(result.data.id)
      await queryClient.invalidateQueries({ queryKey: listResolutionExtractsQueryKey(path) })
      return undefined
    } catch (problem) {
      if (problemType(problem) === PROBLEM.stepUpRequired) return intl.formatMessage(rsm.stepUpCancelled)
      if (!isProblem(problem)) return intl.formatMessage(rsm.failed)
      switch (problem.reason) {
        case 'NOT_SECRETARY':
        case 'RECUSED':
        case 'VOID':
        case 'NOT_RELEASED':
          return intl.formatMessage(rsm[problem.reason])
      }
      return intl.formatMessage(rsm.failed)
    }
  }
  return (
    <FormDialog
      title={intl.formatMessage(rsm.issueTitle)}
      description={intl.formatMessage(rsmv.certifyAs, { committee: r.forumName })}
      submitLabel={intl.formatMessage(rsm.issueSubmit)}
      cancelLabel={intl.formatMessage(rsm.cancel)}
      onSubmit={issue}
      onClose={onClose}
    >
      <p className="text-base">{intl.formatMessage(r.minutesApprovedAt ? rsm.issueApproved : rsm.issueNotApproved)}</p>
      <p className="text-base text-muted-foreground">{intl.formatMessage(rsm.issueWhat)}</p>
    </FormDialog>
  )
}
