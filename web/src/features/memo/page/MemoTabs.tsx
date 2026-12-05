import { Link } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePhone } from '@/lib/use-media-query'
import type { MemoTab, PageModel } from './memo-page-state'
import { pm } from './page-messages'

const LABELS: Record<MemoTab, MessageDescriptor> = {
  overview: pm.tabOverview,
  notes: pm.tabNotes,
  attachments: pm.tabAttachments,
  links: pm.tabLinks,
  history: pm.tabHistory,
}

/** The memo route's address, for links that change only the tab. */
const MEMO_ROUTE = '/memos/$memoId'

/** The address's search for [tab]: the Overview is the address without one. */
function tabSearch(tab: MemoTab) {
  return (prev: Record<string, unknown>) => {
    const rest = { ...prev }
    delete rest.tab
    return tab === 'overview' ? rest : { ...rest, tab }
  }
}

/**
 * The memo's five tabs (design §4.3): Overview, Note sheet, Attachments, Linked memos, History, always in that order.
 * The tab is in the address (`?tab=notes`), so each is chosen with Enter or a click, not by arrowing onto it
 * (`activateOnFocus={false}`); only the chosen tab's part is mounted.
 *
 * Each tab says how many things it holds (`counts`, from `MemoView.counts`, T17) when there are any: "Attachments 3".
 *
 * On phones (§4.5) a memo in review keeps the tabs as pills; a returned or ended memo shows the Overview with a row for
 * each other part, with its one-line summary ("8 notes over 2 rounds"), and a row opens that part alone with "Back to
 * the memo".
 */
export function MemoTabs({
  model,
  tab,
  onTab,
  panels,
  labels = {},
  names = {},
  counts = {},
  summaries = {},
}: {
  model: PageModel
  tab: MemoTab
  onTab: (tab: MemoTab) => void
  /** Each tab's part, from the page's slots. */
  panels: Record<MemoTab, ReactNode>
  /** T17: the tab names with their counts ("Attachments 3"); the plain name when left out. */
  labels?: Partial<Record<MemoTab, ReactNode>>
  /** A tab's plain name where the page calls it otherwise (the imported memo's "Original documents", T19). */
  names?: Partial<Record<MemoTab, string>>
  /** T17: how many each tab holds; shown only above zero. */
  counts?: Partial<Record<MemoTab, number>>
  /** T17: the phone rows' one-line summaries ("3 files"). */
  summaries?: Partial<Record<MemoTab, string>>
}) {
  const intl = useIntl()
  const phone = usePhone()
  const name = (t: MemoTab) => names[t] ?? intl.formatMessage(LABELS[t])
  const label = (t: MemoTab) => {
    if (labels[t]) return labels[t]
    const count = counts[t] ?? 0
    return count > 0 ? (
      <>
        {name(t)}{' '}
        <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-chip px-1.5 text-[11px] font-medium text-text-2 tabular-nums">
          {intl.formatNumber(count)}
        </span>
      </>
    ) : (
      name(t)
    )
  }

  if (phone && model.phone === 'rows') {
    if (tab !== 'overview') {
      return (
        <section aria-labelledby="memo-part" className="flex flex-col gap-3">
          <Link
            from={MEMO_ROUTE}
            to="."
            search={tabSearch('overview')}
            replace
            className="inline-flex min-h-6 items-center gap-1 self-start rounded-sm text-sm text-muted-foreground hover:text-foreground hover:underline touch:min-h-11"
          >
            <ChevronLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
            {intl.formatMessage(pm.backToMemo)}
          </Link>
          <h2 id="memo-part" className="text-base font-semibold">
            {name(tab)}
          </h2>
          {panels[tab]}
        </section>
      )
    }
    return (
      <div className="flex flex-col gap-4">
        {panels.overview}
        <nav aria-label={intl.formatMessage(pm.parts)}>
          <ul className="flex flex-col divide-y rounded-lg border">
            {model.tabs
              .filter((t) => t !== 'overview')
              .map((t) => (
                <li key={t}>
                  <Link
                    from={MEMO_ROUTE}
                    to="."
                    search={tabSearch(t)}
                    replace
                    // The part's name is the link's name; its summary describes it ("3 files").
                    aria-label={summaries[t] && !labels[t] ? name(t) : undefined}
                    aria-describedby={summaries[t] ? `memo-row-${t}` : undefined}
                    className="flex min-h-11 items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-hover"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span>{labels[t] ?? name(t)}</span>
                      {summaries[t] ? (
                        <span id={`memo-row-${t}`} className="text-xs font-normal text-muted-foreground">
                          {summaries[t]}
                        </span>
                      ) : null}
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                  </Link>
                </li>
              ))}
          </ul>
        </nav>
      </div>
    )
  }

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        onTab(value as MemoTab)
      }}
    >
      <TabsList
        look={phone ? 'pills' : 'underline'}
        activateOnFocus={false}
        aria-label={intl.formatMessage(pm.sections)}
      >
        {model.tabs.map((t) => (
          <TabsTrigger key={t} value={t}>
            {label(t)}
          </TabsTrigger>
        ))}
      </TabsList>
      {model.tabs.map((t) => (
        <TabsContent key={t} value={t} className="flex flex-col gap-6">
          {panels[t]}
        </TabsContent>
      ))}
    </Tabs>
  )
}
