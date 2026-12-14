import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { FileText, Lock, MessageSquare, Paperclip, Repeat, CircleCheck, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  compareMemoFileVersionsOptions,
  getMemoOptions,
  listMemoAttachmentsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView, MemoVisitView, SinceChanges, SinceDecision } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { CompareVersions } from '../CompareVersions'
import { FilePreviewDialog } from '../FilePreviewDialog'
import { isolated } from '../memo-fields'
import { useDiff } from '../use-diff'
import { sm, smv } from './since-messages'
import { useVisit } from './useVisit'

/**
 * The reader's own action names the header ("when you returned it") only when it was their last look: acting moves
 * "last seen" to the action's time, so the two are then the same moment, give or take the transaction.
 */
const SAME_LOOK_MS = 2 * 60_000

export interface SinceCardProps {
  memoId: string
  /**
   * On a first visit, say "First time you open it." with the reader's step ("{step}: you {verb}.") instead of
   * nothing: the reading pane's choice (design §8.1). The memo page leaves it out.
   */
  firstTime?: boolean
  /** Read opens the note sheet; without it, Read is a link to the memo page's Note sheet tab. */
  onRead?: () => void
}

/**
 * "Since you last looked" (design §9, §8.1), as E04's reading pane mounts it: it makes the visit itself (`useVisit`).
 * The pane mounts it only once the selection has rested, so running down the list records no visits. A failed or
 * pending visit shows nothing.
 */
export function SinceCard({ memoId, firstTime = false, onRead }: SinceCardProps) {
  const visit = useVisit(memoId)
  return <SinceVisit memoId={memoId} visit={visit.data} firstTime={firstTime} onRead={onRead} />
}

/**
 * The card for a visit made elsewhere: the memo page makes one visit and gives it to both the card and the note sheet's
 * New tags. Nothing until the visit has answered, and nothing when it failed (`visit` undefined).
 */
export function SinceVisit({
  memoId,
  visit,
  firstTime = false,
  onRead,
}: {
  memoId: string
  visit: MemoVisitView | undefined
} & Omit<SinceCardProps, 'memoId'>) {
  if (!visit) return null
  if (!visit.previousSeenAt) return firstTime ? <FirstTime memoId={memoId} /> : null
  if (!visit.changes) return null
  return <Changes memoId={memoId} since={visit.previousSeenAt} changes={visit.changes} onRead={onRead} />
}

/** What the reader is asked to do here, for "{step}: you {verb}.": the task's role, and for a decision its kind. */
function verbOf(view: MemoView): string {
  const task = view.myTask
  if (!task) return 'other'
  if (task.role !== 'DECIDE') return task.role
  if (view.allowedActions.includes('RECOMMEND')) return 'RECOMMEND'
  if (view.allowedActions.includes('APPROVE')) return 'APPROVE'
  return 'other'
}

function FirstTime({ memoId }: { memoId: string }) {
  const intl = useIntl()
  const memo = useQuery(getMemoOptions({ path: { id: memoId } }))
  const step = memo.data?.myTask?.stepName
  return (
    <p className="rounded-lg border bg-muted/40 px-3 py-2.5 text-[0.8125rem] text-text-1">
      {intl.formatMessage(sm.firstTime)}
      {memo.data && step ? <> {intl.formatMessage(smv.step, { step, verb: verbOf(memo.data) })}</> : null}
    </p>
  )
}

/** One line of the card: an icon tile, the line and its detail, and an optional button. */
function Line({
  icon: Icon,
  title,
  detail,
  action,
}: {
  icon: LucideIcon
  title: ReactNode
  detail?: ReactNode
  action?: ReactNode
}) {
  return (
    <li className="flex items-center gap-2.5 border-t py-2">
      <span
        aria-hidden="true"
        className="flex size-7 shrink-0 items-center justify-center rounded-md bg-info-bg text-info-fg"
      >
        <Icon className="size-3.5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-[0.8125rem] font-medium">{title}</span>
        {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
      </span>
      {action ? <span className="shrink-0">{action}</span> : null}
    </li>
  )
}

/** "Mahmud Karim and Sadia Islam recommended it; Farhana Rahman returned it": the decisions by kind, in order. */
function decidedSentence(intl: ReturnType<typeof useIntl>, decisions: SinceDecision[]): string {
  const byKind = new Map<string, string[]>()
  for (const d of decisions) {
    const names = byKind.get(d.kind) ?? []
    if (!names.includes(d.by.name)) names.push(d.by.name)
    byKind.set(d.kind, names)
  }
  return [...byKind]
    .map(([kind, names]) => intl.formatMessage(smv.decided, { names: intl.formatList(names), kind }))
    .join('; ')
}

function Changes({
  memoId,
  since,
  changes,
  onRead,
}: {
  memoId: string
  since: string
  changes: SinceChanges
  onRead?: () => void
}) {
  const intl = useIntl()
  const [comparing, setComparing] = useState(false)
  const [previewing, setPreviewing] = useState<{ id: string; title: string }>()
  const time = (at: string) => intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' })
  const mine = changes.mine
  const lastLook =
    mine && Math.abs(new Date(since).getTime() - new Date(mine.at).getTime()) <= SAME_LOOK_MS ? mine : undefined
  const header = intl.formatMessage(smv.header, {
    date: intl.formatDate(lastLook?.at ?? since, { dateStyle: 'medium' }),
    kind: lastLook?.kind ?? 'other',
  })
  const document = changes.document
  const decided = decidedSentence(intl, changes.decisions)
  const notes = changes.notes
  const read = (count: number) =>
    onRead ? (
      <Button variant="outline" size="sm" aria-label={intl.formatMessage(smv.readLabel, { count })} onClick={onRead}>
        {intl.formatMessage(sm.read)}
      </Button>
    ) : (
      <Button
        variant="outline"
        size="sm"
        aria-label={intl.formatMessage(smv.readLabel, { count })}
        render={<Link to="/memos/$memoId" params={{ memoId }} search={{ tab: 'notes' }} />}
      >
        {intl.formatMessage(sm.read)}
      </Button>
    )

  return (
    <section
      aria-labelledby={`since-${memoId}`}
      className="flex flex-col gap-2 rounded-lg border border-border-strong bg-card px-4 py-3.5 text-card-foreground shadow-xs"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h2 id={`since-${memoId}`} className="text-sm font-semibold">
          {intl.formatMessage(sm.title)}
        </h2>
        <span className="text-xs text-muted-foreground">{header}</span>
      </div>
      {mine?.remark ? (
        <p className="rounded-md bg-muted/60 px-2.5 py-2 text-[0.8125rem] text-text-1">
          {intl.formatMessage(smv.asked, { remark: isolated(mine.remark) })}
        </p>
      ) : null}
      <ul className="flex flex-col">
        {changes.resubmissions.map((r) => (
          <Line
            key={`r-${r.at}`}
            icon={Repeat}
            title={intl.formatMessage(smv.resubmitted, { name: isolated(r.by.name), time: isolated(time(r.at)) })}
            detail={r.remark ? intl.formatMessage(smv.quoted, { remark: isolated(r.remark) }) : undefined}
          />
        ))}
        {document ? (
          <Line
            icon={FileText}
            title={
              document.from != null
                ? intl.formatMessage(smv.document, { from: document.from, to: document.to })
                : intl.formatMessage(smv.documentFirst, { to: document.to })
            }
            detail={
              document.from != null ? (
                <DocumentChanges memoId={memoId} fileId={document.fileId} from={document.from} to={document.to} />
              ) : undefined
            }
            action={
              document.from != null ? (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={intl.formatMessage(smv.compareLabel, { from: document.from, to: document.to })}
                  onClick={() => {
                    setComparing(true)
                  }}
                >
                  {intl.formatMessage(sm.compare)}
                </Button>
              ) : undefined
            }
          />
        ) : null}
        {changes.attachments.map((a) => (
          <Line
            key={a.id}
            icon={Paperclip}
            title={intl.formatMessage(sm.attachmentAdded)}
            detail={a.title}
            action={
              <Button
                variant="outline"
                size="sm"
                aria-label={intl.formatMessage(smv.previewLabel, { title: a.title })}
                onClick={() => {
                  setPreviewing(a)
                }}
              >
                {intl.formatMessage(sm.preview)}
              </Button>
            }
          />
        ))}
        {changes.restrictedAttachments > 0 ? (
          <Line icon={Lock} title={intl.formatMessage(smv.restricted, { count: changes.restrictedAttachments })} />
        ) : null}
        {notes ? (
          <Line
            icon={MessageSquare}
            title={intl.formatMessage(smv.notes, { count: notes.count })}
            detail={decided || intl.formatList(notes.authors.map((a) => a.name))}
            action={read(notes.count)}
          />
        ) : decided ? (
          <Line icon={CircleCheck} title={decided} />
        ) : null}
        {changes.closedAt ? (
          <Line icon={CircleCheck} title={intl.formatMessage(smv.closed, { time: time(changes.closedAt) })} />
        ) : null}
      </ul>
      {comparing && document ? (
        <CompareVersions
          memoId={memoId}
          fileId={document.fileId}
          versions={document.to}
          from={document.from ?? undefined}
          onClose={() => {
            setComparing(false)
          }}
        />
      ) : null}
      {previewing ? (
        <AttachmentPreview
          memoId={memoId}
          attachmentId={previewing.id}
          title={previewing.title}
          onClose={() => {
            setPreviewing(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/** "{n} changes" between the two versions, as Compare counts them; nothing while counting or when no text is known. */
function DocumentChanges({ memoId, fileId, from, to }: { memoId: string; fileId: string; from: number; to: number }) {
  const intl = useIntl()
  const compared = useQuery(compareMemoFileVersionsOptions({ path: { id: memoId, fileId }, query: { from, to } }))
  const older = compared.data?.from
  const newer = compared.data?.to
  const ready = older?.state === 'DONE' && newer?.state === 'DONE'
  const diff = useDiff(ready ? (older.text ?? undefined) : undefined, ready ? (newer.text ?? undefined) : undefined)
  return diff?.compared ? intl.formatMessage(smv.changes, { count: diff.changes }) : null
}

/** Preview of an attachment the card names: its file and version come from the memo's attachments. */
function AttachmentPreview({
  memoId,
  attachmentId,
  title,
  onClose,
}: {
  memoId: string
  attachmentId: string
  title: string
  onClose: () => void
}) {
  const list = useQuery(listMemoAttachmentsOptions({ path: { id: memoId } }))
  const attachment = list.data?.find((a) => a.id === attachmentId)
  if (!attachment?.fileId || !attachment.versionId) return null
  return (
    <FilePreviewDialog
      fileId={attachment.fileId}
      versionId={attachment.versionId}
      title={attachment.title ?? title}
      mediaType={attachment.mediaType ?? ''}
      onClose={onClose}
    />
  )
}
