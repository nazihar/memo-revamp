import { CircleCheck, TriangleAlert } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { Button } from '@/components/ui/button'
import { usePhone } from '@/lib/use-media-query'

const messages = defineMessages<{ title: NoMessageValues; none: NoMessageValues; more: { count: number } }>({
  title: { id: 'attention.title', defaultMessage: 'Needs attention' },
  none: { id: 'attention.none', defaultMessage: 'Nothing needs attention.' },
  more: { id: 'attention.more', defaultMessage: 'Show {count, number} more' },
})

export interface AttentionLine {
  key: string
  /** A plain sentence that says the problem. */
  text: ReactNode
  /** The list or page with the details. */
  link?: ReactNode
}

/** How many lines show before "Show 1 more". */
const SHOWN = 5
const SHOWN_ON_PHONES = 2

/**
 * "Needs attention" at the top of a report (feature updates round 2, item 36): a few plain sentences, the most urgent
 * first, each with a link to its details where there is one. With nothing to say it says so, in grey with a tick, so
 * the reader knows it was looked at.
 */
export function NeedsAttention({ lines }: { lines: readonly AttentionLine[] }) {
  const intl = useIntl()
  const phone = usePhone()
  const id = useId()
  const [all, setAll] = useState(false)
  if (lines.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-[10px] border bg-card px-4 py-3 text-sm">
        <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-status-ok-fg" />
        {intl.formatMessage(messages.none)}
      </p>
    )
  }
  const limit = phone ? SHOWN_ON_PHONES : SHOWN
  const shown = all ? lines : lines.slice(0, limit)
  return (
    <section
      aria-labelledby={id}
      className="rounded-[10px] border border-status-warn-border bg-status-warn-bg px-4 py-3 text-sm text-foreground"
    >
      <h2 id={id} className="flex items-center gap-2 pb-2 text-sm font-semibold">
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-status-warn-fg" />
        {intl.formatMessage(messages.title)}
      </h2>
      <ul>
        {shown.map((line) => (
          <li
            key={line.key}
            className="flex flex-col gap-x-4 gap-y-1 border-t border-status-warn-border py-2 sm:flex-row sm:items-baseline sm:justify-between"
          >
            <span className="min-w-0">{line.text}</span>
            {line.link ? <span className="shrink-0">{line.link}</span> : null}
          </li>
        ))}
      </ul>
      {shown.length < lines.length ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-1"
          onClick={() => {
            setAll(true)
          }}
        >
          {intl.formatMessage(messages.more, { count: lines.length - shown.length })}
        </Button>
      ) : null}
    </section>
  )
}
