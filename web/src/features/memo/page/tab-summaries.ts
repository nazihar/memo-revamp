import type { IntlShape } from 'react-intl'
import type { LinkRequest, MemoView } from '@/api/generated/types.gen'
import { referenceOf } from '../memo-fields'
import { linkKinds, tm } from '../parts-messages'
import type { MemoTab } from './memo-page-state'

type LinkKind = NonNullable<LinkRequest['kind']>

/** The kinds in the order the boards list them: what the memo follows up first. */
export const LINK_ORDER: Record<LinkKind, number> = { FOLLOWS_UP: 0, REFERS_TO: 1, SUPERSEDES: 2 }

/** The tabs' counts (design §4.3, from `MemoView.counts`): shown only above zero; History has none. */
export function tabCounts(view: MemoView): Partial<Record<MemoTab, number>> {
  return { notes: view.counts.notes, attachments: view.counts.attachments, links: view.counts.links }
}

function day(intl: IntlShape, at: string): string {
  return intl.formatDate(at, { day: 'numeric', month: 'short' })
}

/**
 * The one-line summaries of the phone rows of a returned or ended memo (design §4.5): "8 notes over 2 rounds",
 * "3 files", "Follows up CR/2025/0388" (the first link), "Submitted 11 Nov · rejected 17 Nov" or "Returned 10 Nov".
 * [returnedAt] is when it was returned, from the history.
 */
export function tabSummaries(
  intl: IntlShape,
  view: MemoView,
  returnedAt: string | undefined,
): Partial<Record<MemoTab, string>> {
  const { notes, noteRounds, attachments } = view.counts
  const first = [...view.links].sort((a, b) => LINK_ORDER[a.kind] - LINK_ORDER[b.kind])[0]
  const from = view.linkedFrom[0]
  const links = first
    ? `${intl.formatMessage(linkKinds[first.kind])} ${referenceOf(intl, first.reference)}`
    : from
      ? intl.formatMessage(tm.linkedFromSummary, { reference: referenceOf(intl, from.reference) })
      : intl.formatMessage(tm.noLinks)
  return {
    notes:
      noteRounds > 1
        ? intl.formatMessage(tm.notesOverRounds, { count: notes, rounds: noteRounds })
        : intl.formatMessage(tm.notesSummary, { count: notes }),
    attachments: intl.formatMessage(tm.filesSummary, { count: attachments }),
    links,
    history: historySummary(intl, view, returnedAt),
  }
}

function historySummary(intl: IntlShape, view: MemoView, returnedAt: string | undefined): string | undefined {
  if (view.status === 'RETURNED' && returnedAt)
    return intl.formatMessage(tm.returnedOn, { date: day(intl, returnedAt) })
  const submitted = view.submittedAt ? day(intl, view.submittedAt) : undefined
  const ended = view.endedAt ? day(intl, view.endedAt) : undefined
  if (submitted && ended) return intl.formatMessage(tm.submittedEnded, { submitted, status: view.status, ended })
  if (ended) return intl.formatMessage(tm.ended, { status: view.status, ended })
  return submitted ? intl.formatMessage(tm.submitted, { date: submitted }) : undefined
}
