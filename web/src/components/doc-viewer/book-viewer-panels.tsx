import { Check, Eye, Timer, UserRound, X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { BookLineResponse, CopyChangesResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { bk, bkv, flagWords } from '@/features/meetings/page/book-messages'
import { cn } from '@/lib/utils'
import { bv, bvv, policyLine } from './book-viewer-messages'
import { OutlineEntries, type OutlineEntry } from './DocOutline'

/** The copy a book viewer shows (Phase 5 E03 T5): what the server says of it, and where its bytes are. */
export interface BookCopy {
  /** The meeting the copy belongs to (its search, print record and download; E03 T6). */
  meetingId: string
  copyId: string
  revision: number
  pages: number
  issuedAt?: string | undefined
  code?: string | null | undefined
  /** The reader's current copy (false for an earlier version). */
  current: boolean
  items: BookLineResponse[]
  changes?: CopyChangesResponse | null | undefined
  url: string
}

export type Members = 'READ_ONLY' | 'PRINT' | 'PRINT_AND_DOWNLOAD'

const DATE_TIME = { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } as const

/**
 * A panel beside the pages (desktop, 320 px, on the start side) or a bottom sheet over them (phones, with a dimmed
 * backdrop that closes it): its heading and a close button. On phones it takes the focus as it opens.
 */
export function PanelFrame({
  id,
  title,
  phone,
  onClose,
  children,
}: {
  id: string
  title: string
  phone: boolean
  onClose: () => void
  children: ReactNode
}) {
  const intl = useIntl()
  const headingId = `${id}-title`
  const sheet = useRef<HTMLElement>(null)
  // On phones the sheet takes the focus, unless something in it already has it (Search's field; E03 T6).
  useEffect(() => {
    if (phone && !sheet.current?.contains(document.activeElement)) sheet.current?.focus()
  }, [phone])
  const close = intl.formatMessage(bvv.closePanel, { panel: title })
  const head = (
    <div
      className={cn(
        'flex shrink-0 items-center justify-between gap-2',
        phone ? 'ps-4 pe-2 pb-2' : 'ps-4 pe-2 pt-2.5 pb-1.5',
      )}
    >
      <h2 id={headingId} className="text-base font-semibold">
        {title}
      </h2>
      <Button variant="ghost" size={phone ? 'icon' : 'icon-sm'} aria-label={close} onClick={onClose}>
        <X aria-hidden="true" />
      </Button>
    </div>
  )
  const body = <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 pb-3">{children}</div>
  if (phone) {
    return (
      <>
        <button
          type="button"
          tabIndex={-1}
          aria-label={close}
          className="absolute inset-0 z-10 cursor-default bg-black/40"
          onClick={onClose}
        />
        <section
          ref={sheet}
          id={id}
          tabIndex={-1}
          aria-labelledby={headingId}
          className="absolute inset-x-0 bottom-0 z-11 flex max-h-[78%] flex-col rounded-t-2xl bg-card pt-2 shadow-xl outline-none"
        >
          <span aria-hidden="true" className="mb-1 h-1 w-10 self-center rounded-full bg-chip" />
          {head}
          {body}
        </section>
      </>
    )
  }
  return (
    <section id={id} aria-labelledby={headingId} className="flex min-h-0 w-80 shrink-0 flex-col border-e bg-background">
      {head}
      {body}
    </section>
  )
}

/**
 * The copy's bookmarks (its PDF outline, as E01 built it): each entry moves the pages there; an item's row ends with
 * its first page from the items map, or "No papers".
 */
export function BookmarksPanel({
  entries,
  items,
  phone,
  onChoose,
}: {
  entries: OutlineEntry[]
  items: BookLineResponse[]
  phone: boolean
  onChoose: (entry: OutlineEntry) => void
}) {
  const intl = useIntl()
  const byNumber = new Map(items.filter((l) => l.number).map((l) => [l.number ?? '', l]))
  const note = (entry: OutlineEntry) => {
    // The book's item bookmarks read "5. Credit line renewal" (E01's BookWords.line).
    const number = /^([\d.]*\d)\.\s/.exec(entry.title)?.[1]
    const line = number ? byNumber.get(number) : undefined
    if (!line) return undefined
    return line.firstPage ? String(line.firstPage) : intl.formatMessage(bv.noPapersMark)
  }
  return (
    <nav aria-label={intl.formatMessage({ id: 'docViewer.bookmarks', defaultMessage: 'Bookmarks' })} className="-mx-1">
      <OutlineEntries entries={entries} phone={phone} onChoose={onChoose} note={note} />
    </nav>
  )
}

/**
 * What changed in this copy since the reader's previous version (E02's change, as of this copy's book): each line goes
 * to its first page; lines gone are counted, never named; a first copy says so.
 */
export function ChangesPanel({
  changes,
  phone,
  onPage,
}: {
  changes: CopyChangesResponse | null | undefined
  phone: boolean
  onPage: (page: number) => void
}) {
  const intl = useIntl()
  const items = changes?.items ?? []
  if (!changes || (!items.length && !changes.removed && !changes.details)) {
    return <p className="text-sm text-text-2">{intl.formatMessage(bv.firstVersion)}</p>
  }
  return (
    <div className="flex flex-col gap-2">
      {changes.fromRevision ? (
        <p className="text-meta text-muted-foreground">
          {intl.formatMessage(bvv.since, { revision: changes.fromRevision })}
        </p>
      ) : null}
      <ul className="-mx-2 flex flex-col gap-0.5">
        {items.map((item, index) => {
          const label = item.title
            ? intl.formatMessage(bkv.changeLineTitled, {
                number: item.number ?? '',
                title: item.title,
                changes: flagWords(intl, item),
              })
            : intl.formatMessage(bkv.changeLine, { number: item.number ?? '', changes: flagWords(intl, item) })
          const page = item.firstPage ?? undefined
          return (
            <li key={`${item.number ?? ''}-${String(index)}`}>
              {page ? (
                <button
                  type="button"
                  dir="auto"
                  onClick={() => {
                    onPage(page)
                  }}
                  className={cn(
                    'flex w-full cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 text-start text-sm hover:bg-accent',
                    phone && 'min-h-11',
                  )}
                >
                  <span>{label}</span>
                  <span className="text-xs text-muted-foreground">{intl.formatMessage(bvv.page, { page })}</span>
                </button>
              ) : (
                <p dir="auto" className="px-2 py-1.5 text-sm">
                  {label}
                </p>
              )}
            </li>
          )
        })}
        {changes.removed ? (
          <li className="px-2 py-1.5 text-sm">{intl.formatMessage(bkv.changesRemoved, { count: changes.removed })}</li>
        ) : null}
        {changes.details ? <li className="px-2 py-1.5 text-sm">{intl.formatMessage(bk.changesDetails)}</li> : null}
      </ul>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(bv.changedPages)}</p>
    </div>
  )
}

/**
 * About this copy: its version, pages, issue and copy code, then what it allows in plain words (design §4.4): the
 * policy line, that no setting stops screenshots, the idle limit and that opening it is recorded.
 */
export function AboutPanel({ copy, members, idleMinutes }: { copy: BookCopy; members: Members; idleMinutes: number }) {
  const intl = useIntl()
  const fact = (term: string, value: ReactNode) => (
    <div className="flex justify-between gap-3 border-t border-hover py-1.5 text-sm">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="text-end">{value}</dd>
    </div>
  )
  const line = (icon: ReactNode, text: string) => (
    <li className="flex gap-2 text-sm">
      {icon}
      <span>{text}</span>
    </li>
  )
  const icon = 'mt-0.5 size-4 shrink-0 text-info-fg'
  return (
    <div className="flex flex-col gap-2.5 px-1">
      <dl>
        {fact(
          intl.formatMessage(bv.factVersion),
          intl.formatMessage(copy.current ? bvv.factVersionCurrent : bvv.factVersionEarlier, {
            revision: copy.revision,
          }),
        )}
        {fact(intl.formatMessage(bv.factPages), intl.formatNumber(copy.pages))}
        {copy.issuedAt ? fact(intl.formatMessage(bv.factIssued), intl.formatDate(copy.issuedAt, DATE_TIME)) : null}
        {copy.code ? fact(intl.formatMessage(bv.factCode), <span className="font-mono">{copy.code}</span>) : null}
      </dl>
      <h3 className="text-sm font-semibold">{intl.formatMessage(bv.allows)}</h3>
      <ul className="flex flex-col gap-1.5">
        {line(<UserRound aria-hidden="true" className={icon} />, intl.formatMessage(policyLine(members, copy.current)))}
        {line(<Eye aria-hidden="true" className={icon} />, intl.formatMessage(bv.noStop))}
        {line(
          <Timer aria-hidden="true" className={icon} />,
          intl.formatMessage(bvv.idleLimit, { minutes: idleMinutes }),
        )}
        {line(<Check aria-hidden="true" className={icon} />, intl.formatMessage(bv.openRecorded))}
      </ul>
      {copy.current && members !== 'READ_ONLY' ? (
        <p className="text-xs text-muted-foreground">{intl.formatMessage(bv.earlierAllowed)}</p>
      ) : null}
    </div>
  )
}
