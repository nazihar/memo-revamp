import type { LucideIcon } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import { cn } from '@/lib/utils'
import { STATE_BOX, STATE_EDGE, STATE_TEXT, type StateTone } from './state-tones'

/**
 * "Where it stands" (the paper's, the agenda's and the meeting's boards, 2026-12-16): an icon tile in the tone, a title
 * in semibold, one or more lines at 14 px, an optional [action] at the end of the first row (full width on phones),
 * and under it whatever the page adds ([children]: answers, a note, facts). Named by [label] as a region.
 */
export function StateBanner({
  label,
  tone,
  icon: Icon,
  title,
  lines = [],
  action,
  children,
  className,
  titleRef,
}: {
  label: string
  tone: StateTone
  icon: LucideIcon
  title: ReactNode
  lines?: ReactNode[]
  action?: ReactNode
  children?: ReactNode
  className?: string
  /** The title, to move focus to after an action changed it (it is then focusable by script). */
  titleRef?: Ref<HTMLParagraphElement>
}) {
  return (
    <section
      aria-label={label}
      className={cn('flex flex-col gap-2.5 rounded-lg border px-4 py-3.5 max-sm:p-3', STATE_BOX[tone], className)}
    >
      <div className="flex flex-wrap items-start gap-3.5 max-sm:gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-md border bg-card max-sm:size-8',
            STATE_EDGE[tone],
            STATE_TEXT[tone],
          )}
        >
          <Icon className="size-[18px] max-sm:size-4" />
        </span>
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
          <p
            ref={titleRef}
            tabIndex={titleRef ? -1 : undefined}
            className="text-[0.9375rem] leading-[22px] font-semibold outline-none max-sm:text-sm max-sm:leading-5"
          >
            {title}
          </p>
          {lines.map((line, i) => (
            <p key={i} className="text-sm text-text-2">
              {line}
            </p>
          ))}
        </div>
        {action ? <div className="shrink-0 max-sm:w-full max-sm:*:w-full">{action}</div> : null}
      </div>
      {children}
    </section>
  )
}
