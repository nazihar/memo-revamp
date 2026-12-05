import type { IntlShape } from 'react-intl'
import type { AttachmentView, HistoryRound, MemoView, StepProgressView } from '@/api/generated/types.gen'
import { cm, cmv } from './aside-messages'

/*
 * The words the right column's cards share (redesign E05 T11, design §6): the due words (Rules §7), the step's times,
 * and the step the reader is at.
 */

const DAY = 86_400_000

/** Whole calendar days from [from] to [to], on the browser's calendar. */
function daysBetween(from: Date, to: Date): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime()
  return Math.round((end - start) / DAY)
}

/**
 * The due words (Rules §7, as Home writes them): "Overdue 1 day" (or "Overdue since 09:00" on the day), "Due today,
 * 17:00", "Due tomorrow", "Due in 3 days", then "Due 28 Nov".
 */
export function dueWords(intl: IntlShape, dueAt: string, now: Date = new Date()): string {
  const due = new Date(dueAt)
  const time = intl.formatTime(due, { hour: '2-digit', minute: '2-digit' })
  if (due.getTime() < now.getTime()) {
    const days = daysBetween(due, now)
    return days < 1 ? intl.formatMessage(cmv.overdueSince, { time }) : intl.formatMessage(cmv.overdueDays, { days })
  }
  const days = daysBetween(now, due)
  if (days < 1) return intl.formatMessage(cmv.dueToday, { time })
  if (days === 1) return intl.formatMessage(cm.dueTomorrow)
  if (days < 7) return intl.formatMessage(cmv.dueInDays, { days })
  return intl.formatMessage(cmv.dueOn, { date: intl.formatDate(due, { day: 'numeric', month: 'short' }) })
}

/** "15 Nov, 10:22": a step's time, as the boards write it. */
export function stepTime(intl: IntlShape, at: string): string {
  return intl.formatDate(at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** "10 Nov": a step's day. */
export function stepDay(intl: IntlShape, at: string): string {
  return intl.formatDate(at, { day: 'numeric', month: 'short' })
}

/**
 * The step the memo is at: the current step [me] holds when there is one (a parallel route can have several), else the
 * first current step.
 */
export function currentStep(view: Pick<MemoView, 'progress'>, me: string | undefined): StepProgressView | undefined {
  const current = view.progress.filter((s) => s.state === 'CURRENT')
  return current.find((s) => me !== undefined && s.who.some((w) => w.id === me)) ?? current[0]
}

/** "{step} · step {n} of {m}", or the step's name alone when the route's progress does not place it. */
export function stepLine(intl: IntlShape, view: MemoView, me: string | undefined): string | undefined {
  const step = currentStep(view, me)
  const name = view.myTask?.stepName ?? step?.title
  if (!name) return undefined
  return step ? intl.formatMessage(cmv.stepOf, { step: name, n: step.ordinal, m: step.of }) : name
}

/** Within this of the return, a change to the memo row is the return's own (the same transaction). */
const SAME_MOMENT_MS = 2000

/** What changed since the memo came back (design §6): each line ticked or not. */
export interface SinceReturn {
  /** The version that was returned, and the one there is now. */
  document: { changed: boolean; returned: number | undefined; now: number | undefined }
  /** Attachments added after the return. */
  attachments: number
  /** The details or the approvers changed after the return. */
  details: boolean
}

/**
 * What changed since the latest return (design §6, Back with you): the document against the version the return was
 * given on, the attachments added after it (`addedAt`), and whether the details or the approvers moved. The last is
 * read from the memo row: editing the details or the route touches it, and nothing else after a return does but an
 * upload or a change of copies; an upload is told apart by its own time. Undefined until the history has loaded or when
 * it holds no return.
 */
export function sinceReturn(
  view: Pick<MemoView, 'document' | 'updatedAt'>,
  history: HistoryRound[] | undefined,
  attachments: AttachmentView[] | undefined,
): SinceReturn | undefined {
  const returned = history
    ?.flatMap((round) => round.actions)
    .filter((a) => a.kind === 'RETURN')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
  if (!returned) return undefined
  const at = new Date(returned.occurredAt).getTime()
  const returnedVersion = returned.documentNumber ?? undefined
  const now = view.document?.number
  const documentChanged = now !== undefined && returnedVersion !== undefined && now > returnedVersion
  const added = (attachments ?? []).filter((a) => a.addedAt && new Date(a.addedAt).getTime() > at).length
  const updated = new Date(view.updatedAt).getTime()
  const byUpload =
    documentChanged && view.document
      ? Math.abs(updated - new Date(view.document.uploadedAt).getTime()) < SAME_MOMENT_MS
      : false
  return {
    document: { changed: documentChanged, returned: returnedVersion, now },
    attachments: added,
    details: updated - at > SAME_MOMENT_MS && !byUpload,
  }
}
