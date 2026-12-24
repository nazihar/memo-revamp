import { Lock, Send } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { mm } from '../memo-messages'
import { drm, drmv } from './draft-messages'
import type { ReadinessLine } from './readiness'

/**
 * The draft's submit panel (the `Draft` board, 2026-12-13): "{n} steps left" or "Ready to submit", a bar per step, what
 * is still to do, and Submit for approval, which stays enabled (Rules §6): pressed early it opens the first step still
 * to do. Then who gets the memo first, who can see the draft, and Discard draft. On phones it is a bar at the bottom of
 * the screen with the count and Submit; Discard moves to the page.
 */
export function SubmitPanel({
  lines,
  firstHolder,
  canSubmit,
  canDiscard,
  bar = false,
  checking = false,
  onSubmit,
  onUnfinished,
  onDiscard,
}: {
  lines: readonly ReadinessLine[]
  /** Who gets the memo first, for "Goes to {holder} first." */
  firstHolder: string | undefined
  canSubmit: boolean
  canDiscard: boolean
  /** The phone's bottom bar. */
  bar?: boolean
  /** Submit was pressed and the check is on its way. */
  checking?: boolean
  onSubmit: () => void
  /** Submit pressed while a step is still to do: open it. */
  onUnfinished: (line: ReadinessLine) => void
  onDiscard: () => void
}) {
  const intl = useIntl()
  const ids = useId()
  const todo = lines.filter((l) => !l.done)
  const left = todo.length
  const press = () => {
    // A line the author cannot fix (advisory) does not stop the submit; the step says why the memo would wait.
    const first = todo.find((l) => !l.advisory)
    if (first) onUnfinished(first)
    else onSubmit()
  }
  const bars = (
    <span aria-hidden="true" className="flex gap-1">
      {lines.map((l) => (
        <span key={l.key} className={cn('h-1 flex-1 rounded-full', l.done ? 'bg-primary' : 'bg-border')} />
      ))}
    </span>
  )
  const title = intl.formatMessage(drmv.stepsLeft, { count: left })

  if (bar) {
    return (
      // The decision bar's slot: what the browser scrolls to, a focused control included, stops above it.
      <div
        data-slot="decision-bar"
        className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur"
      >
        <span className="flex w-28 shrink-0 flex-col gap-1.5">
          <span className="text-sm font-semibold" role="status">
            {title}
          </span>
          {bars}
        </span>
        {canSubmit ? (
          <Button className="h-11 flex-1" variant={left > 0 ? 'outline' : 'submit'} disabled={checking} onClick={press}>
            {intl.formatMessage(drm.submit)}
          </Button>
        ) : null}
      </div>
    )
  }

  const note = todo.some((l) => !l.advisory)
    ? intl.formatMessage(drm.pressToFinish)
    : firstHolder
      ? intl.formatMessage(drmv.firstHolder, { holder: firstHolder })
      : undefined

  return (
    <section
      aria-labelledby={`${ids}-title`}
      className="flex flex-col gap-4 rounded-lg border bg-card p-4 lg:sticky lg:top-16"
    >
      <div className="flex flex-col gap-2">
        <h2 id={`${ids}-title`} className="text-base font-semibold">
          {/* Announced as it changes, and still a heading the panel is named by. */}
          <span role="status">{title}</span>
        </h2>
        {bars}
        <p className="text-sm text-muted-foreground">
          {left > 0
            ? intl.formatMessage(drmv.stillToDo, { steps: intl.formatList(todo.map((l) => l.title)) })
            : intl.formatMessage(drm.allDone)}
        </p>
      </div>
      {canSubmit ? (
        <div className="flex flex-col gap-1.5">
          <Button
            variant="submit"
            className="w-full"
            {...(note ? { 'aria-describedby': `${ids}-note` } : {})}
            disabled={checking}
            onClick={press}
          >
            <Send aria-hidden="true" />
            {intl.formatMessage(drm.submit)}
          </Button>
          {note ? (
            <p id={`${ids}-note`} className="text-xs text-muted-foreground">
              {note}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Lock aria-hidden="true" className="mt-px size-3.5 shrink-0" />
        {intl.formatMessage(drm.privacy)}
      </p>
      {canDiscard ? (
        <>
          <hr />
          <Button variant="outline" className="self-start text-destructive hover:text-destructive" onClick={onDiscard}>
            {intl.formatMessage(mm.actionDiscard)}
          </Button>
        </>
      ) : null}
    </section>
  )
}
