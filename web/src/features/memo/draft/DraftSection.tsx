import { useId, type ReactNode } from 'react'

/**
 * One of the draft page's stacked sections (design §10.1, the `Draft` board; no tabs, Rules §5): a region named by its
 * heading, with a lead or a short note beside the heading and an action at its end.
 */
export function DraftSection({
  title,
  note,
  lead,
  action,
  children,
}: {
  title: string
  /** Beside the heading, small ("Word (.docx), up to 25 MB"). */
  note?: string
  /** Under the heading. */
  lead?: string
  /** At the heading's end ("Who approves this?", "Edit"). */
  action?: ReactNode
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 id={id} className="text-base font-semibold">
              {title}
            </h2>
            {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
          </div>
          {lead ? <p className="text-sm text-muted-foreground">{lead}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
