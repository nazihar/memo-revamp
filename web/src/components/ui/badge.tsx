// The kit's Badge (redesign E02 T1): shadcn's Badge (shadcn@4.23.1 add badge, style base-nova) with the Rules' tones
// (§6, "meaning, not decoration") and the action status pill (§11). 22 px, 6 px corners, 12 px text; words always, so
// colour never stands alone (WCAG 1.4.1).
import {
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleMinus,
  CircleX,
  Clock3,
  Contrast,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * One colour per meaning, on every page (owner feedback 2026-12-19); an action button takes the colour of the status it
 * leads to (`button.tsx`'s outcome variants):
 * - `neutral`: not started, or ended with no verdict: Draft, Closed, Withdrawn, Discarded, Cancelled, Retired,
 *   Inactive, Dissolved, Deactivated, Ended.
 * - `info`: under way or with someone, nothing wrong: In review, Scheduled, In progress, Waiting for triage,
 *   Circulated, Awaiting the chair, Invited, Starts later, Planned, Importing, Queued (the blue of the Submit button).
 * - `warn`: needs attention: Returned, Deferred, Due soon, Late, Awaiting a ruling, Not marked as held, Vacant.
 * - `ok`: a good outcome, or in force: Approved, Accepted, Decided, Held, Published, Active, In office, Sent.
 * - `danger`: a bad outcome or a failure: Rejected, Declined, Locked, Suspended, Failed, Void, Not delivered.
 * - `overdue`: pale red with its warning triangle, for overdue only (feature updates, item 14: no longer solid).
 * - `now`: the item being discussed in a live meeting. The only solid badge: one item has it at a time.
 * - `muted`: a label, not a status (For noting, Built-in, a classification, a step type): grey, smaller, no icon.
 *
 * A status always shows its tone's icon (the owner's rule, 2026-12-19); a label is always `muted`, so a badge with
 * no icon reads as a label at a glance.
 */
export type Tone = 'neutral' | 'info' | 'warn' | 'ok' | 'danger' | 'overdue' | 'now' | 'muted'

const tones: Record<Tone, { className: string; icon: LucideIcon | null }> = {
  neutral: { className: 'border-border bg-status-neutral-bg text-text-2', icon: CircleMinus },
  info: { className: 'border-info-border bg-info-bg text-info-fg', icon: Clock3 },
  warn: { className: 'border-status-warn-border bg-status-warn-bg text-status-warn-fg', icon: CircleDot },
  ok: { className: 'border-status-ok-border bg-status-ok-bg text-status-ok-fg', icon: CircleCheck },
  danger: { className: 'border-status-danger-border bg-status-danger-bg text-status-danger-fg', icon: CircleX },
  overdue: {
    className: 'border-status-danger-border bg-status-danger-bg text-status-danger-fg',
    icon: TriangleAlert,
  },
  now: { className: 'border-foreground bg-foreground text-background', icon: null },
  muted: { className: 'min-h-5 border-transparent bg-muted px-1.5 text-xs text-foreground', icon: null },
}

/**
 * A status chip. [icon] replaces the tone's icon, or `null` leaves it out; the icon is decoration (the words say it).
 */
export function Badge({
  tone,
  icon,
  unmarked = false,
  children,
  className,
}: {
  tone: Tone
  icon?: LucideIcon | null
  /** Leaves out `data-tone`: on the memo page that marks the one status badge in the header, which the journeys find. */
  unmarked?: boolean
  children: ReactNode
  className?: string
}) {
  const look = tones[tone]
  const Icon = icon === undefined ? look.icon : icon
  return (
    <span
      data-slot="badge"
      data-tone={unmarked ? undefined : tone}
      className={cn(
        'inline-flex min-h-[22px] w-fit shrink-0 items-center gap-1 rounded-sm border px-2 text-xs leading-4 font-medium',
        look.className,
        className,
      )}
    >
      {Icon ? <Icon aria-hidden="true" className="size-3.5 shrink-0" /> : null}
      {children}
    </span>
  )
}

/**
 * The action status pill (Rules §11): ▲ Overdue / Off track (red), ● Due soon / At risk / No recent update (amber),
 * ✓ On track (green), ◐ Marked done (blue), Closed and Cancelled (grey), Draft (dashed). A key sits under every
 * list of them (`RagKey`).
 */
export type PillTone = 'red' | 'amber' | 'green' | 'blue' | 'grey' | 'draft'

export const pillLooks: Record<PillTone, { className: string; icon: LucideIcon }> = {
  red: { className: 'border-status-danger-border bg-status-danger-bg text-status-danger-fg', icon: TriangleAlert },
  amber: { className: 'border-status-warn-border bg-status-warn-bg text-status-warn-fg', icon: CircleDot },
  green: { className: 'border-status-ok-border bg-status-ok-bg text-status-ok-fg', icon: CircleCheck },
  blue: { className: 'border-info-fg/30 bg-info-bg text-info-fg', icon: Contrast },
  grey: { className: 'border-border bg-status-neutral-bg text-status-neutral-fg', icon: CircleCheck },
  draft: { className: 'border-dashed border-border-strong text-muted-foreground', icon: CircleDashed },
}

/** [size] `lg` is for the room pages (Rules §11: larger type, 44 px buttons). */
export function StatusPill({
  tone,
  icon,
  size = 'sm',
  children,
  className,
  ...rest
}: {
  tone: PillTone
  icon?: LucideIcon
  size?: 'sm' | 'lg'
  children: ReactNode
  className?: string
} & Record<`data-${string}`, string>) {
  const look = pillLooks[tone]
  const Icon = icon ?? look.icon
  return (
    <span
      data-slot="status-pill"
      data-pill={tone}
      className={cn(
        'inline-flex w-fit shrink-0 items-center rounded-sm border font-medium',
        size === 'lg' ? 'min-h-8 gap-1.5 px-3 text-base' : 'min-h-[22px] gap-1 px-2 text-xs leading-4',
        look.className,
        className,
      )}
      {...rest}
    >
      <Icon aria-hidden="true" className={cn('shrink-0', size === 'lg' ? 'size-5' : 'size-3.5')} />
      {children}
    </span>
  )
}
