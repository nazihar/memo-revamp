import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { FileDown } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useIntl } from 'react-intl'
import {
  getResolutionOptions,
  listResolutionExtractsOptions,
  listResolutionExtractsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { issueResolutionExtract } from '@/api/generated/sdk.gen'
import type { ResolutionExtractResponse, ResolutionResponse } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { BackLink } from '@/components/page/BackLink'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { InTheRegisterLink } from '@/features/decision-register/links'
import { FormDialog } from '@/components/ui/form-dialog'
import { newIdempotencyKey } from '@/lib/idempotency'
import { rsm, rsmv } from './messages'

/** How often an extract being made is asked about. */
export const EXTRACT_POLL_MS = 2_000

const day = (intl: ReturnType<typeof useIntl>, at: string) => intl.formatDate(at, { dateStyle: 'long' })
const date = (intl: ReturnType<typeof useIntl>, d: string) =>
  intl.formatDate(`${d}T12:00:00Z`, { dateStyle: 'long', timeZone: 'UTC' })

/**
 * `/resolutions/$resolutionId` (flow AC2): the number and whether it is in force, the committee, meeting, date and item,
 * the outcome in capitals, the text, conditions and validity, the memo and when it moved on, whether the minutes are
 * approved, and the certified extracts (AC3). A reader recused from the item, or a reader of its memo, gets the outcome,
 * number, text and conditions only (the server leaves the rest out). Laid out as the Resolution board (redesign E09
 * T11): one 760 px column, "Back to the meeting" above the title for readers of the meeting (the frame's one way back),
 * the facts as rows under hairlines, and the extracts as a bordered list.
 */
export function ResolutionPage({ resolutionId }: { resolutionId: string }) {
  const intl = useIntl()
  const resolution = useQuery(getResolutionOptions({ path: { resolutionId } }))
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
  const item = r.itemNumber
    ? r.itemTitle
      ? intl.formatMessage(rsmv.itemTitle, { number: r.itemNumber, title: r.itemTitle })
      : intl.formatMessage(rsmv.itemNumber, { number: r.itemNumber })
    : ''
  return (
    <section aria-labelledby="resolution-title" className="flex max-w-190 flex-col gap-3.5">
      {r.full ? (
        <BackLink to={`/meetings/${r.meetingId}`} className="mb-0 self-start">
          {intl.formatMessage(rsm.backToMeeting)}
        </BackLink>
      ) : null}
      <PageHeader
        className="mb-0"
        title={<span id="resolution-title">{intl.formatMessage(rsmv.numberTitle, { number: r.number })}</span>}
        status={
          <Badge tone={r.state === 'IN_FORCE' ? 'ok' : 'neutral'}>
            {intl.formatMessage(r.state === 'IN_FORCE' ? rsm.inForce : rsm.void)}
          </Badge>
        }
      />
      <p className="text-room">
        {intl.formatMessage(rsmv.meetingLine, {
          committee: r.forumName,
          meeting: r.meetingLabel ?? '',
          date: date(intl, r.meetingDate),
          item,
        })}
      </p>
      {r.viewerRecused ? <p className="text-[15px] font-medium">{intl.formatMessage(rsm.recused)}</p> : null}
      {r.state === 'VOID' && r.voidReason && r.voidedAt ? (
        <p role="status" className="rounded-md border px-3 py-2.5 text-sm">
          {intl.formatMessage(rsmv.voidedOn, { date: day(intl, r.voidedAt), reason: r.voidReason })}
        </p>
      ) : null}
      <p className="text-xl font-semibold tracking-[0.02em]">{r.outcomeLabel.toLocaleUpperCase(intl.locale)}</p>
      {r.text ? <p className="whitespace-pre-line text-[15px] leading-[22px]">{r.text}</p> : null}
      {r.conditions.length ? (
        <div className="flex flex-col gap-1 text-[15px]">
          <p className="font-medium">{intl.formatMessage(rsm.conditions)}</p>
          <ol className="flex list-decimal flex-col gap-0.5 ps-5.5">
            {r.conditions.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ol>
        </div>
      ) : null}
      {r.validUntil ? (
        <p className="text-[15px]">{intl.formatMessage(rsmv.validUntil, { date: date(intl, r.validUntil) })}</p>
      ) : null}
      <dl className="flex flex-col [&>div+div]:border-t [&>div+div]:border-hover">
        {r.memo ? (
          <div className="grid gap-1 py-2 sm:grid-cols-[140px_1fr] sm:gap-3">
            <dt className="text-sm text-muted-foreground">{intl.formatMessage(rsm.memo)}</dt>
            <dd className="text-[15px]">
              <Link to="/memos/$memoId" params={{ memoId: r.memo.id }} className="underline underline-offset-4">
                {r.releasedAt
                  ? intl.formatMessage(rsmv.memoMoved, {
                      reference: r.memo.reference ?? intl.formatMessage(rsm.memo),
                      date: day(intl, r.releasedAt),
                    })
                  : (r.memo.reference ?? intl.formatMessage(rsm.memo))}
              </Link>
            </dd>
          </div>
        ) : null}
        <div className="grid gap-1 py-2 sm:grid-cols-[140px_1fr] sm:gap-3">
          <dt className="text-sm text-muted-foreground">{intl.formatMessage(rsm.minutes)}</dt>
          <dd className="text-[15px]">
            {r.minutesApprovedAt
              ? intl.formatMessage(rsmv.minutesApproved, { date: day(intl, r.minutesApprovedAt) })
              : intl.formatMessage(rsm.minutesNotApproved)}
          </dd>
        </div>
      </dl>
      <InTheRegisterLink forumId={r.forumId} resolutionNumber={r.number} className={REGISTER_LINK} />
      <Extracts resolution={r} />
    </section>
  )
}

/** "In the register" under the facts, at the board's size. */
const REGISTER_LINK =
  'inline-flex min-h-8 w-fit items-center gap-1.5 text-sm underline underline-offset-4 touch:min-h-11 hover:decoration-2'

/**
 * The certified extracts (flow AC3): each with who issued it, when, what it says about the minutes and its
 * fingerprint, "Open the extract (PDF)" once made; "Issue a certified extract" for a secretary who may (with their
 * authenticator). Readers who may not see extracts (members, 403) see nothing of them.
 */
function Extracts({ resolution: r }: { resolution: ResolutionResponse }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const [issuing, setIssuing] = useState(false)
  const [issued, setIssued] = useState<string>()
  const openRef = useRef<HTMLAnchorElement>(null)
  const path = { path: { resolutionId: r.id } }
  const extracts = useQuery({
    ...listResolutionExtractsOptions(path),
    retry: false,
    refetchInterval: (q) => (q.state.data?.some((e) => e.state === 'PENDING') ? EXTRACT_POLL_MS : false),
  })
  const ready = extracts.data?.find((e) => e.id === issued && e.state === 'READY')

  // The extract just issued: once it is made, its link takes the focus ("the PDF opens" from there).
  useEffect(() => {
    if (ready) openRef.current?.focus()
  }, [ready])

  if (extracts.isPending || (extracts.isError && !r.mayIssueExtract)) return null
  const list = extracts.data ?? []

  const issue = async (): Promise<string | undefined> => {
    const key = newIdempotencyKey()
    try {
      const result = await withStepUp(() =>
        issueResolutionExtract({ ...path, headers: { 'Idempotency-Key': key }, throwOnError: true }),
      )
      setIssued(result.data.id)
      setIssuing(false)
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
    <section aria-labelledby="extracts-title" className="flex flex-col gap-2.5 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="extracts-title" className="text-base font-semibold">
          {intl.formatMessage(rsm.extracts)}
        </h2>
        {r.mayIssueExtract ? (
          <Button
            onClick={() => {
              setIssuing(true)
            }}
          >
            {intl.formatMessage(rsm.issue)}
          </Button>
        ) : null}
      </div>
      {issued && !ready ? (
        <p role="status" className="text-sm text-muted-foreground">
          {intl.formatMessage(rsm.issued)}
        </p>
      ) : null}
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(rsm.extractsNone)}</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border bg-card">
          {list.map((e) => (
            <ExtractRow key={e.id} extract={e} resolutionId={r.id} {...(e.id === issued ? { openRef } : {})} />
          ))}
        </ul>
      )}
      {issuing ? (
        <FormDialog
          large
          title={intl.formatMessage(rsm.issueTitle)}
          description={intl.formatMessage(rsmv.certifyAs, { committee: r.forumName })}
          submitLabel={intl.formatMessage(rsm.issueSubmit)}
          cancelLabel={intl.formatMessage(rsm.cancel)}
          onSubmit={issue}
          onClose={() => {
            setIssuing(false)
          }}
        >
          <p className="text-base">
            {intl.formatMessage(r.minutesApprovedAt ? rsm.issueApproved : rsm.issueNotApproved)}
          </p>
          <p className="text-base text-muted-foreground">{intl.formatMessage(rsm.issueWhat)}</p>
        </FormDialog>
      ) : null}
    </section>
  )
}

function ExtractRow({
  extract: e,
  resolutionId,
  openRef,
}: {
  extract: ResolutionExtractResponse
  resolutionId: string
  openRef?: RefObject<HTMLAnchorElement | null>
}) {
  const intl = useIntl()
  const url = `/api/v1/resolutions/${resolutionId}/extracts/${e.id}/content`
  return (
    <li className="flex flex-col gap-1 px-3.5 py-3">
      <span className="text-sm font-medium">
        {intl.formatMessage(rsmv.extractLine, {
          time: intl.formatDate(e.issuedAt, { dateStyle: 'medium', timeStyle: 'short' }),
          name: e.issuedBy.name,
        })}
      </span>
      <span className="text-[13px] text-muted-foreground">
        {intl.formatMessage(rsmv.extractMinutes, { approved: e.minutesApproved ? 'yes' : 'no' })}
      </span>
      {e.sha256 ? (
        <span className="break-all font-mono text-[11px] text-muted-foreground" dir="ltr">
          {intl.formatMessage(rsmv.fingerprint, { hash: e.sha256 })}
        </span>
      ) : null}
      {e.state === 'READY' ? (
        <Button variant="outline" className="mt-1 w-fit" render={<a ref={openRef} href={url} download />}>
          <FileDown aria-hidden="true" />
          {intl.formatMessage(rsm.open)}
        </Button>
      ) : e.state === 'FAILED' ? (
        <span role="alert" className="rounded-md border border-destructive/40 px-3 py-2.5 text-sm">
          {intl.formatMessage(e.error === 'CHANGED' ? rsm.changedExtract : rsm.failedExtract)}
        </span>
      ) : (
        <span className="text-[13px] text-muted-foreground">{intl.formatMessage(rsm.pending)}</span>
      )}
    </li>
  )
}
