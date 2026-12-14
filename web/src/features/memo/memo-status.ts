import { Archive, CircleCheck, CircleDashed, CircleMinus, CircleX, Clock3, Undo2, type LucideIcon } from 'lucide-react'
import type { Tone } from '@/components/ui/badge'

export type MemoStatus =
  'DRAFT' | 'IN_REVIEW' | 'RETURNED' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'DISCARDED' | 'CANCELLED' | 'CLOSED'

/**
 * Badge tone per memo status (2026-12-13): in review is blue (with someone, nothing wrong), returned amber (back with
 * the author), approved green, rejected red, every other state grey. The outcome buttons take the same colours.
 */
export const statusTone: Record<MemoStatus, Tone> = {
  DRAFT: 'neutral',
  IN_REVIEW: 'info',
  RETURNED: 'warn',
  APPROVED: 'ok',
  REJECTED: 'danger',
  WITHDRAWN: 'neutral',
  DISCARDED: 'neutral',
  CANCELLED: 'neutral',
  CLOSED: 'neutral',
}

/** The icon beside each status's words, so the state reads without its colour (WCAG 1.4.1, the print and grey screens). */
export const statusIcon: Record<MemoStatus, LucideIcon> = {
  DRAFT: CircleDashed,
  IN_REVIEW: Clock3,
  RETURNED: Undo2,
  APPROVED: CircleCheck,
  REJECTED: CircleX,
  WITHDRAWN: CircleMinus,
  DISCARDED: CircleMinus,
  CANCELLED: CircleMinus,
  CLOSED: Archive,
}
