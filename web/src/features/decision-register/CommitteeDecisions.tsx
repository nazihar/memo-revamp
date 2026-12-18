import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useIntl } from 'react-intl'
import { searchDecisionRegister } from '@/api/generated/sdk.gen'
import type { DecisionSearchRequest, ForumResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { holds, useMyAccess } from '@/features/access/access'
import { ListFilters } from '@/features/inbox/ListFilters'
import { readsRegister } from '@/features/resolutions/register'
import { rsm } from '@/features/resolutions/messages'
import { StartNumberDialog } from '@/features/resolutions/StartNumberDialog'
import { useTerms } from '@/features/terms/terms'
import { drm } from './messages'
import { useNumberCheck } from './number-check'
import { filtersOnContent, PAGE_SIZE, yearRange } from './register-params'
import { searchRefusal } from './register-problems'
import { RegisterResults } from './RegisterResults'
import { todayIso } from './words'

/** Query key of a committee's decisions; the words are in it in memory only, never in a URL. */
const KEY = 'committeeDecisions'

/**
 * A committee's Decisions tab (2026-12-15, the Committee board; it replaced the officers' Resolutions tab and the
 * members' "Decisions of this committee" link): the decision register filtered to the committee, the latest first, for
 * everyone who has the tab (`seesCommitteeDecisions`); the server decides what each reader sees in full. The list kit's
 * toolbar: words and a Year filter (on phones, the words on their own row and the year in the Filters sheet). Officers
 * and oversight check the numbers; administrators set the starting number.
 */
export function DecisionsTab({ forum }: { forum: ForumResponse }) {
  const intl = useIntl()
  const terms = useTerms()
  const access = useMyAccess()
  const queryClient = useQueryClient()
  const [words, setWords] = useState('')
  const [year, setYear] = useState<number>()
  const [starting, setStarting] = useState(false)
  /** The years seen so far, newest first. */
  const [years, setYears] = useState<readonly number[]>([])
  const officer = readsRegister(forum, holds(access.data, 'forum.read'))
  const check = useNumberCheck(forum.id)

  const body: DecisionSearchRequest = {
    forumIds: [forum.id],
    sort: 'NEWEST',
    limit: PAGE_SIZE,
    ...(words ? { text: words } : {}),
    ...(year ? yearRange(year) : {}),
  }
  const key = [KEY, body] as const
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
    // Refusals (rate limit, timeout, bad input) would only repeat; a lost connection may not.
    retry: (count, error) => count < 1 && !isProblem(error),
  })
  const first = results.data?.pages[0]
  const rows = useMemo(() => results.data?.pages.flatMap((p) => p.rows) ?? [], [results.data])
  const refusal = results.isError ? searchRefusal(results.error) : undefined
  const refusedField = refusal?.text ?? refusal?.dates ?? refusal?.filters
  const filtered = words !== '' || year !== undefined

  // A year chosen narrows the facets to itself: the years seen before stay on offer.
  const facetYears = first?.facets.years
  const [seenFacets, setSeenFacets] = useState(facetYears)
  if (facetYears !== seenFacets) {
    setSeenFacets(facetYears)
    const all = [...new Set([...years, ...(facetYears ?? []).map((y) => y.year)])].sort((x, y) => y - x)
    if (all.length !== years.length) setYears(all)
  }

  const clear = () => {
    setYear(undefined)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="me-auto min-w-0 max-sm:w-full">
          <ListFilters
            label={intl.formatMessage(drm.committeeSearch)}
            words={words}
            wordsLabel={intl.formatMessage(drm.committeeWords)}
            placeholder={intl.formatMessage(drm.committeeWords)}
            onWords={setWords}
            filters={[
              {
                id: 'year',
                label: intl.formatMessage(drm.committeeYear),
                kind: 'one',
                options: years.map((y) => ({ value: String(y), label: String(y) })),
                value: year ? [String(year)] : [],
                onChange: (values) => {
                  const next = Number(values[values.length - 1])
                  setYear(Number.isInteger(next) && next > 0 ? next : undefined)
                },
                none: intl.formatMessage(drm.committeeNoYears),
              },
            ]}
            showLabel={intl.formatMessage(drm.committeeShow, { count: first?.total ?? 0 })}
            onClear={clear}
          />
        </div>
        {officer || forum.canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            {officer ? check.button : null}
            {forum.canManage ? (
              <Button
                variant="outline"
                onClick={() => {
                  setStarting(true)
                }}
              >
                {intl.formatMessage(rsm.startNumber)}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">{intl.formatMessage(drm.committeeLead)}</p>
      <div
        role="status"
        className={check.words.length ? 'rounded-lg border bg-muted/50 px-3 py-2.5 text-sm' : 'sr-only'}
      >
        {check.words.map((w) => (
          <p key={w}>{w}</p>
        ))}
      </div>
      {filtersOnContent({}, words) ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(drm.restrictedNote)}</p>
      ) : null}
      {refusedField ? (
        <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm font-medium">
          {intl.formatMessage(refusedField, terms)}
        </p>
      ) : null}
      <RegisterResults
        rows={rows}
        total={first?.total}
        capped={first?.capped}
        committee={false}
        pending={results.isPending}
        stale={results.isPlaceholderData}
        refusal={refusal?.kind}
        error={results.error}
        filtered={filtered}
        today={todayIso()}
        terms={terms}
        onRetry={() => void results.refetch()}
        onSearchAgain={() => void queryClient.resetQueries({ queryKey: key })}
        onClear={() => {
          setWords('')
          clear()
        }}
        onOpen={() => undefined}
        more={{
          hasMore: results.hasNextPage && !results.isError,
          loading: results.isFetchingNextPage,
          onShowMore: () => void results.fetchNextPage(),
        }}
        emptyAll={intl.formatMessage(drm.committeeEmpty, terms)}
      />
      {starting ? (
        <StartNumberDialog
          forumId={forum.id}
          period={String(year ?? new Date().getFullYear())}
          onClose={() => {
            setStarting(false)
          }}
        />
      ) : null}
    </div>
  )
}
