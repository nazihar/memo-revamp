import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Check, ChevronDown, CirclePlus, FileDown } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useMemo, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getDecisionRegisterScopeOptions } from '@/api/generated/@tanstack/react-query.gen'
import { searchDecisionRegister } from '@/api/generated/sdk.gen'
import type { DecisionFacetsView, RegisterScopeView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { PageHeader } from '@/components/page/PageHeader'
import { SortButton } from '@/components/page/SortButton'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { DatePicker } from '@/components/ui/date-picker'
import { Field } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SimpleSelect } from '@/components/ui/select'
import { ListFilters, type CustomFilter, type ListFilter } from '@/features/inbox/ListFilters'
import { useTerms, type TermValues } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { ExportDialog } from './ExportDialog'
import { drm } from './messages'
import { NumberCheck } from './NumberCheck'
import {
  effectiveSort,
  FLAGS,
  filtersOnContent,
  hasFilters,
  hashOf,
  OUTCOMES,
  searchBody,
  SORTS,
  STATES,
  withoutFilters,
  withValidSort,
  type Flag,
  type RegisterSearch,
  type RegisterSort,
} from './register-params'
import { searchRefusal } from './register-problems'
import { RegisterResults } from './RegisterResults'
import { committeeName, dayWords, flagWords, outcomeWords, stateWords, todayIso } from './words'

/** How long typed dates rest before the list follows them. */
const DATE_REST_MS = 500

/** Query key of a register search; the words are in it in memory only, never in a URL. */
const SEARCH_KEY = 'decisionRegisterSearch'

/**
 * The row opened last, so that coming back to the same search puts the reader where they were (flow AS2): the loaded
 * pages are still cached, and focus returns to that row.
 */
let lastOpened: { key: string; decisionId: string } | undefined

const sortLabels = {
  newest: drm.sortNewest,
  oldest: drm.sortOldest,
  relevance: drm.sortRelevance,
  number: drm.sortNumber,
} as const

/** The order as the summary line says it: "112 decisions · newest first". */
const orderWords = {
  newest: drm.orderNewest,
  oldest: drm.orderOldest,
  relevance: drm.orderRelevance,
  number: drm.orderNumber,
} as const

/**
 * `/decisions` (Phase 4 E08 T6, flow AS): the decision register across the committees the reader may see. The filters
 * are in the query string and the words in the fragment; the search is a POST, so words never reach a server log. Rows
 * the reader may not see in full are restricted lines that say why; rows above their clearance or outside their scope are
 * neither shown nor counted (the server decides). Export is in the page's header (redesign E09 T11, the Decisions
 * board), for those who may export. 2026-12-17 (the Decisions board, redrawn): the Inbox's toolbar (words, Committee,
 * Outcome and Date, Resolutions only, More filters, the sort), the counts by committee and outcome in their filters'
 * menus, and the decisions as a table.
 */
export function RegisterPage({ search, q }: { search: RegisterSearch; q: string }) {
  const intl = useIntl()
  const terms = useTerms()
  const navigate = useNavigate()
  const scope = useQuery({ ...getDecisionRegisterScopeOptions(), retry: false, staleTime: 60_000 })

  return (
    <section aria-labelledby="register-title" className="flex flex-col gap-4">
      {scope.isPending ? (
        <>
          <RegisterHeader terms={terms} />
          <LoadingState />
        </>
      ) : scope.isError ? (
        <>
          <RegisterHeader terms={terms} />
          {isProblem(scope.error) && scope.error.status === 403 ? (
            <EmptyState
              title={intl.formatMessage(drm.noScope, terms)}
              description={intl.formatMessage(drm.noScopeHint, terms)}
            />
          ) : (
            <ErrorState error={scope.error} onRetry={() => void scope.refetch()} />
          )}
        </>
      ) : (
        <Register
          search={search}
          q={q}
          scope={scope.data}
          terms={terms}
          go={(next, words) => {
            void navigate({ to: '/decisions', search: withValidSort(next), hash: hashOf(words) })
          }}
        />
      )}
    </section>
  )
}

/** The page's one h1, its lead and, once the search has its first page, Export (the board's place for it). */
function RegisterHeader({ terms, actions }: { terms: TermValues; actions?: ReactNode }) {
  const intl = useIntl()
  return (
    <PageHeader
      className="mb-0"
      title={<span id="register-title">{intl.formatMessage(drm.title)}</span>}
      description={intl.formatMessage(drm.lead, terms)}
      actions={actions}
    />
  )
}

function Register({
  search,
  q,
  scope,
  terms,
  go,
}: {
  search: RegisterSearch
  q: string
  scope: RegisterScopeView
  terms: TermValues
  go: (next: RegisterSearch, words: string) => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const [exporting, setExporting] = useState(false)
  const today = todayIso()

  const body = searchBody(search, q)
  const key = [SEARCH_KEY, body] as const
  const results = useInfiniteQuery({
    queryKey: key,
    queryFn: async ({ pageParam, signal }) => {
      const page = pageParam ? { ...body, cursor: pageParam } : body
      const { data } = await searchDecisionRegister({ body: page, signal, throwOnError: true })
      return data
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    gcTime: 30 * 60_000,
    // Refusals (rate limit, timeout, bad input) would only repeat; a lost connection may not.
    retry: (count, error) => count < 1 && !isProblem(error),
  })
  const first = results.data?.pages[0]
  const rows = useMemo(() => results.data?.pages.flatMap((p) => p.rows) ?? [], [results.data])
  const refusal = results.isError ? searchRefusal(results.error) : undefined
  const refused = refusal?.text ?? refusal?.dates ?? refusal?.filters
  const keyText = JSON.stringify(body)

  // Coming back to the same search: the row opened last takes focus again (flow AS2).
  useEffect(() => {
    if (lastOpened?.key !== keyText) return
    const target = document.getElementById(`decision-${lastOpened.decisionId}`)
    if (target) {
      target.focus()
      lastOpened = undefined
    }
  }, [keyText, rows.length])

  const sort = effectiveSort(search, q)
  const sorts = SORTS.filter((s) =>
    s === 'relevance' ? q.length > 0 : s === 'number' ? Boolean(search.committee) : true,
  )
  const order = intl.formatMessage(orderWords[sort])
  const clearFilters = () => {
    go(withoutFilters(search), q)
  }

  return (
    <>
      <RegisterHeader
        terms={terms}
        actions={
          scope.canExport ? (
            <Button
              variant="outline"
              disabled={!first || first.total === 0}
              onClick={() => {
                setExporting(true)
              }}
            >
              <FileDown aria-hidden="true" />
              {intl.formatMessage(drm.export)}
            </Button>
          ) : undefined
        }
      />
      <Toolbar
        search={search}
        q={q}
        scope={scope}
        terms={terms}
        facets={first?.facets}
        total={first?.total ?? 0}
        sort={
          <span className="sm:ms-auto">
            <SortButton<RegisterSort>
              value={sort}
              options={sorts.map((s) => ({ value: s, label: intl.formatMessage(sortLabels[s]) }))}
              onValueChange={(next) => {
                go({ ...search, sort: next }, q)
              }}
            />
          </span>
        }
        go={go}
        onClear={clearFilters}
      />

      <div className="flex flex-col gap-3">
        <p aria-live="polite" aria-atomic="true" className="text-[13px] text-muted-foreground">
          {first
            ? first.capped
              ? intl.formatMessage(drm.summaryCapped, { count: intl.formatNumber(first.total), order })
              : intl.formatMessage(drm.summary, { count: first.total, order })
            : results.isFetching
              ? intl.formatMessage(drm.searching)
              : null}
        </p>
        {filtersOnContent(search, q) ? (
          <p className="text-sm text-muted-foreground">{intl.formatMessage(drm.restrictedNote)}</p>
        ) : null}
        {refused ? (
          <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm font-medium">
            {intl.formatMessage(refused, terms)}
          </p>
        ) : null}
        {search.committee && scope.canCheckNumbers ? (
          <NumberCheck key={search.committee} forumId={search.committee} />
        ) : null}

        <RegisterResults
          rows={rows}
          total={first?.total}
          capped={first?.capped}
          pending={results.isPending}
          stale={results.isPlaceholderData}
          refusal={refusal?.kind}
          error={results.error}
          filtered={hasFilters(search) || q.length > 0}
          today={today}
          terms={terms}
          onRetry={() => void results.refetch()}
          onSearchAgain={() => void queryClient.resetQueries({ queryKey: key })}
          onClear={() => {
            go(withoutFilters(search), '')
          }}
          onOpen={(row) => {
            lastOpened = { key: keyText, decisionId: row.decisionId }
          }}
          more={{
            hasMore: results.hasNextPage && !results.isError,
            loading: results.isFetchingNextPage,
            onShowMore: () => void results.fetchNextPage(),
          }}
        />
      </div>

      {exporting && first ? (
        <ExportDialog
          open
          onClose={() => {
            setExporting(false)
          }}
          search={search}
          q={q}
          total={first.total}
          capped={first.capped}
          facets={first.facets}
          scope={scope}
        />
      ) : null}
    </>
  )
}

/**
 * The words and the filters (the Inbox's toolbar, 2026-12-17): the words box, then Committee and Outcome (each choice
 * with how many decisions it finds, while that filter is off), Date, Resolutions only and More filters (committee type,
 * memo type, state and the exceptions), and the sort. Each choice applies at once. On phones every filter is in the
 * Filters sheet.
 */
function Toolbar({
  search,
  q,
  scope,
  terms,
  facets,
  total,
  sort,
  go,
  onClear,
}: {
  search: RegisterSearch
  q: string
  scope: RegisterScopeView
  terms: TermValues
  facets: DecisionFacetsView | undefined
  total: number
  sort: ReactNode
  go: (next: RegisterSearch, words: string) => void
  onClear: () => void
}) {
  const intl = useIntl()
  const phone = usePhone()
  const set = (next: RegisterSearch) => {
    go(next, q)
  }
  const last = (values: string[]) => values[values.length - 1]

  const committees = [...scope.committees].sort((a, b) => a.name.localeCompare(b.name, intl.locale))
  const committee: ListFilter = {
    id: 'committee',
    label: intl.formatMessage(drm.committee, terms),
    kind: 'one',
    options: committees.map((c) => ({
      value: c.id,
      label: committeeName(intl, scope, c.id) ?? c.name,
      // The counts are of the search without this filter: once a committee is chosen, the others' are not known.
      ...(facets && !search.committee ? { count: facets.forums.find((f) => f.forumId === c.id)?.count ?? 0 } : {}),
    })),
    value: search.committee ? [search.committee] : [],
    onChange: (values) => {
      const next = last(values)
      set({ ...search, committee: next, sort: search.sort === 'number' && !next ? undefined : search.sort })
    },
    className: 'w-80',
  }
  const outcomeCounts = Boolean(facets) && !search.outcome
  const outcome: ListFilter = {
    id: 'outcome',
    label: intl.formatMessage(drm.outcome),
    kind: 'one',
    options: scope.outcomes.map((o) => ({
      value: o,
      label: outcomeWords(intl, o),
      ...(facets && outcomeCounts ? { count: facets.outcomes.find((f) => f.outcome === o)?.count ?? 0 } : {}),
    })),
    value: search.outcome ? [search.outcome] : [],
    onChange: (values) => {
      set({ ...search, outcome: OUTCOMES.find((o) => o === last(values)) })
    },
    // Outcome counts leave out restricted lines (design §1.3); the menu says so.
    note: outcomeCounts ? intl.formatMessage(drm.facetHint) : undefined,
    className: 'w-80',
  }
  const dates: CustomFilter = {
    id: 'dates',
    label: intl.formatMessage(drm.dates),
    value: datesWords(intl, search),
    onClear: () => {
      set({ ...search, from: undefined, to: undefined })
    },
    render: () => (
      <DateRange
        from={search.from ?? ''}
        to={search.to ?? ''}
        onDates={(start, end) => {
          set({ ...search, from: start || undefined, to: end || undefined })
        }}
      />
    ),
    className: 'w-72',
  }

  if (phone) {
    // Phones: every filter in the sheet, More filters' as lists of their own.
    const more: ListFilter[] = [
      ...(scope.committeeTypes.length > 1
        ? [
            {
              id: 'type',
              label: intl.formatMessage(drm.committeeType),
              kind: 'one' as const,
              options: scope.committeeTypes.map((t) => ({ value: t.id, label: t.name })),
              value: search.type ? [search.type] : [],
              onChange: (values: string[]) => {
                set({ ...search, type: last(values) })
              },
            },
          ]
        : []),
      {
        id: 'memoType',
        label: intl.formatMessage(drm.memoType),
        kind: 'one',
        options: [...scope.memoTypes]
          .sort((a, b) => a.name.localeCompare(b.name, intl.locale))
          .map((t) => ({ value: t.id, label: t.name })),
        value: search.memoType ? [search.memoType] : [],
        onChange: (values) => {
          set({ ...search, memoType: last(values) })
        },
        none: intl.formatMessage(drm.noMemoTypes),
      },
      {
        id: 'state',
        label: intl.formatMessage(drm.state),
        kind: 'one',
        options: scope.states.map((s) => ({ value: s, label: stateWords(intl, s) })),
        value: search.state ? [search.state] : [],
        onChange: (values) => {
          set({ ...search, state: STATES.find((s) => s === last(values)) })
        },
      },
      {
        id: 'flag',
        label: intl.formatMessage(drm.exceptions),
        kind: 'many',
        options: scope.flags.map((f) => ({ value: f, label: flagWords(intl, f) })),
        value: search.flag ?? [],
        onChange: (values) => {
          const flags = FLAGS.filter((f) => values.includes(f))
          set({ ...search, flag: flags.length ? flags : undefined })
        },
      },
    ]
    const resolutions: CustomFilter = {
      id: 'resolutions',
      label: intl.formatMessage(drm.resolutionsOnly),
      value: search.resolutions ? intl.formatMessage(drm.resolutionsOnly) : undefined,
      onClear: () => {
        set({ ...search, resolutions: undefined })
      },
      bare: true,
      render: () => (
        <Label className="min-h-11 font-normal">
          <Checkbox
            checked={search.resolutions ?? false}
            onCheckedChange={(checked) => {
              set({ ...search, resolutions: checked ? true : undefined })
            }}
          />
          {intl.formatMessage(drm.resolutionsOnly)}
        </Label>
      ),
    }
    return (
      <ListFilters
        label={intl.formatMessage(drm.toolbar)}
        words={q}
        wordsLabel={intl.formatMessage(drm.queryLabel)}
        placeholder={intl.formatMessage(drm.placeholder)}
        onWords={(words) => {
          go(search, words)
        }}
        filters={[committee, outcome, ...more]}
        custom={[dates, resolutions]}
        sort={sort}
        showLabel={intl.formatMessage(drm.committeeShow, { count: total })}
        onClear={onClear}
      />
    )
  }

  const moreOn = Number(Boolean(search.type)) + Number(Boolean(search.memoType)) + Number(Boolean(search.state))
  const moreCount = moreOn + (search.flag?.length ?? 0)
  return (
    <ListFilters
      label={intl.formatMessage(drm.toolbar)}
      words={q}
      wordsLabel={intl.formatMessage(drm.queryLabel)}
      placeholder={intl.formatMessage(drm.placeholder)}
      onWords={(words) => {
        go(search, words)
      }}
      filters={[committee, outcome]}
      custom={[dates]}
      extra={{
        node: (
          <>
            <Button
              variant="outline"
              aria-pressed={search.resolutions ?? false}
              className={cn('border-border-strong', !search.resolutions && 'border-dashed')}
              onClick={() => {
                set({ ...search, resolutions: search.resolutions ? undefined : true })
              }}
            >
              {search.resolutions ? <Check aria-hidden="true" /> : <CirclePlus aria-hidden="true" />}
              {intl.formatMessage(drm.resolutionsOnly)}
            </Button>
            <MoreFilters search={search} scope={scope} count={moreCount} set={set} />
          </>
        ),
        active: Boolean(search.resolutions) || moreCount > 0,
      }}
      sort={sort}
      showLabel={intl.formatMessage(drm.committeeShow, { count: total })}
      onClear={onClear}
    />
  )
}

/** The dates in words: "1 Oct 2026 – 30 Nov 2026", "From 1 Oct 2026", "Up to 30 Nov 2026"; none while off. */
function datesWords(intl: ReturnType<typeof useIntl>, search: RegisterSearch): string | undefined {
  const from = search.from ? dayWords(intl, search.from) : undefined
  const to = search.to ? dayWords(intl, search.to) : undefined
  if (from && to) return intl.formatMessage(drm.exportDates, { from, to })
  if (from) return intl.formatMessage(drm.exportFromOnly, { from })
  if (to) return intl.formatMessage(drm.exportToOnly, { to })
  return undefined
}

/**
 * The meeting's dates: from and to, each a day or none; the list follows each change. An end before the start is said
 * at the field and not searched.
 */
function DateRange({ from, to, onDates }: { from: string; to: string; onDates: (from: string, to: string) => void }) {
  const intl = useIntl()
  // The days as typed: a date is whole after its first digits ("2026-12-3"), so the list follows once they rest, and
  // the field is not rewritten under the reader's fingers by the search it started.
  const [draft, setDraft] = useState({ from, to })
  const [seen, setSeen] = useState({ from, to })
  /** The days this field gave the list last: the address coming back with them is not news. */
  const [sent, setSent] = useState<{ from: string; to: string }>()
  if (seen.from !== from || seen.to !== to) {
    setSeen({ from, to })
    // Set from outside (Clear, back and forward): the address wins.
    if (sent?.from !== from || sent.to !== to) setDraft({ from, to })
  }
  const wrong = draft.from !== '' && draft.to !== '' && draft.to < draft.from
  const apply = useEffectEvent(() => {
    setSent(draft)
    onDates(draft.from, draft.to)
  })
  useEffect(() => {
    if (wrong || (draft.from === from && draft.to === to)) return
    const timer = setTimeout(apply, DATE_REST_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [draft, from, to, wrong])
  return (
    <div className="flex flex-col gap-3">
      <Field label={intl.formatMessage(drm.from)}>
        {(p) => (
          <DatePicker
            {...p}
            value={draft.from}
            onChange={(day) => {
              setDraft((d) => ({ ...d, from: day }))
            }}
            {...(draft.to ? { max: draft.to } : {})}
          />
        )}
      </Field>
      <Field label={intl.formatMessage(drm.to)} error={wrong ? intl.formatMessage(drm.toBeforeFrom) : undefined}>
        {(p) => (
          <DatePicker
            {...p}
            value={draft.to}
            onChange={(day) => {
              setDraft((d) => ({ ...d, to: day }))
            }}
            {...(draft.from ? { min: draft.from } : {})}
          />
        )}
      </Field>
    </div>
  )
}

/**
 * More filters (desktop): committee type, memo type and state, and "Only those" with conditions, dissent, to be
 * ratified, corrected or with validity passed. Each applies at once; the button counts those on.
 */
function MoreFilters({
  search,
  scope,
  count,
  set,
}: {
  search: RegisterSearch
  scope: RegisterScopeView
  count: number
  set: (next: RegisterSearch) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const legend = useId()
  const label = intl.formatMessage(drm.moreFilters)
  const memoTypes = [...scope.memoTypes].sort((a, b) => a.name.localeCompare(b.name, intl.locale))
  const flags = search.flag ?? []
  const setFlag = (flag: Flag, on: boolean) => {
    const next = FLAGS.filter((f) => (f === flag ? on : flags.includes(f)))
    set({ ...search, flag: next.length ? next : undefined })
  }
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" className="text-text-2" />}>
        {count > 0 ? intl.formatMessage(drm.moreFiltersCount, { count }) : label}
        <ChevronDown aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={label} className="flex w-80 flex-col gap-3 p-3.5">
        {scope.committeeTypes.length > 1 ? (
          <Field label={intl.formatMessage(drm.committeeType)}>
            {(p) => (
              <ComboboxSelect
                {...p}
                value={search.type ?? ''}
                onValueChange={(next) => {
                  set({ ...search, type: next === '' ? undefined : (next ?? undefined) })
                }}
                options={[
                  { value: '', label: intl.formatMessage(drm.any) },
                  ...scope.committeeTypes.map((t) => ({ value: t.id, label: t.name })),
                ]}
                searchLabel={intl.formatMessage(drm.searchTypes, terms)}
                emptyText={intl.formatMessage(drm.noTypes, terms)}
              />
            )}
          </Field>
        ) : null}
        <Field label={intl.formatMessage(drm.memoType)}>
          {(p) => (
            <ComboboxSelect
              {...p}
              value={search.memoType ?? ''}
              onValueChange={(next) => {
                set({ ...search, memoType: next === '' ? undefined : (next ?? undefined) })
              }}
              options={[
                { value: '', label: intl.formatMessage(drm.any) },
                ...memoTypes.map((t) => ({ value: t.id, label: t.name })),
              ]}
              searchLabel={intl.formatMessage(drm.searchMemoTypes)}
              emptyText={intl.formatMessage(drm.noMemoTypes)}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(drm.state)}>
          {(p) => (
            <SimpleSelect
              {...p}
              value={search.state ?? ''}
              onValueChange={(value) => {
                set({ ...search, state: STATES.find((s) => s === value) })
              }}
              options={[
                { value: '', label: intl.formatMessage(drm.any) },
                ...scope.states.map((s) => ({ value: s, label: stateWords(intl, s) })),
              ]}
            />
          )}
        </Field>
        {scope.flags.length > 0 ? (
          <div role="group" aria-labelledby={legend} className="flex flex-col">
            <span id={legend} className="mb-1 text-sm font-medium">
              {intl.formatMessage(drm.exceptions)}
            </span>
            {scope.flags.map((flag) => (
              <Label key={flag} className="min-h-8 font-normal touch:min-h-11">
                <Checkbox
                  checked={flags.includes(flag)}
                  onCheckedChange={(checked) => {
                    setFlag(flag, checked)
                  }}
                />
                {flagWords(intl, flag)}
              </Label>
            ))}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
