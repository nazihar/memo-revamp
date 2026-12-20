import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { dv } from './doc-viewer-messages'

/** One entry of a PDF's outline (its bookmarks): where it goes stays the PDF's own, resolved only when chosen. */
export interface OutlineEntry {
  key: string
  title: string
  dest: unknown
  items: OutlineEntry[]
}

/**
 * The PDF's outline beside the pages (Phase 5 E01 T5, design §6: the board book's cover, contents, sections, items and
 * papers, with a paper's own bookmarks under it): a `navigation` landmark of nested lists of buttons, so Tab and Enter
 * are all it takes. Choosing one moves the pages there ([onChoose]); [phone] lays it over the pages.
 */
export function DocOutline({
  id,
  entries,
  phone,
  onChoose,
}: {
  id: string
  entries: OutlineEntry[]
  phone: boolean
  onChoose: (entry: OutlineEntry) => void
}) {
  const intl = useIntl()
  return (
    <nav
      id={id}
      aria-label={intl.formatMessage(dv.contents)}
      className={cn(
        'min-h-0 shrink-0 overflow-y-auto bg-background py-2',
        phone ? 'absolute inset-0 z-10 px-3' : 'w-72 border-e px-2',
      )}
    >
      <Entries entries={entries} phone={phone} onChoose={onChoose} />
    </nav>
  )
}

function Entries({
  entries,
  phone,
  onChoose,
  nested = false,
}: {
  entries: OutlineEntry[]
  phone: boolean
  onChoose: (entry: OutlineEntry) => void
  nested?: boolean
}) {
  return (
    <ul className={cn('flex flex-col', nested && 'ms-3 border-s ps-1')}>
      {entries.map((entry) => (
        <li key={entry.key} className="flex flex-col">
          <button
            type="button"
            dir="auto"
            onClick={() => {
              onChoose(entry)
            }}
            className={cn(
              'w-full cursor-pointer rounded-md px-2 text-start text-sm hover:bg-accent',
              phone ? 'min-h-11 py-2' : 'min-h-8 py-1.5',
              !nested && 'font-medium',
            )}
          >
            {entry.title}
          </button>
          {entry.items.length ? <Entries entries={entry.items} phone={phone} onChoose={onChoose} nested /> : null}
        </li>
      ))}
    </ul>
  )
}
