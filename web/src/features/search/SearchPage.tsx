import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowUpDown, Bookmark, BookmarkPlus, History, Search, SearchX, SlidersHorizontal, X } from 'lucide-react'
import { Fragment, useEffect, useId, useRef, useState, type SyntheticEvent } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listSavedSearchesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { search } from '@/api/generated/sdk.gen'
import type { SearchPageView, SearchResultView, SnippetPart } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { ClearFilters } from '@/components/page/FilterButton'
import { ListFooter } from '@/components/page/ListFooter'
import { PageHeader } from '@/components/page/PageHeader'
import { openRow } from '@/components/page/row-open'
import { SortButton } from '@/components/page/SortButton'
import { sortMessages } from '@/components/page/sort-messages'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { useListBatch } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { formatFormError, type FormError } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { useSession } from '@/features/auth/session'
import { statusIcon, statusTone, type MemoStatus } from '@/features/memo/memo-status'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { forgetRecentSearches, rememberSearch, useRecentSearches } from './recent-searches'
import { SaveSearchDialog } from './SaveSearchDialog'
import { newestFirst, savedLine } from './saved-lines'
import { chipsOf, statusLabel, type Chip, type NameOf } from './search-chips'
import { FilterFields, FilterSheet } from './search-filters'
import { sm, smv } from './search-messages'
import { filterCount, hashOf, locationOf, searchBody, withoutFilters, type SearchParams } from './search-params'
import { searchFailure, type FieldErrors } from './search-problems'
import { APPLY_PAUSE_MS, useFilterDraft } from './use-filter-draft'

/** Query key of a search; the words are in it in memory only, never in a URL. */
const SEARCH_KEY = 'memoSearch'

/** The meta line's parts, with a "·" between them drawn by CSS (no literal punctuation in the markup). */
const META = "flex flex-wrap items-center gap-x-1.5 gap-y-0.5 [&>*+*]:before:me-1.5 [&>*+*]:before:content-['·']"

/** The same "·" for a one-line run of inline parts that ends in "…" when it is too long. */
const LINE = "truncate [&>*+*]:before:mx-1 [&>*+*]:before:content-['·']"

/** Saved searches on the start view (board Search, 2026-12-15). */
const START_SAVED = 3

/** A one-letter word is searched on Enter only: it would match too much to follow as it is typed. */
const LIVE_MIN = 2

type Sort = 'relevance' | 'newest'

/**
 * `/search` (flow H2, redrawn 2026-12-15 "Search like the Inbox"): the filters live in the query string and the words in
 * the fragment, and the search itself is a POST, so the words never reach a server log or a query string. The results
 * follow the words as they are typed (after a pause) and on Enter; before any words the page offers the recent and
 * saved searches. On desktop the filters are a column that searches after a pause; below 1024 px they are a sheet with
 * Show results. Each result marks the words in its title, and says where it matched when that is not the title. Only
 * memos the reader may read are found or counted (the server decides).
 */
export function SearchPage({ params, q = '' }: { params: SearchParams; q?: string }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useSession()
  const phone = usePhone()
  const batch = useListBatch()
  const userId = session.data?.user?.id
  const [saving, setSaving] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const go = (next: SearchParams, words = q, replace = false) =>
    void navigate({ to: '/search', search: next, hash: hashOf(words), replace })
  const live = useFilterDraft(
    params,
    (next) => {
      go(next)
    },
    true,
  )

  useEffect(() => {
    if (q && userId) rememberSearch(userId, q)
  }, [q, userId])

  const body = searchBody(params, q, batch)
  const results = useInfiniteQuery({
    queryKey: [SEARCH_KEY, body],
    queryFn: async ({ pageParam, signal }) => {
      const page = pageParam ? { ...body, cursor: pageParam } : body
      const { data } = await search({ body: page, signal, throwOnError: true })
      return data
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.cursor ?? undefined,
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
    // Refusals (rate limit, timeout, bad input) would only repeat; a lost connection may not.
    retry: (count, error) => count < 1 && !isProblem(error),
  })
  const first = results.data?.pages[0]
  const items = results.data?.pages.flatMap((p) => p.results) ?? []
  const failure = results.isError ? searchFailure(results.error, params.from) : undefined
  const fieldErrors: FieldErrors = failure?.kind === 'invalid' ? failure.fields : {}

  // Names of type and unit ids seen in this session's results, so a chip keeps its name when no memo matches.
  const labels = new Map<string, string>()
  for (const [, data] of queryClient.getQueriesData<InfiniteData<SearchPageView>>({ queryKey: [SEARCH_KEY] })) {
    for (const p of data?.pages ?? [])
      for (const f of [...p.facets.type, ...p.facets.unit]) labels.set(f.value, f.label)
  }
  const nameOf: NameOf = (_facet, id) => labels.get(id) ?? id

  const count = filterCount(params)
  const chips = chipsOf(intl, params, nameOf)
  const sort: Sort = params.sort ?? 'relevance'
  const sortLabel = intl.formatMessage(sort === 'newest' ? sm.newestFirst : sm.sortRelevance)
  const setSort = (next: Sort) => {
    go({ ...params, sort: next === 'newest' ? 'newest' : undefined })
  }
  const clearFilters = () => {
    go(withoutFilters(params))
  }
  const openSave = () => {
    setSaving(true)
  }
  const openFilters = () => {
    setFiltersOpen(true)
  }
  const countLine = first ? (
    <h2 className="text-sm font-semibold max-sm:text-xs max-sm:font-medium max-sm:text-muted-foreground">
      {first.capped
        ? intl.formatMessage(smv.countCapped, { count: first.count })
        : intl.formatMessage(smv.count, { count: first.count })}
    </h2>
  ) : results.isFetching ? (
    <h2 className="text-sm font-semibold">{intl.formatMessage(sm.searching)}</h2>
  ) : null

  return (
    <section aria-labelledby="search-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="search-title">{intl.formatMessage(sm.title)}</span>}
        description={intl.formatMessage(sm.prompt)}
        actions={
          phone ? undefined : (
            <>
              <Button variant="outline" render={<Link to="/search/saved" />}>
                <Bookmark aria-hidden="true" />
                {intl.formatMessage(sm.savedLink)}
              </Button>
              {q ? (
                <Button variant="outline" aria-haspopup="dialog" onClick={openSave}>
                  <BookmarkPlus aria-hidden="true" />
                  {intl.formatMessage(sm.saveThis)}
                </Button>
              ) : null}
            </>
          )
        }
      />
      <QueryBar
        q={q}
        error={fieldErrors.q}
        onSave={q && phone ? openSave : undefined}
        onSearch={(text) => {
          // Refining the words replaces the entry; starting or ending a search adds one, so Back returns to the start.
          go(params, text, Boolean(q) && Boolean(text))
        }}
      />
      {q ? (
        <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          {phone ? null : (
            <aside aria-labelledby="search-filters" className="hidden lg:block">
              <h2 id="search-filters" className="sr-only">
                {intl.formatMessage(sm.filters)}
              </h2>
              <FilterFields filter={live} facets={first?.facets} nameOf={nameOf} server={fieldErrors} />
            </aside>
          )}
          <div className="flex min-w-0 flex-col gap-3">
            {phone ? (
              <>
                <PhoneBar
                  count={count}
                  chips={chips}
                  sortLabel={sortLabel}
                  onFilters={openFilters}
                  onSort={() => {
                    setSort(sort === 'newest' ? 'relevance' : 'newest')
                  }}
                  onChange={go}
                />
                <div aria-live="polite" aria-atomic="true">
                  {countLine}
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" className="lg:hidden" aria-haspopup="dialog" onClick={openFilters}>
                  <SlidersHorizontal aria-hidden="true" />
                  {intl.formatMessage(smv.filtersButton, { count })}
                </Button>
                <div aria-live="polite" aria-atomic="true" className="me-1">
                  {countLine}
                </div>
                <Chips chips={chips} onChange={go} />
                {chips.length > 0 ? <ClearFilters onClear={clearFilters} /> : null}
                <span className="ms-auto">
                  <SortButton<Sort>
                    value={sort}
                    onValueChange={setSort}
                    options={[
                      { value: 'relevance', label: intl.formatMessage(sm.sortRelevance) },
                      { value: 'newest', label: intl.formatMessage(sm.newestFirst) },
                    ]}
                  />
                </span>
              </div>
            )}
            {first?.capped ? (
              <p className="text-sm text-muted-foreground">
                {intl.formatMessage(smv.cappedHint, { count: first.count })}
              </p>
            ) : null}
            <Results
              items={items}
              phone={phone}
              pending={results.isPending}
              stale={results.isPlaceholderData}
              failure={failure?.kind}
              error={results.error}
              filtered={count > 0}
              onRetry={() => void results.refetch()}
              onClear={clearFilters}
              more={results.hasNextPage ? () => void results.fetchNextPage() : undefined}
              loadingMore={results.isFetchingNextPage}
              moreFailed={results.isFetchNextPageError}
            />
          </div>
        </div>
      ) : (
        <StartView
          userId={userId}
          phone={phone}
          onRun={(term) => {
            go(params, term)
          }}
        />
      )}
      {filtersOpen ? (
        <FilterSheet
          params={params}
          facets={first?.facets}
          nameOf={nameOf}
          server={fieldErrors}
          onApply={go}
          onClose={() => {
            setFiltersOpen(false)
          }}
        />
      ) : null}
      {saving ? (
        <SaveSearchDialog
          params={params}
          q={q}
          nameOf={nameOf}
          onClose={() => {
            setSaving(false)
          }}
        />
      ) : null}
    </section>
  )
}

/**
 * The words alone (2026-12-15): the results follow them after the same pause as the filters, and at once on Enter. On a
 * phone, Save this search sits beside the field while there are words. The field follows the address when the words
 * change from elsewhere (a recent search, Back), but not when the address only caught up with what is typed.
 */
function QueryBar({
  q,
  error,
  onSave,
  onSearch,
}: {
  q: string
  error?: FormError
  onSave?: () => void
  onSearch: (text: string) => void
}) {
  const intl = useIntl()
  const id = useId()
  const [text, setText] = useState(q)
  const [seen, setSeen] = useState(q)
  const [sent, setSent] = useState(q)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )
  if (q !== seen) {
    setSeen(q)
    if (q !== sent) {
      setText(q)
      setSent(q)
    }
  }
  const send = (value: string) => {
    clearTimeout(timer.current)
    const words = value.trim()
    setSent(words)
    if (words !== q) onSearch(words)
  }
  const submit = (e: SyntheticEvent) => {
    e.preventDefault()
    send(text)
  }
  return (
    <div className="flex flex-wrap items-center gap-1">
      <form role="search" noValidate onSubmit={submit} className="flex min-w-0 flex-1 sm:max-w-[47.5rem]">
        <div className="relative flex min-w-0 flex-1 items-center">
          <label htmlFor={id} className="sr-only">
            {intl.formatMessage(sm.queryLabel)}
          </label>
          <Search aria-hidden="true" className="pointer-events-none absolute start-3 size-4 text-muted-foreground" />
          <Input
            id={id}
            type="search"
            name="q"
            value={text}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={intl.formatMessage(sm.placeholder)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="h-10 ps-9 sm:text-base"
            onChange={(e) => {
              const value = e.target.value
              setText(value)
              clearTimeout(timer.current)
              const words = value.trim()
              if (words === sent || (words.length > 0 && words.length < LIVE_MIN)) return
              timer.current = setTimeout(() => {
                send(value)
              }, APPLY_PAUSE_MS)
            }}
          />
        </div>
      </form>
      {onSave ? (
        <Button
          variant="ghost"
          size="icon"
          aria-haspopup="dialog"
          aria-label={intl.formatMessage(sm.saveThis)}
          onClick={onSave}
        >
          <BookmarkPlus aria-hidden="true" />
        </Button>
      ) : null}
      {error ? (
        <div className="basis-full">
          <FieldError id={`${id}-error`}>{formatFormError(intl, error)}</FieldError>
        </div>
      ) : null}
    </div>
  )
}

/**
 * Before any words (2026-12-15): the recent searches (this page only, never stored), the newest saved searches with a
 * link to all of them, and what can be searched.
 */
function StartView({ userId, phone, onRun }: { userId?: string; phone: boolean; onRun: (term: string) => void }) {
  const intl = useIntl()
  const recent = useRecentSearches(userId)
  const saved = useQuery(listSavedSearchesOptions())
  const newest = newestFirst(saved.data ?? []).slice(0, START_SAVED)
  const recentId = useId()
  const savedId = useId()
  const box =
    'flex flex-col gap-1 sm:rounded-lg sm:border sm:bg-card sm:p-4 max-sm:-mx-4 max-sm:border-t max-sm:px-4 max-sm:pt-2'
  const head = 'flex min-h-8 items-center justify-between gap-2 sm:mb-1'
  const item =
    'flex w-full items-center gap-2.5 rounded-md px-2 text-start text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring touch:min-h-11 max-sm:px-0 max-sm:text-base'
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:max-w-[61.25rem] sm:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))]">
        <section aria-labelledby={recentId} className={box}>
          <div className={head}>
            <h2 id={recentId} className="text-base font-semibold">
              {intl.formatMessage(sm.recentTitle)}
            </h2>
            {recent.length > 0 ? (
              <Button variant="outline" size="sm" onClick={forgetRecentSearches}>
                {intl.formatMessage(sm.clear)}
              </Button>
            ) : null}
          </div>
          {recent.length > 0 ? (
            <ul className="-mx-2 flex flex-col max-sm:mx-0">
              {recent.map((term) => (
                <li key={term}>
                  <button
                    type="button"
                    dir="auto"
                    className={cn(item, 'h-9')}
                    onClick={() => {
                      onRun(term)
                    }}
                  >
                    <History aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{term}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-meta text-muted-foreground">{intl.formatMessage(sm.recentEmpty)}</p>
          )}
        </section>
        <section aria-labelledby={savedId} className={box}>
          <div className={head}>
            <h2 id={savedId} className="text-base font-semibold">
              {intl.formatMessage(sm.savedLink)}
            </h2>
            <Link
              to="/search/saved"
              aria-label={phone ? intl.formatMessage(sm.allSaved) : undefined}
              className="text-xs font-medium text-foreground/80 underline-offset-4 hover:underline max-sm:text-sm"
            >
              {intl.formatMessage(phone ? sm.allSavedShort : sm.allSaved)}
            </Link>
          </div>
          {newest.length > 0 ? (
            <ul className="-mx-2 flex flex-col max-sm:mx-0">
              {newest.map((s) => {
                const target = locationOf(s.criteria)
                const line = savedLine(intl, s)
                return (
                  <li key={s.id}>
                    <Link
                      to="/search"
                      search={target.search}
                      hash={target.hash}
                      className={cn(item, 'items-start py-2')}
                    >
                      <Bookmark aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <span className="flex min-w-0 flex-col">
                        <span dir="auto" className="truncate font-medium">
                          {s.name}
                        </span>
                        <span className={cn(LINE, 'text-xs text-muted-foreground')}>
                          <span dir="auto">{line.words}</span>
                          {line.rest.map((part) => (
                            <span key={part}>{part}</span>
                          ))}
                        </span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : saved.isSuccess ? (
            <p className="text-meta text-muted-foreground">{intl.formatMessage(sm.savedEmptyHint)}</p>
          ) : null}
        </section>
      </div>
      <p className="text-meta text-muted-foreground max-sm:-mx-4 max-sm:border-t max-sm:px-4 max-sm:pt-3">
        {intl.formatMessage(sm.startHelp)}
      </p>
    </div>
  )
}

/** The phone's scrolling row (design §4.1): Filters · n, the chosen values as removable chips, and the order. */
function PhoneBar({
  count,
  chips,
  sortLabel,
  onFilters,
  onSort,
  onChange,
}: {
  count: number
  chips: Chip[]
  sortLabel: string
  onFilters: () => void
  onSort: () => void
  onChange: (next: SearchParams) => void
}) {
  const intl = useIntl()
  return (
    <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      <Button
        variant={count > 0 ? 'default' : 'outline'}
        className="shrink-0 rounded-full"
        aria-haspopup="dialog"
        onClick={onFilters}
      >
        <SlidersHorizontal aria-hidden="true" />
        {intl.formatMessage(smv.filtersButton, { count })}
      </Button>
      <Chips chips={chips} onChange={onChange} nowrap />
      <Button
        variant="outline"
        className="shrink-0 rounded-full"
        aria-label={intl.formatMessage(sortMessages.name, { order: sortLabel })}
        onClick={onSort}
      >
        <ArrowUpDown aria-hidden="true" />
        <span className="font-normal text-muted-foreground">{intl.formatMessage(sortMessages.prefix)}</span>
        {sortLabel}
      </Button>
    </div>
  )
}

/** The chosen filters, each a button that removes it. */
function Chips({
  chips,
  onChange,
  nowrap = false,
}: {
  chips: Chip[]
  onChange: (next: SearchParams) => void
  nowrap?: boolean
}) {
  const intl = useIntl()
  if (chips.length === 0) return null
  return (
    <ul
      aria-label={intl.formatMessage(sm.activeFilters)}
      className={cn('flex gap-1.5', nowrap ? 'shrink-0 flex-nowrap' : 'flex-wrap')}
    >
      {chips.map((chip) => (
        <li key={chip.key} className="shrink-0">
          <button
            type="button"
            aria-label={intl.formatMessage(smv.removeFilter, { filter: chip.text })}
            onClick={() => {
              onChange(chip.without)
            }}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border bg-muted ps-2.5 pe-1.5 font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              nowrap ? 'h-9 text-meta' : 'h-6 text-xs touch:h-11',
            )}
          >
            {chip.text}
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function Results({
  items,
  phone,
  pending,
  stale,
  failure,
  error,
  filtered,
  onRetry,
  onClear,
  more,
  loadingMore,
  moreFailed,
}: {
  items: SearchResultView[]
  phone: boolean
  pending: boolean
  stale: boolean
  failure?: 'rateLimited' | 'timeout' | 'invalid' | 'other'
  /** The failed read, for the reference its error state shows. */
  error?: unknown
  filtered: boolean
  onRetry: () => void
  onClear: () => void
  more?: () => void
  loadingMore: boolean
  /** The last Show more failed: the footer offers Try again. */
  moreFailed: boolean
}) {
  const intl = useIntl()
  if (failure === 'rateLimited')
    return <ErrorState title={intl.formatMessage(sm.rateLimited)} error={error} onRetry={onRetry} />
  if (failure === 'timeout') return <ErrorState title={intl.formatMessage(sm.timeout)} error={error} />
  if (failure === 'invalid') return <ErrorState title={intl.formatMessage(sm.invalid)} />
  if (failure === 'other') return <ErrorState error={error} onRetry={onRetry} />
  if (pending) return <LoadingState />
  if (items.length === 0) {
    return (
      <EmptyState
        icon={SearchX}
        title={intl.formatMessage(sm.emptyTitle)}
        description={intl.formatMessage(sm.emptyHint)}
        {...(filtered ? { onClearFilters: onClear } : {})}
      />
    )
  }
  // The results and their foot in one card (owner feedback 2026-12-19: every list ends in ListFooter): the note on
  // what is found on the left, Show more on the right.
  return (
    <div className="overflow-hidden rounded-lg border bg-card max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0">
      <ul
        aria-label={intl.formatMessage(sm.results)}
        aria-busy={stale || undefined}
        className={cn('flex flex-col divide-y', stale && 'opacity-60')}
      >
        {items.map((item) => (
          // A mouse shortcut to the result's own link, as a table row is (see openRow); keyboard users use that link.
          <li key={item.memoId} onClick={openRow} className="cursor-pointer transition-colors hover:bg-hover">
            <ResultRow item={item} phone={phone} />
          </li>
        ))}
      </ul>
      <ListFooter
        note={intl.formatMessage(sm.footnote)}
        hasMore={more !== undefined}
        loading={loadingMore}
        failed={moreFailed}
        {...(more ? { onShowMore: more } : {})}
      />
    </div>
  )
}

/** Text with its matches marked; each part is text: the server marks matches with a flag, never with HTML (E05 §3). */
function Marked({ parts }: { parts: SnippetPart[] }) {
  return parts.map((part, i) =>
    part.match ? (
      <mark key={i} className="rounded-[3px] bg-status-warn-bg px-px font-semibold text-inherit">
        {part.text}
      </mark>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  )
}

/**
 * Where a result matched, when its title does not show it (2026-12-15): a note (by whom), the document or an attachment,
 * with the snippet; the details when the words are there but not in the title. Nothing for the number (marked in the
 * meta line) or a title with its matches.
 */
function whereOf(intl: IntlShape, item: SearchResultView): { label: string; snippet: boolean } | undefined {
  const name = item.foundIn.name ?? undefined
  switch (item.foundIn.kind) {
    case 'NOTE':
      return {
        label: name ? intl.formatMessage(smv.whereNote, { name }) : intl.formatMessage(sm.whereNoteAnyone),
        snippet: true,
      }
    case 'DOCUMENT':
      return { label: intl.formatMessage(sm.whereDocument), snippet: true }
    case 'ATTACHMENT':
      return {
        label: name ? intl.formatMessage(smv.whereAttachment, { name }) : intl.formatMessage(sm.whereAttachmentAny),
        snippet: true,
      }
    case 'DETAILS':
      return item.title.some((part) => part.match)
        ? undefined
        : { label: intl.formatMessage(sm.whereDetails), snippet: false }
    case 'NUMBER':
      return undefined
  }
}

/**
 * One result (board Search, 2026-12-15): the title with its matches, the status (and Imported) badge; the number · type
 * · unit · Updated; and, when the match is not in the title, where it was found with the snippet (two lines at most).
 * The whole row opens the memo, as a table row does; on a phone the unit is left out.
 */
function ResultRow({ item, phone }: { item: SearchResultView; phone: boolean }) {
  const intl = useIntl()
  const where = whereOf(intl, item)
  const status = (
    <Badge
      tone={item.status in statusTone ? statusTone[item.status as MemoStatus] : 'neutral'}
      {...(item.status in statusIcon ? { icon: statusIcon[item.status as MemoStatus] } : {})}
    >
      {statusLabel(intl, item.status)}
    </Badge>
  )
  const imported = item.origin === 'IMPORTED'
  return (
    <article className="flex flex-col gap-1 px-4 py-3">
      <div className={cn('flex gap-x-2.5 gap-y-1', phone ? 'items-start' : 'flex-wrap items-center')}>
        <h3 data-row-title className={cn('min-w-0 text-sm font-semibold', phone && 'flex-1')}>
          <Link
            to="/memos/$memoId"
            params={{ memoId: item.memoId }}
            search={{ from: 'search' }}
            className="underline-offset-4 hover:underline"
          >
            <Marked parts={item.title.length > 0 ? item.title : [{ text: item.subject, match: false }]} />
          </Link>
        </h3>
        {status}
        {imported && !phone ? <Badge tone="muted">{intl.formatMessage(sm.imported)}</Badge> : null}
      </div>
      <p className={cn(META, 'text-xs text-muted-foreground')}>
        {item.number ? (
          <span className="font-mono text-foreground/80">
            {item.foundIn.kind === 'NUMBER' ? <Marked parts={[{ text: item.number, match: true }]} /> : item.number}
          </span>
        ) : null}
        <span>{item.typeName}</span>
        {item.unitName && !phone ? <span>{item.unitName}</span> : null}
        <span>
          {intl.formatMessage(smv.updated, { date: intl.formatDate(item.updatedAt, { dateStyle: 'medium' }) })}
        </span>
        {imported && phone ? <span>{intl.formatMessage(sm.imported)}</span> : null}
      </p>
      {where ? (
        <p className="line-clamp-2 text-meta leading-5">
          <span className="me-1 text-muted-foreground">{where.label}</span>
          {where.snippet ? <Marked parts={item.snippet} /> : null}
        </p>
      ) : null}
    </article>
  )
}
