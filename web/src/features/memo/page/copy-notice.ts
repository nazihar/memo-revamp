import { useRouterState, type HistoryState } from '@tanstack/react-router'
import { useMemo } from 'react'

/**
 * What a draft made from an earlier memo does not have (owner's update 26), carried to its page in the history entry's
 * state as a new meeting's notice is (`meetings/page/schedule-notice`): not in the address, kept through a reload, and
 * gone for a page opened any other way.
 */
export interface CopyNotice {
  /** The earlier memo's number, or its subject. */
  from: string
  approvers: string[]
  details: string[]
  document: 'copied' | 'failed' | 'none'
}

export function copyNoticeState(notice: CopyNotice): HistoryState & { copyNotice: CopyNotice } {
  return { copyNotice: notice }
}

const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').slice(0, 100) : []

/** A notice read back from history state, which anything may have written: well formed, or null. */
export function parseCopyNotice(value: unknown): CopyNotice | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (typeof raw.from !== 'string' || raw.from === '') return null
  return {
    from: raw.from.slice(0, 300),
    approvers: texts(raw.approvers),
    details: texts(raw.details),
    document: raw.document === 'copied' || raw.document === 'failed' ? raw.document : 'none',
  }
}

/** The notice the draft was opened with, or null. */
export function useCopyNotice(): CopyNotice | null {
  const raw = useRouterState({
    select: (state) => (state.location.state as unknown as { copyNotice?: unknown } | undefined)?.copyNotice,
  })
  return useMemo(() => parseCopyNotice(raw), [raw])
}
