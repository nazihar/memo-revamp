import { Link } from '@tanstack/react-router'
import { BookOpen, FileText } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { rm, rmv } from './messages'

/** A matter's papers (board R2): each with its pages and, once the room is published, Read in the viewer. */
export function PaperList({
  meetingId,
  itemId,
  papers,
  read,
}: {
  meetingId: string
  itemId: string
  papers: { id: string; title: string; pages?: number | null }[]
  read: boolean
}) {
  const intl = useIntl()
  if (!papers.length) return <p className="text-sm text-muted-foreground">{intl.formatMessage(rm.noPaper)}</p>
  return (
    <ul
      aria-label={intl.formatMessage(rm.papers)}
      className="flex flex-col divide-y divide-hover rounded-lg border bg-background"
    >
      {papers.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-2 px-3 py-2">
          <FileText aria-hidden="true" className="size-4 shrink-0 text-text-2" />
          <span className="min-w-0 flex-1 text-sm" dir="auto">
            {p.title}
          </span>
          {p.pages ? (
            <span className="text-xs text-muted-foreground">{intl.formatMessage(rmv.pages, { count: p.pages })}</span>
          ) : null}
          {read ? (
            <Button
              variant="outline"
              size="sm"
              aria-label={intl.formatMessage(rmv.readPaper, { title: p.title })}
              render={<Link to="/meetings/$meetingId" params={{ meetingId }} search={{ copy: 'mine', item: itemId }} />}
            >
              <BookOpen aria-hidden="true" />
              {intl.formatMessage(rm.read)}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

/** A matter's heading: its number, muted, and its title. */
export function MatterTitle({ id, number, title }: { id?: string; number: string; title: string }) {
  return (
    <h3 id={id} className="text-base leading-[22px] font-semibold">
      <span className="inline-block min-w-5 font-medium text-muted-foreground">{number}</span>
      <span dir="auto">{title}</span>
    </h3>
  )
}

/** The card the matters sit in: "For review", how many, and the list. */
export function ForReview({ meta, children }: { meta: string; children: ReactNode }) {
  const intl = useIntl()
  return (
    <section aria-labelledby="room-for-review" className="flex flex-col rounded-lg border bg-card text-card-foreground">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
        <h2 id="room-for-review" tabIndex={-1} className="text-base font-semibold outline-none">
          {intl.formatMessage(rm.forReview)}
        </h2>
        <span className="text-meta text-muted-foreground">{meta}</span>
      </div>
      {children}
    </section>
  )
}
