import { keepPreviousData, useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowUpDown, Bookmark, BookmarkPlus, Search, SlidersHorizontal, X } from 'lucide-react'
import { Fragment, useEffect, useId, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useIntl, type IntlShape, type MessageDescriptor } from 'react-intl'
import { search } from '@/api/generated/sdk.gen'
import type { SearchPageView, SearchResultView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { useListBatch } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { useSession } from '@/features/auth/session'
import { statusIcon, statusTone, type MemoStatus } from '@/features/memo/memo-status'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { rememberSearch } from './recent-searches'
import { SaveSearchDialog } from './SaveSearchDialog'
import { chipsOf, statusLabel, type Chip, type NameOf } from './search-chips'
import { FilterFields, FilterSheet, SourcePills } from './search-filters'
import { sm, smv } from './search-messages'
import { filterCount, hashOf, searchBody, withoutFilters, type SearchParams } from './search-params'
import { searchFailure, type FieldErrors } from './search-problems'
import { useFilterDraft } from './use-filter-draft'

/** Query key of a search; the words are in it in memory only, never in a URL. */
const SEARCH_KEY = 'memoSearch'

/** The meta line's parts, with a "·" between them drawn by CSS (no literal punctuation in the markup). */
const META = "flex flex-wrap items-center gap-x-1.5 gap-y-0.5 [&>*+*]:before:me-1.5 [&>*+*]:before:content-['·']"

/**
 * `/search` (flow H2, redesign E06 §4.1): the filters live in the query string and the words in the fragment, and the
 * search itself is a POST, so the words never reach a server log or a query string. On desktop the filters are a
 * column that searches after a 300 ms pause; below 1024 px they are a sheet with Show results. The results show where
 * each memo matched, with the matches marked. Only memos the reader may read are found or counted (the server decides).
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
  const go = (next: SearchParams, words = q) => void navigate({ to: '/search', search: next, hash: hashOf(words) })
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
  const failure = results.isError ? searchFailure(results.error) : undefined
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
              <Button variant="ghost" render={<Link to="/search/saved" />}>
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
        key={q}
        initial={q}
        phone={phone}
        error={fieldErrors.q}
        sources={phone ? undefined : <SourcePills filter={live} server={fieldErrors} />}
        onSave={q && phone ? openSave : undefined}
        onSearch={(text) => {
          go(params, text)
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
                <PhoneBar params={params} count={count} chips={chips} onFilters={openFilters} onChange={go} />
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
                {chips.length > 0 ? (
                  <Button variant="ghost" size="sm" onClick={clearFilters}>
                    {intl.formatMessage(sm.clearFilters)}
                  </Button>
                ) : null}
                <Field label={intl.formatMessage(sm.sort)} className="ms-auto w-40">
                  {(p) => (
                    <SimpleSelect<'relevance' | 'newest'>
                      {...p}
                      value={params.sort ?? 'relevance'}
                      onValueChange={(next) => {
                        go({ ...params, sort: next === 'newest' ? 'newest' : undefined })
                      }}
                      options={[
                        { value: 'relevance', label: intl.formatMessage(sm.sortRelevance) },
                        { value: 'newest', label: intl.formatMessage(sm.sortNewest) },
                      ]}
                    />
                  )}
                </Field>
              </div>
            )}
            {first?.capped ? (
              <p className="text-sm text-muted-foreground">
                {intl.formatMessage(smv.cappedHint, { count: first.count })}
              </p>
            ) : null}
            <Results
              items={items}
              pending={results.isPending}
              stale={results.isPlaceholderData}
              failure={failure?.kind}
              error={results.error}
              filtered={count > 0}
              onRetry={() => void results.refetch()}
              onClear={clearFilters}
              more={results.hasNextPage ? () => void results.fetchNextPage() : undefined}
              loadingMore={results.isFetchingNextPage}
            />
          </div>
        </div>
      ) : null}
      {filtersOpen ? (
        <FilterSheet
          params={params}
          facets={first?.facets}
          nameOf={nameOf}
          server={fieldErrors}
          withSources={phone}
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
 * The words (design §4.1): on desktop a bar with the field, Search in as pills and Search; on a phone the field fills
 * the width with Save beside it, and Enter searches.
 */
function QueryBar({
  initial,
  phone,
  error,
  sources,
  onSave,
  onSearch,
}: {
  initial: string
  phone: boolean
  error?: MessageDescriptor
  sources?: ReactNode
  onSave?: () => void
  onSearch: (text: string) => void
}) {
  const intl = useIntl()
  const id = useId()
  const [text, setText] = useState(initial)
  const submit = (e: SyntheticEvent) => {
    e.preventDefault()
    if (text.trim()) onSearch(text.trim())
  }
  const field = (
    <div className="relative flex min-w-0 flex-[1_1_22rem] items-center">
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
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="ps-9"
        onChange={(e) => {
          setText(e.target.value)
        }}
      />
    </div>
  )
  const problem = error ? (
    <p id={`${id}-error`} className="basis-full text-xs font-medium text-destructive">
      {intl.formatMessage(error)}
    </p>
  ) : null
  if (phone) {
    return (
      <div className="flex flex-wrap items-center gap-1">
        <form role="search" noValidate onSubmit={submit} className="flex min-w-0 flex-1">
          {field}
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
        {problem}
      </div>
    )
  }
  return (
    <form
      role="search"
      noValidate
      onSubmit={submit}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card p-3"
    >
      {field}
      {sources}
      <Button type="submit">{intl.formatMessage(sm.submit)}</Button>
      {problem}
    </form>
  )
}

/** The phone's scrolling row (design §4.1): Filters · n, the chosen values as removable chips, and the order. */
function PhoneBar({
  params,
  count,
  chips,
  onFilters,
  onChange,
}: {
  params: SearchParams
  count: number
  chips: Chip[]
  onFilters: () => void
  onChange: (next: SearchParams) => void
}) {
  const intl = useIntl()
  const sortName = intl.formatMessage(params.sort === 'newest' ? sm.sortNewest : sm.sortRelevance)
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
        aria-label={intl.formatMessage(smv.chip, { name: intl.formatMessage(sm.sort), value: sortName })}
        onClick={() => {
          onChange({ ...params, sort: params.sort === 'newest' ? undefined : 'newest' })
        }}
      >
        <ArrowUpDown aria-hidden="true" />
        {sortName}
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
              nowrap ? 'h-9 text-[0.8125rem]' : 'h-6 text-xs touch:h-11',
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
  pending,
  stale,
  failure,
  error,
  filtered,
  onRetry,
  onClear,
  more,
  loadingMore,
}: {
  items: SearchResultView[]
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
        title={intl.formatMessage(sm.empty)}
        action={
          filtered ? (
            <Button variant="outline" onClick={onClear}>
              {intl.formatMessage(sm.clearFilters)}
            </Button>
          ) : undefined
        }
      />
    )
  }
  return (
    <>
      <ul
        aria-label={intl.formatMessage(sm.results)}
        aria-busy={stale || undefined}
        className={cn(
          'flex flex-col divide-y overflow-hidden rounded-lg border bg-card max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0',
          stale && 'opacity-60',
        )}
      >
        {items.map((item) => (
          <li key={item.memoId}>
            <ResultRow item={item} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{intl.formatMessage(sm.footnote)}</p>
        {more ? (
          <Button variant="outline" size="sm" disabled={loadingMore} onClick={more}>
            {intl.formatMessage(sm.loadMore)}
          </Button>
        ) : null}
      </div>
    </>
  )
}

function foundIn(intl: IntlShape, item: SearchResultView): string {
  const name = item.foundIn.name ?? undefined
  switch (item.foundIn.kind) {
    case 'DETAILS':
      return intl.formatMessage(sm.foundDetails)
    case 'NUMBER':
      return intl.formatMessage(sm.foundNumber)
    case 'NOTE':
      return name ? intl.formatMessage(smv.foundNote, { name }) : intl.formatMessage(sm.foundNoteAnyone)
    case 'DOCUMENT':
      return intl.formatMessage(sm.foundDocument)
    case 'ATTACHMENT':
      return name ? intl.formatMessage(smv.foundAttachment, { name }) : intl.formatMessage(sm.foundAttachmentAny)
  }
}

/**
 * One result (design §4.1): the subject as the link, the status and Imported badges, then the number · type · unit ·
 * Updated; the snippet with its matches (two lines on a phone); where it was found.
 */
function ResultRow({ item }: { item: SearchResultView }) {
  const intl = useIntl()
  return (
    <article className="flex flex-col gap-1 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h3 className="min-w-0 text-[0.9375rem] font-medium">
          <Link
            to="/memos/$memoId"
            params={{ memoId: item.memoId }}
            search={{ from: 'search' }}
            className="underline-offset-4 hover:underline"
          >
            {item.subject}
          </Link>
        </h3>
        <Badge
          tone={item.status in statusTone ? statusTone[item.status as MemoStatus] : 'neutral'}
          {...(item.status in statusIcon ? { icon: statusIcon[item.status as MemoStatus] } : {})}
        >
          {statusLabel(intl, item.status)}
        </Badge>
        {item.origin === 'IMPORTED' ? <Badge tone="neutral">{intl.formatMessage(sm.imported)}</Badge> : null}
      </div>
      <p className={cn(META, 'text-xs text-muted-foreground')}>
        {item.number ? <span className="font-mono text-foreground/80">{item.number}</span> : null}
        <span>{item.typeName}</span>
        {item.unitName ? <span>{item.unitName}</span> : null}
        <span>
          {intl.formatMessage(smv.updated, { date: intl.formatDate(item.updatedAt, { dateStyle: 'medium' }) })}
        </span>
      </p>
      {item.snippet.length > 0 ? (
        <p className="text-[0.8125rem] leading-5 max-sm:line-clamp-2">
          {/* Each part is text; the server marks matches with a flag, never with HTML (design E05 §3). */}
          {item.snippet.map((part, i) =>
            part.match ? (
              <mark key={i} className="rounded-sm bg-status-warn-bg px-0.5 font-semibold text-foreground">
                {part.text}
              </mark>
            ) : (
              <Fragment key={i}>{part.text}</Fragment>
            ),
          )}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">{foundIn(intl, item)}</p>
    </article>
  )
}
