import { useQuery } from '@tanstack/react-query'
import { getMemoHistoryOptions, listMemoAttachmentsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { sinceReturn, type SinceReturn } from '../aside/steps'

/**
 * What changed since the memo came back ([sinceReturn]), from the history and the attachments the page reads anyway:
 * Back with you ticks it, and the `Returned` board marks each part of the Overview with it. Undefined while loading.
 */
export function useSinceReturn(view: MemoView, enabled = true): SinceReturn | undefined {
  const history = useQuery({ ...getMemoHistoryOptions({ path: { id: view.id } }), enabled })
  const attachments = useQuery({ ...listMemoAttachmentsOptions({ path: { id: view.id } }), enabled })
  return sinceReturn(view, history.data, attachments.data)
}

/** Nothing has changed since the return: the document, the attachments and the details and approvers as returned. */
export function nothingChanged(since: SinceReturn | undefined): boolean {
  return since !== undefined && !since.document.changed && since.attachments === 0 && !since.details
}

/** Who has the first step when the memo is resubmitted: its person, or the step's name. */
export function firstHolder(view: Pick<MemoView, 'progress'>): string | undefined {
  const first = view.progress[0]
  return first ? (first.who[0]?.name ?? first.title) : undefined
}
