// The version model the admin editors share (redesign E07 T1, Rules §9 "Versions and review"): memo types, workflows,
// the delegation of authority and committee types each have versions that are drafted, reviewed by a second
// administrator, published and retired. Each API's version view fits `VersionInfo` as it is.
import type { IntlShape } from 'react-intl'
import type { Tone } from '@/components/ui/badge'
import { adminKitMessages as m } from './admin-kit-messages'

export type VersionState = 'DRAFT' | 'IN_REVIEW' | 'PUBLISHED' | 'RETIRED'

/** A person as each version view names them (`Named`, `Person`, `PersonRef`). */
export interface VersionPerson {
  id?: string | null
  name: string
}

/** What the shell reads from a version; every field but the number and the state may be missing. */
export interface VersionInfo {
  number: number
  state: VersionState
  createdBy?: VersionPerson | null
  createdAt?: string | null
  submittedBy?: VersionPerson | null
  submittedAt?: string | null
  reviewedBy?: VersionPerson | null
  reviewedAt?: string | null
  publishedAt?: string | null
  /** The reviewer's remark: on a draft, why it was sent back. */
  reviewRemark?: string | null
}

/** Draft grey, In review amber, Published green, Retired grey (Rules §9). */
export const versionTones: Record<VersionState, Tone> = {
  DRAFT: 'neutral',
  IN_REVIEW: 'warn',
  PUBLISHED: 'ok',
  RETIRED: 'neutral',
}

const stateMessages = {
  DRAFT: m.stateDraft,
  IN_REVIEW: m.stateInReview,
  PUBLISHED: m.statePublished,
  RETIRED: m.stateRetired,
} as const

export function versionStateLabel(intl: IntlShape, state: VersionState): string {
  return intl.formatMessage(stateMessages[state])
}

/** Only a draft can change, and only for someone who may manage it; `locked` (built-in) stops every change. */
export function versionEditable(state: VersionState, canManage: boolean, locked = false): boolean {
  return state === 'DRAFT' && canManage && !locked
}

/** The version open for change, if any: a draft or a version in review (there is at most one). */
export function openVersionOf(versions: readonly { number: number; state: VersionState }[]): number | undefined {
  return versions.find((v) => v.state === 'DRAFT' || v.state === 'IN_REVIEW')?.number
}

/** "16 Nov 2026" in the reader's language and zone (day first in English too, as `lib/day` writes days). */
export function versionDate(intl: IntlShape, iso: string): string {
  const locale = intl.locale.split('-')[0] === 'en' ? 'en-GB' : intl.locale
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
}
