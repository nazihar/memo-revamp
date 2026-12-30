import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Check, PenLine, ShieldCheck } from 'lucide-react'
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { defineMessages, useIntl, type IntlShape } from 'react-intl'
import { checkMemoApprovals } from '@/api/generated/sdk.gen'
import {
  getMemoHistoryOptions,
  listMemoApprovalsOptions,
  listMemoNotesOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { HistoryAction, NoteEntryView, StampView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { LoadingState, SectionError } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { pdm, pdmv } from '@/features/forums/papers-decision-messages'
import { pm, pmv } from '@/features/forums/papers-messages'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { useSession } from '@/features/auth/session'
import { cn } from '@/lib/utils'
import { actionLabels } from '../memo-messages'
import { tm } from '../parts-messages'
import { sm as sinceMessages } from '../since/since-messages'
import { NoteRender } from './NoteRender'
import { roundsOf, type Item } from './note-rounds'
import type { NoteDoc } from './note-doc'
import { SentComments } from './SentComments'
import { Initials } from '@/components/ui/initials'

const WriteNoteDialog = lazy(() => import('./WriteNoteDialog'))

const m = defineMessages({
  title: { id: 'memo.notes.title', defaultMessage: 'Note sheet' },
  write: { id: 'memo.notes.write', defaultMessage: 'Write a note' },
  comment: { id: 'memo.notes.kind.comment', defaultMessage: 'Comment' },
  correction: { id: 'memo.notes.kind.correction', defaultMessage: 'Correction' },
  corrected: { id: 'memo.notes.corrected', defaultMessage: 'Corrected ↓' },
  correctionOf: { id: 'memo.notes.correctionOf', defaultMessage: 'Correction of an earlier note' },
  correct: { id: 'memo.notes.correct', defaultMessage: 'Correct' },
  more: { id: 'memo.notes.more', defaultMessage: 'More actions for this note' },
  verify: { id: 'memo.notes.verify', defaultMessage: 'Verify approval records' },
  checkOk: {
    id: 'memo.notes.check.ok',
    defaultMessage:
      'Checked just now: the document and attachments match what was approved, and the record has not changed.',
  },
  checkProblems: { id: 'memo.notes.check.problems', defaultMessage: 'Something does not match:' },
  close: { id: 'memo.notes.close', defaultMessage: 'Close' },
})

/** The redesigned sheet's own words (E05 T16), in the memo page's catalogue part. */
const sm = defineMessages({
  live: {
    id: 'memoPage.notes.live',
    defaultMessage: 'Newest first. Entries cannot be edited; a correction is added as a new note.',
  },
  ended: {
    id: 'memoPage.notes.ended',
    defaultMessage: 'Newest first. Read-only: nothing can be added to a finished memo.',
  },
  current: { id: 'memoPage.notes.round.current', defaultMessage: 'Current round' },
  returnedToYou: { id: 'memoPage.notes.round.returnedToYou', defaultMessage: 'Returned to you' },
  final: { id: 'memoPage.notes.round.final', defaultMessage: 'Final round' },
  only: { id: 'memoPage.notes.round.only', defaultMessage: 'The only round' },
  earlier: { id: 'memoPage.notes.round.earlier', defaultMessage: 'Earlier round: its approvals no longer count' },
  failed: { id: 'memoPage.notes.failed', defaultMessage: 'The note sheet could not be loaded.' },
  failedRest: { id: 'memoPage.notes.failed.rest', defaultMessage: 'The rest of the memo is fine.' },
  correctHint: { id: 'memoPage.notes.correct.hint', defaultMessage: 'Post a correction under your note' },
  reasonLead: { id: 'memoPage.notes.correct.reason.lead', defaultMessage: 'Reason:' },
  checking: { id: 'memoPage.notes.check.checking', defaultMessage: 'Checking…' },
  checkFailed: { id: 'memoPage.notes.check.failed', defaultMessage: 'The check could not be run.' },
  checkFailedRest: { id: 'memoPage.notes.check.failed.rest', defaultMessage: 'Nothing was changed. Try again.' },
})

const mv = defineMessages<{
  forName: { name: string }
  authenticated: { second: string; minutes: number }
  document: { number: number }
  client: { ip: string; agent: string }
  stampLabel: { name: string; decision: string }
}>({
  forName: { id: 'memo.notes.for', defaultMessage: 'for {name}' },
  authenticated: {
    id: 'memo.notes.stamp.authenticated',
    defaultMessage:
      '{second, select, yes {Authenticated with password and authenticator, {minutes, plural, =0 {verified less than a minute before} one {verified # minute before} other {verified # minutes before}}} face {Authenticated with a face or fingerprint on a connected phone, {minutes, plural, =0 {verified less than a minute before} one {verified # minute before} other {verified # minutes before}}} other {Authenticated with password}}',
  },
  document: { id: 'memo.notes.stamp.document', defaultMessage: 'Document version {number}' },
  client: { id: 'memo.notes.stamp.client', defaultMessage: 'From {ip} · {agent}' },
  stampLabel: { id: 'memo.notes.stamp.label', defaultMessage: '{name} · {decision}' },
})

/** What confirmed the decision besides the password: `face` on a phone (ADR-0090), or the authenticator. */
const secondFactor = (factors: readonly string[]) =>
  factors.includes('BIOMETRIC') ? 'face' : factors.includes('TOTP') ? 'yes' : 'no'

const smv = defineMessages<{
  round: { round: number }
  authenticatedTitle: { decision: string }
}>({
  round: { id: 'memoPage.notes.round', defaultMessage: 'Round {round}' },
  authenticatedTitle: { id: 'memoPage.notes.stamp.title', defaultMessage: '{decision} · authenticated' },
})

/**
 * Where the memo stands, as far as the sheet says it (E05 design §12): `live` while notes can still be added,
 * `returnedToYou` while it is back with the reader, `ended` once nothing can be added.
 */
export type NoteSheetStage = 'live' | 'returnedToYou' | 'ended'

export interface NoteSheetProps {
  memoId: string
  /** The memo's current document version, for the comments a note may send. */
  documentVersion?: number | undefined
  /** After a note is posted: what else shows the notes (the history, the counts) is read again. */
  onChanged: () => void
  /** `live` when left out. */
  stage?: NoteSheetStage
  /**
   * The reader's previous visit (design §9.3, T14): what others wrote after it carries "New". Left out on a first
   * visit, and when the visit failed.
   */
  newSince?: string
}

/**
 * The note sheet (ADR-0049, flow C; redesign E05 design §12, the `MemoParts` board): every round, newest first, with
 * its hint ("Current round", "Earlier round: its approvals no longer count"); in each, the remarks, comments and
 * corrections (a correction under the note it corrects), decisions as authenticated stamps (ADR-0051), and
 * the workflow's other events as small grey lines. An auditor checks every approval at once with
 * "Verify approval records" at the top.
 */
export function NoteSheet({ memoId, documentVersion, onChanged, stage = 'live', newSince }: NoteSheetProps) {
  const intl = useIntl()
  const session = useSession()
  const me = session.data?.user?.id
  /** By someone else, after the previous visit. */
  const isNew = (by: string, at: string) =>
    newSince !== undefined && by !== me && new Date(at).getTime() > new Date(newSince).getTime()
  const notes = useQuery(listMemoNotesOptions({ path: { id: memoId } }))
  const stamps = useQuery(listMemoApprovalsOptions({ path: { id: memoId } }))
  const history = useQuery(getMemoHistoryOptions({ path: { id: memoId } }))
  const [writing, setWriting] = useState<{ corrects?: NoteEntryView } | undefined>()
  const [checking, setChecking] = useState(false)
  const access = useMyAccess()

  if (notes.isPending || stamps.isPending || history.isPending) return <LoadingState rows={3} />
  if (notes.isError || stamps.isError || history.isError) {
    const error = [notes.error, stamps.error, history.error].find((e) => e != null)
    return (
      <SectionError
        title={intl.formatMessage(sm.failed)}
        description={intl.formatMessage(sm.failedRest)}
        correlationId={isProblem(error) ? error.correlationId : undefined}
        onRetry={() => void Promise.all([notes.refetch(), stamps.refetch(), history.refetch()])}
      />
    )
  }
  const rounds = roundsOf(
    notes.data.entries,
    stamps.data,
    history.data.flatMap((r) => r.actions.map((a) => ({ ...a, round: r.round }))),
  )
  // A memo not yet submitted has no workflow round: its notes are in the newest round, which is current.
  const currentRound = history.data.find((r) => r.current)?.round ?? rounds[0]?.[0]
  const newest = rounds[0]?.[0]
  const hintOf = (round: number) => {
    if (stage === 'ended') {
      if (round !== newest) return sm.earlier
      return rounds.length === 1 ? sm.only : sm.final
    }
    if (round !== currentRound) return sm.earlier
    return stage === 'returnedToYou' ? sm.returnedToYou : sm.current
  }
  // The check is the auditors' (owner's update 3), and only where there is an approval to check.
  const canVerify = holds(access.data, PERMISSION.auditRead) && stamps.data.length > 0
  const canWrite = notes.data.canWrite && stage !== 'ended'

  return (
    <section aria-label={intl.formatMessage(m.title)} className="rounded-lg border bg-card text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <p className="text-meta text-muted-foreground">{intl.formatMessage(stage === 'ended' ? sm.ended : sm.live)}</p>
        <div className="flex flex-wrap items-center gap-2">
          {canVerify ? (
            <Button
              variant="outline"
              onClick={() => {
                setChecking(true)
              }}
            >
              <ShieldCheck aria-hidden="true" />
              {intl.formatMessage(m.verify)}
            </Button>
          ) : null}
          {canWrite ? (
            <Button
              variant="outline"
              onClick={() => {
                setWriting({})
              }}
            >
              <PenLine aria-hidden="true" />
              {intl.formatMessage(m.write)}
            </Button>
          ) : null}
        </div>
      </div>
      {rounds.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">{intl.formatMessage(tm.notesEmpty)}</p>
      ) : null}
      {rounds.map(([round, items]) => (
        <section key={round} aria-labelledby={`note-round-${String(round)}`}>
          <div className="flex flex-wrap items-baseline gap-x-2 border-b bg-muted/40 px-4 py-2 text-xs">
            <h3 id={`note-round-${String(round)}`} className="font-semibold text-foreground">
              {intl.formatMessage(smv.round, { round })}
            </h3>
            <span className="text-muted-foreground">{intl.formatMessage(hintOf(round))}</span>
          </div>
          <ol className={cn(round === currentRound && stage !== 'ended' ? null : 'text-text-2')}>
            {items.map((item) => (
              <li
                key={keyOf(item)}
                className={cn(
                  'border-b px-4 py-3 last:border-b-0',
                  item.kind === 'note' && item.note.kind === 'CORRECTION' && item.note.correctsId && 'ps-12',
                )}
              >
                {item.kind === 'note' ? (
                  <NoteItem
                    memoId={memoId}
                    note={item.note}
                    isNew={isNew(item.note.author.id, item.note.createdAt)}
                    onCorrect={() => {
                      setWriting({ corrects: item.note })
                    }}
                  />
                ) : item.kind === 'stamp' ? (
                  <Stamp
                    memoId={memoId}
                    stamp={item.stamp}
                    isNew={isNew(item.stamp.person.id, item.stamp.decidedAt)}
                    remark={item.remark}
                    plainRemark={item.plainRemark}
                  />
                ) : (
                  <EventLine action={item.action} />
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
      {writing ? (
        <Suspense fallback={null}>
          <WriteNoteDialog
            memoId={memoId}
            documentVersion={documentVersion}
            corrects={writing.corrects}
            onClose={() => {
              setWriting(undefined)
            }}
            onPosted={() => {
              setWriting(undefined)
              void notes.refetch()
              onChanged()
            }}
          />
        </Suspense>
      ) : null}
      {checking ? (
        <CheckDialog
          memoId={memoId}
          onClose={() => {
            setChecking(false)
          }}
        />
      ) : null}
    </section>
  )
}

function keyOf(item: Item): string {
  if (item.kind === 'note') return `n-${item.note.id}`
  if (item.kind === 'stamp') return `s-${item.stamp.id}`
  return `e-${String(item.action.seq)}`
}

/** The row's first line: name, position, for whom, the action's chip, any marks (Correction, Corrected ↓), the time. */
function Byline({
  name,
  position,
  actingFor,
  label,
  marks,
  at,
}: {
  name: string
  position?: string | null
  actingFor?: string
  label: string
  marks?: ReactNode
  at: string
}) {
  const intl = useIntl()
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-meta">
      <span className="font-medium text-foreground">{name}</span>
      {position ? <span className="text-muted-foreground">{position}</span> : null}
      {actingFor ? (
        <span className="text-muted-foreground">{intl.formatMessage(mv.forName, { name: actingFor })}</span>
      ) : null}
      <Badge tone="muted">{label}</Badge>
      {marks}
      <time dateTime={at} className="text-muted-foreground">
        {intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' })}
      </time>
    </span>
  )
}

function noteLabel(intl: IntlShape, note: NoteEntryView): string {
  // A committee's corrected wording, conditions or validity (E06 T4, flow AH1): a system note, not a comment.
  if (note.actionKind === 'FORUM_DECISION_CORRECTED') return intl.formatMessage(pdm.corrected)
  // A line the system wrote: "Raised from action BRC A14/2026 (Board Risk Committee)" (Phase 4 E07 T6).
  if (note.kind === 'COMMENT' && note.actionKind === 'RAISED_FROM_ACTION') return intl.formatMessage(pm.systemNote)
  if (note.kind === 'COMMENT' || note.kind === 'CORRECTION') return intl.formatMessage(m.comment)
  // A committee's return, decline or decision (ADR-0058): "Returned by the Management Credit Committee".
  if (note.committee) {
    return intl.formatMessage(pmv.committeeNote, {
      outcome: note.committeeOutcome ?? 'other',
      committee: note.committee,
    })
  }
  const kind = note.actionKind as keyof typeof actionLabels | undefined
  return kind && kind in actionLabels ? intl.formatMessage(actionLabels[kind]) : intl.formatMessage(m.comment)
}

/** "New" on a note or decision others added since the reader's previous visit: a word, so screen readers say it. */
function NewTag() {
  const intl = useIntl()
  return (
    <span className="inline-flex min-h-[18px] items-center rounded-sm bg-info-bg px-1.5 text-xs font-semibold text-info-fg">
      {intl.formatMessage(sinceMessages.newTag)}
    </span>
  )
}

function NoteItem({
  memoId,
  note,
  isNew,
  onCorrect,
}: {
  memoId: string
  note: NoteEntryView
  isNew: boolean
  onCorrect: () => void
}) {
  const intl = useIntl()
  const corrected = note.correctedBy.length > 0
  const correction = note.kind === 'CORRECTION'
  return (
    <article
      className="flex gap-2.5"
      id={`note-${note.id}`}
      aria-label={intl.formatMessage(mv.stampLabel, { name: note.author.name, decision: noteLabel(intl, note) })}
    >
      <Initials name={note.author.name} size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Byline
          name={note.author.name}
          actingFor={note.actingFor?.name}
          label={noteLabel(intl, note)}
          at={note.createdAt}
          marks={
            <>
              {isNew ? <NewTag /> : null}
              {correction ? <Badge tone="muted">{intl.formatMessage(m.correction)}</Badge> : null}
              {corrected ? (
                // The mark is a link down to the correction that replaces this note.
                <a
                  href={`#note-${note.correctedBy[note.correctedBy.length - 1] ?? ''}`}
                  className="rounded-sm no-underline"
                >
                  <Badge tone="warn">{intl.formatMessage(m.corrected)}</Badge>
                </a>
              ) : null}
            </>
          }
        />
        {correction ? (
          <span className="text-xs text-muted-foreground">{intl.formatMessage(m.correctionOf)}</span>
        ) : null}
        <div className={cn('flex flex-col gap-1 text-sm text-text-1', corrected && 'text-muted-foreground')}>
          {/* A decision with comments and no remark has no words of its own. */}
          {note.text ? <NoteRender doc={note.body as unknown as NoteDoc} readableMemos={note.readableMemos} /> : null}
          {correction && note.reason ? (
            <p>
              <strong>{intl.formatMessage(sm.reasonLead)}</strong> {note.reason}
            </p>
          ) : null}
          {note.resolution ? <ResolutionLine note={note} /> : null}
          {note.attachments.length > 0 ? (
            <ul className="flex flex-wrap gap-2 text-xs">
              {note.attachments.map((a) => (
                <li key={a.fileId}>
                  <a className="underline" href={`/api/v1/files/${a.fileId}/content`}>
                    {a.name}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          <SentComments memoId={memoId} comments={note.comments} />
        </div>
      </div>
      {note.canCorrect ? (
        // A row's ⋯ menu (redesign E02 T6a): a menu on desktop, a bottom sheet on phones.
        <ResponsiveMenu label={intl.formatMessage(m.more)}>
          <ResponsiveMenuItem onSelect={onCorrect}>
            <span className="flex flex-col items-start">
              <span>{intl.formatMessage(m.correct)}</span>
              <span className="text-xs text-muted-foreground">{intl.formatMessage(sm.correctHint)}</span>
            </span>
          </ResponsiveMenuItem>
        </ResponsiveMenu>
      ) : null}
    </article>
  )
}

/** The tone of an authenticated decision's box: approvals green, a return amber, a rejection red. */
function stampTone(decision: string): string {
  if (decision === 'REJECT') return 'border-status-danger-border bg-status-danger-bg text-status-danger-fg'
  if (decision === 'RETURN') return 'border-status-warn-border bg-status-warn-bg text-status-warn-fg'
  return 'border-status-ok-border bg-status-ok-bg text-status-ok-fg'
}

function Stamp({
  memoId,
  stamp,
  remark,
  plainRemark,
  isNew,
}: {
  memoId: string
  stamp: StampView
  remark?: NoteEntryView
  plainRemark?: string
  isNew: boolean
}) {
  const intl = useIntl()
  const label = intl.formatMessage(actionLabels[stamp.decision as keyof typeof actionLabels])
  const minutes = stamp.secondFactorAgeSeconds != null ? Math.floor(stamp.secondFactorAgeSeconds / 60) : 0
  return (
    <article
      className="flex gap-2.5"
      aria-label={intl.formatMessage(mv.stampLabel, { name: stamp.person.name, decision: label })}
    >
      <Initials name={stamp.person.name} size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Byline
          name={stamp.person.name}
          position={stamp.position}
          actingFor={stamp.actingFor?.name}
          label={label}
          marks={isNew ? <NewTag /> : null}
          at={stamp.decidedAt}
        />
        {remark?.text ? (
          <div className="text-sm text-text-1">
            <NoteRender doc={remark.body as unknown as NoteDoc} readableMemos={remark.readableMemos} />
          </div>
        ) : null}
        {plainRemark ? <p className="text-sm whitespace-pre-wrap text-text-1">{plainRemark}</p> : null}
        {remark ? <SentComments memoId={memoId} comments={remark.comments} /> : null}
        <div
          className={cn('mt-1.5 flex flex-col gap-1 rounded-md border px-2.5 py-2 text-xs', stampTone(stamp.decision))}
        >
          <span className="flex items-center gap-1.5 font-semibold">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            {intl.formatMessage(smv.authenticatedTitle, { decision: label })}
          </span>
          <span>{intl.formatMessage(mv.authenticated, { second: secondFactor(stamp.factors), minutes })}</span>
          {stamp.documentNumber != null ? (
            <span>{intl.formatMessage(mv.document, { number: stamp.documentNumber })}</span>
          ) : null}
          {stamp.client ? (
            <span>
              {intl.formatMessage(mv.client, { ip: stamp.client.ip ?? '–', agent: stamp.client.userAgent ?? '–' })}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  )
}

function EventLine({ action }: { action: HistoryAction }) {
  const intl = useIntl()
  return (
    <span className="flex flex-wrap gap-x-2 ps-[2.375rem] text-xs text-muted-foreground">
      <span>{action.actor.name}</span>
      <span>{intl.formatMessage(actionLabels[action.kind])}</span>
      <time dateTime={action.occurredAt}>
        {intl.formatDate(action.occurredAt, { dateStyle: 'medium', timeStyle: 'short' })}
      </time>
      {action.remark ? <span className="whitespace-pre-wrap">{action.remark}</span> : null}
    </span>
  )
}

/** Verify approval records (the `MemoParts` board's Check): opening it runs the check, then says what it found. */
function CheckDialog({ memoId, onClose }: { memoId: string; onClose: () => void }) {
  const intl = useIntl()
  const check = useMutation({
    mutationFn: async () => (await checkMemoApprovals({ path: { id: memoId }, throwOnError: true })).data,
  })
  const { mutate } = check
  useEffect(() => {
    mutate()
  }, [mutate])
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(m.verify)}
      footer={
        <Button variant="outline" onClick={onClose}>
          {intl.formatMessage(m.close)}
        </Button>
      }
    >
      {check.isError ? (
        <SectionError
          title={intl.formatMessage(sm.checkFailed)}
          description={intl.formatMessage(sm.checkFailedRest)}
          correlationId={isProblem(check.error) ? check.error.correlationId : undefined}
          onRetry={() => {
            check.mutate()
          }}
        />
      ) : check.data === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          {intl.formatMessage(sm.checking)}
        </p>
      ) : check.data.ok ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-md border border-status-ok-border bg-status-ok-bg px-3 py-2.5 text-sm text-status-ok-fg"
        >
          <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {intl.formatMessage(m.checkOk)}
        </p>
      ) : (
        <div
          role="alert"
          className="rounded-md border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-sm text-status-danger-fg"
        >
          <strong className="font-semibold">{intl.formatMessage(m.checkProblems)}</strong>
          <ul className="list-disc ps-5">
            {check.data.problems.map((p) => (
              <li key={`${p.approvalId}-${p.code}`}>{p.detail}</li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  )
}

/** "Resolution MCC/2026/001 · MCC 4/2026" with "Open the resolution" (flow AH1), under a committee's decision. */
function ResolutionLine({ note }: { note: NoteEntryView }) {
  const intl = useIntl()
  const number = note.resolution ?? ''
  return (
    <p className="flex flex-wrap items-center gap-x-3 text-sm">
      <span className="font-medium">
        {note.meetingLabel
          ? intl.formatMessage(pdmv.resolution, { number, meeting: note.meetingLabel })
          : intl.formatMessage(pdmv.resolutionOnly, { number })}
      </span>
      {note.resolutionId ? (
        <Link
          to="/resolutions/$resolutionId"
          params={{ resolutionId: note.resolutionId }}
          className="inline-flex items-center underline underline-offset-4 touch:min-h-11"
        >
          {intl.formatMessage(pdm.openResolution)}
        </Link>
      ) : null}
    </p>
  )
}
