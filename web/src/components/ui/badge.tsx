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
 * - `neutral`: Draft, Withdrawn, Discarded, Cancelled, Closed.
 * - `info`: In review: with someone, nothing wrong (2026-12-13: the blue of the Submit button).
 * - `warn`: Returned, Due soon.
 * - `ok`: Approved.
 * - `danger`: Rejected.
 * - `overdue`: solid red, kept for overdue only — the one thing that needs action now.
 * - `muted`: note actions, classification; smaller, no icon.
 */
export type Tone = 'neutral' | 'info' | 'warn' | 'ok' | 'danger' | 'overdue' | 'muted'

const tones: Record<Tone, { className: string; icon: LucideIcon | null }> = {
  neutral: { className: 'border-border text-text-2', icon: CircleMinus },
  info: { className: 'border-info-border bg-info-bg text-info-fg', icon: Clock3 },
  warn: { className: 'border-status-warn-border bg-status-warn-bg text-status-warn-fg', icon: CircleDot },
  ok: { className: 'border-status-ok-border bg-status-ok-bg text-status-ok-fg', icon: CircleCheck },
  danger: { className: 'border-status-danger-border bg-status-danger-bg text-status-danger-fg', icon: CircleX },
  overdue: { className: 'border-destructive bg-destructive text-destructive-foreground', icon: TriangleAlert },
  muted: { className: 'min-h-5 border-transparent bg-muted px-1.5 text-[11px] text-foreground', icon: null },
}

/**
 * A status chip. [icon] replaces the tone's icon, or `null` leaves it out; the icon is decoration (the words say it).
 */
export function Badge({
  tone,
  icon,
  children,
  className,
}: {
  tone: Tone
  icon?: LucideIcon | null
  children: ReactNode
  className?: string
}) {
  const look = tones[tone]
  const Icon = icon === undefined ? look.icon : icon
  return (
    <span
      data-slot="badge"
      data-tone={tone}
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
 * ✓ On track (green), ◐ Done, to be verified (blue), Closed and Cancelled (grey), Draft (dashed). A key sits under every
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
        'inline-flex w-fit shrink-0 items-center rounded-full border font-medium',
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
