import { CircleCheck, Send } from 'lucide-react'
import { useId, useRef } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { mm } from '../memo-messages'
import { drm, drmv } from './draft-messages'
import type { ReadinessLine } from './readiness'

/**
 * The readiness checklist (design §10.1, the `Draft` board; D14): "Ready to submit", "1 thing before you submit" or
 * "{n} things before you submit", each line ticked or not, with "(done)" or "(to do)" for screen readers. "Submit for
 * approval" stays enabled (Rules §6): while the list is not done, pressing it moves the focus to the list and the note
 * under it says "Finish the list above to submit."; once done it opens the submit dialog.
 */
export function ReadinessChecklist({
  lines,
  firstHolder,
  canSubmit,
  canDiscard,
  onSubmit,
  onDiscard,
}: {
  lines: readonly ReadinessLine[]
  /** Who gets the memo first, for "Goes to {holder} first." */
  firstHolder: string | undefined
  canSubmit: boolean
  canDiscard: boolean
  onSubmit: () => void
  onDiscard: () => void
}) {
  const intl = useIntl()
  const ids = useId()
  const list = useRef<HTMLUListElement>(null)
  const left = lines.filter((l) => !l.done).length
  const note =
    left > 0
      ? intl.formatMessage(drm.notReady)
      : firstHolder
        ? intl.formatMessage(drmv.firstHolder, { holder: firstHolder })
        : intl.formatMessage(drm.readyNote)

  return (
    <section aria-labelledby={`${ids}-title`} className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-1">
        <h2 id={`${ids}-title`} className="text-base font-semibold">
          {intl.formatMessage(drmv.title, { count: left })}
        </h2>
        <p className="text-xs text-muted-foreground">{intl.formatMessage(drm.privacy)}</p>
      </div>
      <ul
        ref={list}
        role="list"
        tabIndex={-1}
        aria-labelledby={`${ids}-title`}
        className="flex flex-col gap-3 rounded-md"
      >
        {lines.map((line) => (
          <li key={line.key} className="flex items-start gap-2.5">
            {line.done ? (
              <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-ok-fg" />
            ) : (
              <span aria-hidden="true" className="mt-0.5 size-4 shrink-0 rounded-full border-[1.5px] border-ring" />
            )}
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-medium">
                {line.title}
                <span className="sr-only"> {intl.formatMessage(line.done ? drm.done : drm.todo)}</span>
              </span>
              <span className="text-xs break-words text-muted-foreground">{line.text}</span>
            </span>
          </li>
        ))}
      </ul>
      {canSubmit ? (
        <div className="flex flex-col gap-1.5">
          <Button
            className="w-full"
            aria-describedby={`${ids}-note`}
            onClick={() => {
              if (left > 0) list.current?.focus()
              else onSubmit()
            }}
          >
            <Send aria-hidden="true" />
            {intl.formatMessage(drm.submit)}
          </Button>
          <p id={`${ids}-note`} className="text-xs text-muted-foreground">
            {note}
          </p>
        </div>
      ) : null}
      {canDiscard ? (
        <Button variant="ghost" className="self-start" onClick={onDiscard}>
          {intl.formatMessage(mm.actionDiscard)}
        </Button>
      ) : null}
    </section>
  )
}
