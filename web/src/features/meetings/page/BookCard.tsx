import { BookOpen, ChevronDown, UserRound } from 'lucide-react'
import { useEffect, useId } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import type { MeetingResponse, MyBookResponse } from '@/api/generated/types.gen'
import { issuedOn, policyLine } from '@/components/doc-viewer/book-viewer-messages'
import { Button } from '@/components/ui/button'
import { CardFrame } from '@/features/memo/aside/state-card'
import { bk } from './book-messages'
import { changedNumbers, policyOf, useBookViewer, useMyBook } from './my-book'

/** The card's own words (Phase 5 E03 T5, board B1), in the `meetingPage` catalogue part. */
const mc = defineMessages({
  title: { id: 'meetingPage.book.mine.title', defaultMessage: 'Your board book' },
  preparing: {
    id: 'meetingPage.book.mine.preparing',
    defaultMessage: 'Your book is being prepared. We will tell you when it is ready.',
  },
  seeChanged: { id: 'meetingPage.book.mine.seeChanged', defaultMessage: 'See what changed' },
  earlierNote: {
    id: 'meetingPage.book.mine.earlierNote',
    defaultMessage: 'Earlier versions can be read and searched, not printed or downloaded.',
  },
})

const mcv = defineMessages<{
  ready: { revision: number; pages: number; date: string }
  changed: { count: number; items: string }
  earlier: { count: number }
  earlierLine: { revision: number; date: string }
  openEarlier: { revision: number }
}>({
  ready: {
    id: 'meetingPage.book.mine.ready',
    defaultMessage: 'Revision {revision} · {pages, plural, one {# page} other {# pages}} · issued {date}',
  },
  changed: {
    id: 'meetingPage.book.mine.changed',
    defaultMessage:
      '{count, plural, one {Changed since your previous version: item {items}.} other {Changed since your previous version: items {items}.}}',
  },
  earlier: { id: 'meetingPage.book.mine.earlier', defaultMessage: 'Earlier versions ({count})' },
  earlierLine: { id: 'meetingPage.book.mine.earlierLine', defaultMessage: 'Revision {revision} · issued {date}' },
  openEarlier: { id: 'meetingPage.book.mine.openEarlier', defaultMessage: 'Open revision {revision}' },
})

/**
 * The book's line for a reader (E03's words): "Revision 2 · 50 pages · issued …" and the items changed since their
 * previous version, or "Your book is being prepared…"; nothing before there is a book. Director mode's Home and Board
 * books show it with their own Open the book (Phase 5 E08 T4). The `meetingPage` catalogue part must be loaded.
 */
export function BookLine({ mine, className }: { mine: MyBookResponse | undefined; className?: string }) {
  const intl = useIntl()
  if (!mine?.state || mine.state === 'NONE') return null
  if (mine.state === 'PREPARING' || !mine.copy) {
    return <p className={className}>{intl.formatMessage(mc.preparing)}</p>
  }
  const copy = mine.copy
  const numbers = changedNumbers(copy)
  return (
    <div className={className}>
      <p className="font-medium">
        {intl.formatMessage(mcv.ready, {
          revision: copy.revision ?? 0,
          pages: copy.pages ?? 0,
          date: issuedOn(intl, copy.issuedAt),
        })}
      </p>
      {numbers.length ? (
        <p className="text-text-2">
          {intl.formatMessage(mcv.changed, {
            count: numbers.length,
            items: intl.formatList(numbers, { type: 'conjunction' }),
          })}
        </p>
      ) : null}
    </div>
  )
}

const LINK = 'w-fit cursor-pointer text-sm underline underline-offset-2 hover:text-foreground max-sm:min-h-11'

/**
 * "Your board book" above the agenda for the people who read the book (Phase 5 E03 T5, board B1); the officers keep
 * their Board book panel. From `GET …/book/mine`:
 * - NONE: no card (the agenda is not published, or the reader is not among the book's readers);
 * - PREPARING (a failed copy too: members are never told of failures): "Your book is being prepared…";
 * - READY: "Revision 2 · 50 pages · issued 17 Nov 2026", the items changed since their previous version with "See
 *   what changed", Open the book (the primary button), the policy line, and the earlier versions in a disclosure.
 * Opening puts `?copy=mine` (or an earlier copy's id) in the address, so Back closes the viewer. Loaded with the page
 * for readers only, in a chunk of its own.
 */
/**
 * The viewer's code (the host, the viewer, DocPages with PDF.js and its worker, and the notes and marks: `Annotate`, which
 * the viewer otherwise fetched only after the press, E10 T4), fetched once the card says the book is ready, so Open the
 * book waits only for the book's first pages (NFR P2). It is not in the first route's script.
 */
function warmViewer() {
  void Promise.all([
    import('./MyBook'),
    import('@/components/doc-viewer/DocPages'),
    import('@/components/doc-viewer/annotate/Annotate'),
  ]).catch(() => undefined)
}

export default function BookCard({ meeting }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const titleId = useId()
  const mine = useMyBook(meeting.id)
  const viewer = useBookViewer()
  const data = mine.data
  const ready = data?.state === 'READY'
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(warmViewer, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [ready])
  if (!data || data.state === 'NONE' || !data.state) return null
  const title = intl.formatMessage(mc.title)
  if (data.state === 'PREPARING' || !data.copy) {
    return <CardFrame id={titleId} title={title} sub={intl.formatMessage(mc.preparing)} className="print:hidden" />
  }
  const copy = data.copy
  const numbers = changedNumbers(copy)
  const earlier = (data.versions ?? []).filter((v) => v.copyId)
  const policy = policyOf(data)
  return (
    <CardFrame
      id={titleId}
      title={title}
      sub={intl.formatMessage(mcv.ready, {
        revision: copy.revision ?? 0,
        pages: copy.pages ?? 0,
        date: issuedOn(intl, copy.issuedAt),
      })}
      className="text-sm print:hidden"
    >
      {numbers.length ? (
        <div className="flex flex-col gap-0.5">
          <p>
            {intl.formatMessage(mcv.changed, {
              count: numbers.length,
              items: intl.formatList(numbers, { type: 'conjunction' }),
            })}
          </p>
          <button
            type="button"
            className={LINK}
            onClick={() => {
              viewer.open({ panel: 'changes' })
            }}
          >
            {intl.formatMessage(mc.seeChanged)}
          </button>
        </div>
      ) : null}
      <div className="flex gap-2 max-sm:flex-col max-sm:items-stretch">
        <Button
          className="max-sm:min-h-11"
          onClick={() => {
            viewer.open()
          }}
        >
          <BookOpen aria-hidden="true" />
          {intl.formatMessage(bk.open)}
        </Button>
      </div>
      <p className="flex gap-1.5 text-meta text-text-2">
        <UserRound aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        <span>{intl.formatMessage(policyLine(policy.members))}</span>
      </p>
      {earlier.length ? (
        <details className="group border-t pt-3">
          <summary className="flex w-fit cursor-pointer items-center gap-1.5 font-medium max-sm:min-h-11">
            {intl.formatMessage(mcv.earlier, { count: earlier.length })}
            <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="mt-2 flex flex-col gap-1">
            {earlier.map((v) => (
              <li key={v.copyId} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {intl.formatMessage(mcv.earlierLine, {
                    revision: v.revision ?? 0,
                    date: issuedOn(intl, v.issuedAt),
                  })}
                </span>
                <button
                  type="button"
                  className={LINK}
                  onClick={() => {
                    if (v.copyId) viewer.open({ copy: v.copyId })
                  }}
                >
                  {intl.formatMessage(mcv.openEarlier, { revision: v.revision ?? 0 })}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">{intl.formatMessage(mc.earlierNote)}</p>
        </details>
      ) : null}
    </CardFrame>
  )
}
