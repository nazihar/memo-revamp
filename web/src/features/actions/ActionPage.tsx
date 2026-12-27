import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  getActionEntriesQueryKey,
  getActionOptions,
  getActionQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { clearActionRag, startAction } from '@/api/generated/sdk.gen'
import type { ActionResponse } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CardFrame } from '@/features/memo/aside/state-card'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { ActionBanner } from './ActionBanner'
import { ActionDialog, type ActionDialogKind } from './ActionDialogs'
import { ActionToolbar, type ActionKey } from './ActionToolbar'
import { FollowUpMemos, LinkMemoDialog, RaiseMemoDialog } from './FollowUpMemos'
import { am } from './messages'
import { MY_ACTIONS_QUERY_KEY } from './my-actions'
import { om } from './open/messages'
import { VerifyAnswers } from './open/VerifyAnswers'
import { givenToOneself, whereFromPage } from './open/where-from'
import { Warnings } from './officer/ActionForm'
import { OfficerDialog, type OfficerKind } from './officer/OfficerDialogs'
import { ao } from './officer/messages'
import { officerRefusal } from './officer/problems'
import { ifMatch } from './officer/shared'
import { actionRefusal, staleRefusal } from './problems'
import { RagBadge } from './RagBadge'
import { Timeline } from './Timeline'
import { day, dayOf, ownerWords, referenceWords } from './words'
import { PageColumns } from '@/components/page/PageColumns'
import { RecordHeader } from '@/components/page/RecordHeader'
import { useConfirm } from '@/components/ui/confirm'

type Open = Exclude<ActionKey, 'start' | 'clearColour'>

const ACTION_DIALOGS: readonly string[] = [
  'update',
  'requestDue',
  'changeDue',
  'done',
  'verify',
  'sendBack',
] satisfies ActionDialogKind[]

/**
 * `/actions/{id}`, the action page (flow AL, design §1.6–§1.11; the `Action` boards, 2026-12-17, in the kit of the paper,
 * the meeting and the minutes): a way back (an officer's to the committee's actions, everyone else's to My actions); the
 * title with its colour in words and High priority, and under it the reference, the committee and the due date; the
 * actions at the header's end, the owner's and the officers' together (in a bar at the foot on phones); a banner that
 * says where the action stands; then cards: what is asked, the follow-up memos and the timeline; and beside them "About
 * this action". After each change the page says what happened in a live region and moves focus there. An action the
 * viewer may not see is "not there" (404).
 */
export function ActionPage({ actionId }: { actionId: string }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const phone = usePhone()
  const terms = useTerms()
  const action = useQuery(getActionOptions({ path: { actionId } }))
  const [open, setOpen] = useState<Open>()
  // What the page last said, and a count that moves focus to it each time (after the dialog returned focus to its opener).
  const [said, setSaid] = useState({ text: '', times: 0 })
  const [busy, setBusy] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const saidRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (said.times > 0) saidRef.current?.focus()
  }, [said])
  const announce = (text: string) => {
    setSaid((s) => ({ text, times: s.times + 1 }))
  }

  const reload = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getActionQueryKey({ path: { actionId } }) }),
      queryClient.invalidateQueries({ queryKey: getActionEntriesQueryKey({ path: { actionId } }) }),
      queryClient.invalidateQueries({ queryKey: [{ _id: 'getMyActions' }] }),
      queryClient.invalidateQueries({ queryKey: MY_ACTIONS_QUERY_KEY }),
    ])
  }
  /** A change went through: show the action as it is now and say so. */
  const done = (next: ActionResponse | undefined, sentence: string) => {
    setOpen(undefined)
    if (next) queryClient.setQueryData(getActionQueryKey({ path: { actionId } }), next)
    void reload()
    announce(sentence)
  }
  const close = () => {
    setOpen(undefined)
  }

  if (action.isPending) return <LoadingState />
  if (action.isError) {
    // Not there and not the viewer's to see read the same (a draft, to its owner, is not there yet).
    return pageStateFor(action.error, {
      onRetry: () => void action.refetch(),
      missing: {
        title: intl.formatMessage(am.notFound),
        description: intl.formatMessage(am.notFoundHint),
        actions: <Button render={<Link to="/actions" />}>{intl.formatMessage(am.goToMyActions)}</Button>,
      },
    })
  }
  const a = action.data
  const can = a.can

  const start = async () => {
    setBusy(true)
    try {
      const next = await startAction({
        path: { actionId: a.id },
        headers: { 'Idempotency-Key': newIdempotencyKey(), 'If-Match': `"${String(a.version)}"` },
        body: {},
        throwOnError: true,
      })
      done(next.data, intl.formatMessage(am.startedDone))
    } catch (problem) {
      if (staleRefusal(problem)) void reload()
      announce(actionRefusal(intl, terms, problem))
    } finally {
      setBusy(false)
    }
  }
  const clearColour = async () => {
    setBusy(true)
    try {
      const next = await clearActionRag({ path: { actionId: a.id }, headers: ifMatch(a), throwOnError: true })
      done(next.data, intl.formatMessage(ao.colourCleared))
    } catch (problem) {
      void reload()
      announce(officerRefusal(intl, terms, problem))
    } finally {
      setBusy(false)
    }
  }
  const pick = (key: ActionKey) => {
    if (key === 'start') void start()
    else if (key === 'clearColour')
      confirm({
        title: intl.formatMessage(ao.clearColourTitle),
        description: intl.formatMessage(ao.clearColourText),
        confirmLabel: intl.formatMessage(ao.clearColourConfirm),
        destructive: true,
        onConfirm: () => void clearColour(),
      })
    else setOpen(key)
  }

  // An officer goes back to the committee's actions; everyone else to their own.
  const officer = [
    can.edit,
    can.issue,
    can.discard,
    can.decideDue,
    can.updateOnBehalf,
    can.changeOwner,
    can.overrideRag,
    can.cancel,
    can.reopen,
    can.holdBack,
    can.verify,
  ].some(Boolean)
  // Without a committee whoever gave the action answers with two buttons: in the banner, on phones at the foot.
  const byGiver = !a.forumId && can.verify
  const answers = (
    <VerifyAnswers
      action={a}
      room={phone}
      onSendBack={() => {
        setOpen('sendBack')
      }}
      onDone={done}
      onRefused={(problem) => {
        void reload()
        announce(actionRefusal(intl, terms, problem))
      }}
    />
  )
  const toolbar = <ActionToolbar action={a} phone={phone} busy={busy} onPick={pick} {...(byGiver ? { answers } : {})} />
  const asked = !!a.context || !!a.description

  return (
    <article aria-labelledby="action-title" className={cn('flex flex-col gap-5', phone && 'pb-20')}>
      <RecordHeader
        back={
          officer && a.forumId ? (
            <BackLink to={`/committees/${a.forumId}`} search={{ tab: 'actions' }} className="mb-0 w-fit">
              {intl.formatMessage(am.backToCommittee, { committee: a.committee ?? '' })}
            </BackLink>
          ) : (
            <BackLink to="/actions" className="mb-0 w-fit">
              {intl.formatMessage(am.backToMyActions)}
            </BackLink>
          )
        }
        titleId="action-title"
        title={a.title}
        status={
          <>
            <RagBadge rag={a.rag} />
            {a.priority === 'HIGH' ? <Badge tone="warn">{intl.formatMessage(am.priorityHigh)}</Badge> : null}
          </>
        }
        facts={[
          a.reference ? (
            <span className="font-mono text-text-2">{a.reference}</span>
          ) : (
            intl.formatMessage(am.draftReference)
          ),
          whereFromPage(intl, a).name,
          a.dueDate
            ? intl.formatMessage(am.metaDue, { date: day(intl, a.dueDate, 'medium') })
            : intl.formatMessage(am.metaNoDue),
        ]}
        actions={!phone ? toolbar : null}
      />

      <PageColumns
        asideLabel={intl.formatMessage(am.aboutAside)}
        aside={
          !phone ? (
            <>
              {' '}
              <About action={a} />
            </>
          ) : undefined
        }
      >
        <ActionBanner
          action={a}
          onAnswer={() => {
            setOpen('decideDue')
          }}
          {...(byGiver && !phone ? { answers } : {})}
        />
        <p
          ref={saidRef}
          tabIndex={-1}
          role="status"
          className={cn('text-sm font-medium outline-none', !said.text && 'sr-only')}
        >
          {said.text}
        </p>
        {a.warnings.length && (can.edit || can.issue) ? (
          <Warnings action={a} title={intl.formatMessage(ao.warningsOnPage)} />
        ) : null}
        {asked ? (
          <CardFrame
            id="action-asked"
            title={intl.formatMessage(am.askedTitle)}
            sub={a.forumId && a.context && a.description ? intl.formatMessage(am.askedSub, terms) : undefined}
          >
            {a.context ? (
              <blockquote
                dir="auto"
                className="border-s-[3px] border-border-strong ps-3 text-base leading-[23px] whitespace-pre-line"
              >
                {intl.formatMessage(am.quoted, { text: a.context })}
              </blockquote>
            ) : null}
            {a.description ? (
              <div className="flex flex-col gap-0.5">
                <span className="text-meta font-medium">{intl.formatMessage(am.details)}</span>
                <p dir="auto" className="text-sm whitespace-pre-line">
                  {a.description}
                </p>
              </div>
            ) : null}
          </CardFrame>
        ) : null}
        <FollowUpMemos action={a} />
        {/* On phones "About this action" comes before the timeline. */}
        {phone ? <About action={a} /> : null}
        <Timeline action={a} />
      </PageColumns>
      {phone ? toolbar : null}

      {open === 'raiseMemo' ? (
        <RaiseMemoDialog action={a} onClose={close} />
      ) : open === 'linkMemo' ? (
        <LinkMemoDialog action={a} onClose={close} onDone={done} onStale={() => void reload()} />
      ) : open && ACTION_DIALOGS.includes(open) ? (
        <ActionDialog
          kind={open as ActionDialogKind}
          action={a}
          onClose={close}
          onDone={done}
          onStale={() => void reload()}
        />
      ) : open ? (
        <OfficerDialog
          kind={open as OfficerKind}
          action={a}
          onClose={close}
          onDone={done}
          onStale={() => void reload()}
        />
      ) : null}
      {confirmDialog}
    </article>
  )
}

/** A row of the card's facts: the label at the start, the value beside it. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[108px_1fr] gap-2.5 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

/**
 * The reference, the committee, the owner and who else is involved, the due date (and where it started), where the action
 * comes from (the meeting, linked, and the item's title when the server gives it: a recused owner gets the number only,
 * with no link), the priority, when it was sent and when it was closed.
 */
function About({ action: a }: { action: ActionResponse }) {
  const intl = useIntl()
  const terms = useTerms()
  const owner = ownerWords(intl, a.owner)
  const source = a.source
  const from = whereFromPage(intl, a)
  const revised = a.dueDate && a.dueRevisions > 0 && a.originalDueDate && a.originalDueDate !== a.dueDate
  return (
    <CardFrame id="action-about" title={intl.formatMessage(am.about)}>
      <dl className="flex flex-col divide-y divide-border/60 text-sm">
        <Row label={intl.formatMessage(am.aboutReference)}>
          {a.reference ? (
            <span className="font-mono text-meta">{referenceWords(intl, a.reference)}</span>
          ) : (
            intl.formatMessage(am.referencePending)
          )}
        </Row>
        {a.forumId ? (
          <Row label={intl.formatMessage(am.aboutCommittee, terms)}>
            <Link
              to="/committees/$forumId"
              params={{ forumId: a.forumId }}
              className="underline underline-offset-4 hover:decoration-2"
            >
              {a.committee}
            </Link>
          </Row>
        ) : null}
        {owner ? <Row label={intl.formatMessage(am.owner)}>{owner}</Row> : null}
        {a.organiser ? (
          <Row label={intl.formatMessage(om.givenBy)}>
            <span className="flex flex-col">
              {a.organiser.name}
              <span className="text-xs text-muted-foreground">
                {intl.formatMessage(givenToOneself(a) ? om.givenYourself : om.givenVerifies)}
              </span>
            </span>
          </Row>
        ) : null}
        {a.contributors.length ? (
          <Row label={intl.formatMessage(am.also)}>
            {intl.formatList(
              a.contributors.map((c) => c.name),
              { type: 'conjunction' },
            )}
          </Row>
        ) : null}
        <Row label={intl.formatMessage(am.dueLabel)}>
          <span className="flex flex-col">
            {a.dueDate ? day(intl, a.dueDate, 'medium') : intl.formatMessage(am.noDue)}
            {revised && a.originalDueDate ? (
              <span className="text-xs text-muted-foreground">
                {intl.formatMessage(am.dueOriginally, {
                  original: day(intl, a.originalDueDate, 'medium'),
                  count: a.dueRevisions,
                })}
              </span>
            ) : null}
          </span>
        </Row>
        <Row label={intl.formatMessage(am.from)}>
          <span className="flex flex-col">
            {source.memoId ? (
              <Link
                to="/memos/$memoId"
                params={{ memoId: source.memoId }}
                className="w-fit underline underline-offset-4 hover:decoration-2"
              >
                {from.name}
              </Link>
            ) : !a.forumId && !source.meetingId ? (
              <span>{from.name}</span>
            ) : source.meetingId && (source.itemTitle || !a.forumId) && !a.viewerRecused ? (
              <Link
                to="/meetings/$meetingId"
                params={{ meetingId: source.meetingId }}
                className="w-fit underline underline-offset-4 hover:decoration-2"
              >
                {source.label}
              </Link>
            ) : (
              <span>{source.label}</span>
            )}
            {source.itemTitle ? <span className="text-xs text-muted-foreground">{source.itemTitle}</span> : null}
            {source.note ? <span className="text-xs text-muted-foreground">{source.note}</span> : null}
          </span>
        </Row>
        <Row label={intl.formatMessage(am.aboutPriority)}>{intl.formatMessage(am[`priority${a.priority}`])}</Row>
        {a.issuedAt ? <Row label={intl.formatMessage(am.aboutSent)}>{dayOf(intl, a.issuedAt)}</Row> : null}
        {a.closedAt && a.status === 'CLOSED' ? (
          <Row label={intl.formatMessage(am.aboutClosed)}>{dayOf(intl, a.closedAt)}</Row>
        ) : null}
      </dl>
    </CardFrame>
  )
}
