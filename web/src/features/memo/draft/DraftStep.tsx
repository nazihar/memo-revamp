import { Check } from 'lucide-react'
import { forwardRef, useId, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { SubmitProblems } from '../submit/SubmitProblems'
import { drm } from './draft-messages'

/**
 * One step of the draft (the `Draft` board, 2026-12-13): a numbered card, ticked once done, with its heading, a one-line
 * summary (in the warning colour while the step still needs something) and its action at the end. The open step has a
 * stronger border and shows its body.
 */
export const DraftStep = forwardRef<
  HTMLElement,
  {
    /** Names the step for the page that moves the focus to it. */
    name: string
    n: number
    title: string
    done: boolean
    open: boolean
    summary: ReactNode
    /** The summary says what is still needed. */
    warn?: boolean
    action?: ReactNode
    /** What Submit for approval found wrong with this step. */
    problems?: readonly string[]
    children?: ReactNode
  }
>(function DraftStep({ name, n, title, done, open, summary, warn = false, action, problems = [], children }, ref) {
  const intl = useIntl()
  const id = useId()
  return (
    <li>
      <section
        ref={ref}
        data-step={name}
        aria-labelledby={id}
        tabIndex={-1}
        className={cn(
          'flex scroll-mt-20 flex-col gap-3.5 rounded-lg border bg-card p-4 outline-none',
          open && 'border-ring/60 shadow-sm',
        )}
      >
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex size-7 shrink-0 items-center justify-center rounded-full text-meta font-semibold',
              done
                ? 'bg-primary text-primary-foreground'
                : open
                  ? 'border-2 border-primary'
                  : 'border-[1.5px] border-ring text-muted-foreground',
            )}
          >
            {done ? <Check className="size-4" /> : n}
          </span>
          <div className="flex min-w-0 flex-[1_1_12rem] flex-col gap-0.5 pt-0.5">
            <h2 id={id} className="text-base font-semibold">
              {title}
              <span className="sr-only"> {intl.formatMessage(done ? drm.done : drm.todo)}</span>
            </h2>
            <div
              className={cn('text-sm break-words', warn ? 'font-medium text-status-warn-fg' : 'text-muted-foreground')}
            >
              {summary}
            </div>
          </div>
          {action ? (
            <div className="flex flex-wrap items-center gap-2 max-sm:basis-full max-sm:ps-10">{action}</div>
          ) : null}
        </div>
        <SubmitProblems messages={problems} className="sm:ms-10" />
        {children}
      </section>
    </li>
  )
})
