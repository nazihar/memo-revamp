import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  getForumOptions,
  getForumPolicyOptions,
  getForumSubmissionOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { BackLink } from '@/components/page/BackLink'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTerms } from '@/features/terms/terms'
import { paperName, paperTone } from './papers'
import { PaperTimeline } from './PaperTimeline'
import { pm } from './papers-messages'
import { formatDay } from './shared'
import { fmt } from './messages'
import { sm, smt, smv } from './submission-messages'
import { actionsFor, seesPapers, triages, type TriageAction } from './submissions'
import { TriageDialog } from './TriageDialogs'

/**
 * `/committees/$forumId/submissions/$submissionId`: one paper, where the committee's notifications lead (design E02 §3).
 * Its author, its presenter, readers of its memo and the committee's officers open it; secretaries and administrators
 * triage it here as from the queue. The committee itself may be hidden from the author, so the page needs only the paper.
 *
 * Redesign E09 T4 (the Paper board, E09-D5): the way back above the title ("Back to {committee}" for its officers, else
 * "Back to Committees"); the triage buttons under the title, before the details; the cover sheet as rows in a card; the
 * timeline with "Next: …" while the paper is open.
 */
export function SubmissionPage({ forumId, submissionId }: { forumId: string; submissionId: string }) {
  const intl = useIntl()
  const terms = useTerms()
  const paper = useQuery(getForumSubmissionOptions({ path: { forumId, id: submissionId } }))
  // Officers only; anyone else gets 404 here and simply sees no triage actions.
  const forum = useQuery({ ...getForumOptions({ path: { forumId } }), retry: false })
  const officer = forum.data ? seesPapers(forum.data) : false
  const policy = useQuery({ ...getForumPolicyOptions({ path: { forumId } }), enabled: officer })
  const [open, setOpen] = useState<TriageAction>()

  // Someone who is not an officer may not open the committee's page; the list of committees is theirs.
  const back =
    officer && paper.data ? (
      <BackLink to={`/committees/${forumId}`} search={{ tab: 'submissions' }}>
        {intl.formatMessage(smv.back, { name: paper.data.forumName })}
      </BackLink>
    ) : (
      <BackLink to="/committees">{intl.formatMessage(fmt.back, terms)}</BackLink>
    )

  if (paper.isPending) return <LoadingState />
  if (paper.isError) {
    return (
      <>
        {back}
        {pageStateFor(paper.error, {
          onRetry: () => void paper.refetch(),
          missing: {
            title: intl.formatMessage(sm.notFound),
            description: intl.formatMessage(smt.notFoundHint, terms),
            actions: <Button render={<Link to="/committees" />}>{intl.formatMessage(fmt.goTo, terms)}</Button>,
          },
        })}
      </>
    )
  }
  const s = paper.data
  const actions = forum.data && triages(forum.data) ? actionsFor(s) : []
  const labels: Record<TriageAction, string> = {
    accept: intl.formatMessage(sm.accept),
    defer: intl.formatMessage(sm.defer),
    return: intl.formatMessage(sm.returnIt),
    decline: intl.formatMessage(sm.decline),
    refer: intl.formatMessage(smt.refer, terms),
    cover: intl.formatMessage(sm.coverSheet),
  }

  return (
    <section aria-labelledby="paper-title" className="flex max-w-3xl flex-col gap-4">
      <div>
        {back}
        <PageHeader
          className="mb-0"
          title={<span id="paper-title">{intl.formatMessage(smv.title, { name: s.forumName })}</span>}
          status={<Badge tone={paperTone[s.status]}>{intl.formatMessage(pm[s.status])}</Badge>}
          description={<span dir="auto">{paperName(intl, s)}</span>}
        />
      </div>
      {actions.length ? (
        <div role="toolbar" aria-label={intl.formatMessage(sm.colActions)} className="flex flex-wrap gap-2">
          {actions.map((action) => (
            <Button
              key={action}
              variant={action === 'accept' ? 'default' : action === 'return' ? 'return' : 'outline'}
              onClick={() => {
                setOpen(action)
              }}
            >
              {labels[action]}
            </Button>
          ))}
        </div>
      ) : null}
      <dl className="divide-y rounded-lg border bg-card text-card-foreground">
        <Row label={intl.formatMessage(sm.memo)}>
          {s.memo ? (
            <Link to="/memos/$memoId" params={{ memoId: s.memo.id }} className="underline underline-offset-4">
              {intl.formatMessage(sm.openMemo)}
            </Link>
          ) : (
            intl.formatMessage(pm.restrictedHint)
          )}
        </Row>
        <Row label={intl.formatMessage(sm.purpose)}>{intl.formatMessage(pm[s.purpose])}</Row>
        <Row label={intl.formatMessage(sm.sentBy)}>{s.submittedBy.name}</Row>
        {s.presenter ? <Row label={intl.formatMessage(sm.presenter)}>{s.presenter.name}</Row> : null}
        {s.targetDate ? <Row label={intl.formatMessage(sm.targetDate)}>{formatDay(intl, s.targetDate)}</Row> : null}
        {s.resolutionSought ? (
          <Row label={intl.formatMessage(sm.resolutionSought)}>
            <span className="whitespace-pre-wrap" dir="auto">
              {s.resolutionSought}
            </span>
          </Row>
        ) : null}
      </dl>
      {s.waits ? null : <p className="text-sm text-muted-foreground">{intl.formatMessage(pm.forInformation)}</p>}
      <PaperTimeline submission={s} dateAbove className="gap-3 rounded-lg border bg-card px-4 py-3.5" />
      {open ? (
        <TriageDialog
          action={open}
          submission={s}
          policy={policy.data?.submissionPolicy}
          onClose={() => {
            setOpen(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/** A row of the cover sheet: the term in a 200 px column from 640 px, above its value on phones. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 px-3.5 py-2.5 sm:grid-cols-[200px_1fr] sm:gap-3">
      <dt className="text-[0.8125rem] text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}
