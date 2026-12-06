import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  checkResolutionRegisterOptions,
  getResolutionRegisterInfiniteOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { startResolutionCounter } from '@/api/generated/sdk.gen'
import type { ForumResponse, ResolutionEntryResponse } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { ErrorState, LoadingState } from '@/components/page/States'
import { useListBatch } from '@/components/page/use-show-more'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field } from '@/components/ui/field'
import { useAppForm, type Refusal } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { FormDialog } from '@/components/ui/form-dialog'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { rsm, rsmt, rsmv } from './messages'
import { checkWords } from './register'

/**
 * The committee's resolutions (flow AC1): the register for a period (the latest first), each number linking to its
 * resolution; a row the reader may not see in full says "Restricted"; a void number says why. "Check the register"
 * answers whether every number from the first to the last is accounted for. Administrators (`forums.manage`) set the
 * starting number for going live (flow AI, with a step-up). The list grows with Show more and is a list of cards on
 * phones (redesign E02 T6c): the number, the item, the meeting and the memo, then the outcome (redesign E09 T4).
 */
export function ResolutionsTab({ forum }: { forum: ForumResponse }) {
  const intl = useIntl()
  const terms = useTerms()
  const titleId = useId()
  const batch = useListBatch()
  const columns = useColumns()
  const [period, setPeriod] = useState<string>()
  const [checking, setChecking] = useState(false)
  const [starting, setStarting] = useState(false)
  const query = { path: { forumId: forum.id }, query: { ...(period ? { period } : {}), limit: batch } }
  const register = useInfiniteQuery({
    ...getResolutionRegisterInfiniteOptions(query),
    initialPageParam: query,
    getNextPageParam: (last) => last.next ?? undefined,
  })
  const shown = register.data?.pages[0]?.period ?? period
  const check = useQuery({
    ...checkResolutionRegisterOptions({ path: { forumId: forum.id }, query: shown ? { period: shown } : {} }),
    enabled: checking,
  })

  if (register.isPending) return <LoadingState rows={3} />
  if (register.isError) return <ErrorState error={register.error} onRetry={() => void register.refetch()} />
  const first = register.data.pages[0]
  const rows = register.data.pages.flatMap((p) => p.entries)
  const periods = first?.periods ?? []
  const caption = intl.formatMessage(rsmv.registerTitle, { committee: forum.name })

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-base font-semibold">
            {caption}
          </h2>
          <p className="text-sm text-muted-foreground">{intl.formatMessage(rsmt.lead, terms)}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {periods.length > 1 ? (
            <Field label={intl.formatMessage(rsm.year)} className="w-32 sm:w-40">
              {(p) => (
                // The years grow with the register: a Combobox (redesign E02 design §5).
                <ComboboxSelect
                  {...p}
                  value={shown ?? null}
                  onValueChange={(next) => {
                    if (next === null) return
                    setPeriod(next)
                    setChecking(false)
                  }}
                  options={periods.map((x) => ({ value: x, label: x }))}
                  searchLabel={intl.formatMessage(rsm.searchYears)}
                  emptyText={intl.formatMessage(rsm.noYears)}
                />
              )}
            </Field>
          ) : null}
          {rows.length ? (
            <Button
              variant="outline"
              onClick={() => {
                setChecking(true)
                void check.refetch()
              }}
            >
              {intl.formatMessage(rsm.check)}
            </Button>
          ) : null}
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
      </div>
      {checking && check.data ? (
        <div role="status" className="rounded-lg border bg-muted/50 px-3 py-2.5 text-sm">
          {checkWords(intl, check.data).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}
      {rows.length === 0 ? (
        <p className="text-base">{intl.formatMessage(rsm.none)}</p>
      ) : (
        <DataTable
          caption={caption}
          columns={columns}
          rows={rows}
          getRowId={(r) => r.id}
          more={{
            hasMore: register.hasNextPage,
            loading: register.isFetchingNextPage,
            failed: register.isFetchNextPageError,
            onShowMore: () => void register.fetchNextPage(),
          }}
        />
      )}
      {starting ? (
        <StartNumberDialog
          forumId={forum.id}
          period={shown ?? String(new Date().getFullYear())}
          onClose={() => {
            setStarting(false)
          }}
        />
      ) : null}
    </section>
  )
}

/** The register's columns: the number opens the resolution (the card's title on phones). */
function useColumns(): DataTableColumn<ResolutionEntryResponse>[] {
  const intl = useIntl()
  const restricted = intl.formatMessage(rsm.restricted)
  return [
    {
      id: 'number',
      header: intl.formatMessage(rsm.colNumber),
      phone: 'title',
      cell: ({ row: { original: r } }) => (
        <Link
          to="/resolutions/$resolutionId"
          params={{ resolutionId: r.id }}
          className="font-medium underline underline-offset-4"
          dir="ltr"
        >
          {r.number}
        </Link>
      ),
    },
    {
      id: 'meeting',
      phone: { line: 2 },
      header: intl.formatMessage(rsm.colMeeting),
      cell: ({ row: { original: r } }) =>
        r.meetingLabel ? (
          <Link
            to="/meetings/$meetingId"
            params={{ meetingId: r.meetingId }}
            className="underline-offset-4 hover:underline"
          >
            {r.meetingLabel}
          </Link>
        ) : null,
    },
    {
      id: 'item',
      phone: { line: 1 },
      header: intl.formatMessage(rsm.colItem),
      cell: ({ row: { original: r } }) =>
        [r.itemNumber, r.restricted ? restricted : r.itemTitle].filter(Boolean).join('  '),
    },
    {
      id: 'outcome',
      phone: { line: 3 },
      header: intl.formatMessage(rsm.colOutcome),
      cell: ({ row: { original: r } }) => {
        const outcome =
          r.state === 'VOID'
            ? r.voidReason
              ? intl.formatMessage(rsmv.voidReason, { reason: r.voidReason })
              : intl.formatMessage(rsm.void)
            : r.restricted
              ? restricted
              : (r.outcomeLabel ?? '')
        return (
          <>
            {r.state === 'VOID' ? <Badge tone="neutral">{intl.formatMessage(rsm.void)}</Badge> : null} {outcome}
          </>
        )
      },
    },
    {
      id: 'memo',
      phone: { line: 2 },
      header: intl.formatMessage(rsm.colMemo),
      cell: ({ row: { original: r } }) =>
        r.restricted ? (
          restricted
        ) : r.memo ? (
          <Link to="/memos/$memoId" params={{ memoId: r.memo.id }} className="underline-offset-4 hover:underline">
            {r.memo.reference ?? intl.formatMessage(rsm.colMemo)}
          </Link>
        ) : (
          intl.formatMessage(rsm.noMemo)
        ),
    },
  ]
}

/**
 * "Set the starting resolution number…" (flow AI, design §1.3): once per committee and period, before the first number,
 * by `forums.manage` with a fresh step-up. Refusals in words: `ALREADY_STARTED`, `FORMAT`, `RANGE`.
 */
function StartNumberDialog({ forumId, period, onClose }: { forumId: string; period: string; onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const form = useAppForm({ defaultValues: { period, next: '' } })
  const submit = async ({ period: value, next }: { period: string; next: string }): Promise<Refusal | undefined> => {
    const key = newIdempotencyKey()
    try {
      await withStepUp(() =>
        startResolutionCounter({
          path: { forumId, period: value.trim() },
          body: { next: Number(next) },
          headers: { 'Idempotency-Key': key },
          throwOnError: true,
        }),
      )
      toast.show(intl.formatMessage(rsm.startDone), 'success')
      await queryClient.invalidateQueries({
        predicate: (q) => (q.queryKey[0] as { _id?: string } | undefined)?._id?.includes('Resolution') ?? false,
      })
      onClose()
      return undefined
    } catch (problem) {
      if (problemType(problem) === PROBLEM.stepUpRequired) return intl.formatMessage(rsm.stepUpCancelled)
      if (!isProblem(problem)) return intl.formatMessage(rsm.failed)
      const code = problem.reason ?? problem.errors?.[0]?.code
      if (code === 'ALREADY_STARTED') return intl.formatMessage(rsm.ALREADY_STARTED)
      if (code === 'FORMAT') return { fields: { period: intl.formatMessage(rsm.FORMAT) } }
      if (code === 'RANGE') return { fields: { next: intl.formatMessage(rsm.RANGE) } }
      return intl.formatMessage(rsm.failed)
    }
  }
  return (
    <FormDialog
      large
      form={form}
      title={intl.formatMessage(rsm.startTitle)}
      description={intl.formatMessage(rsm.startLead)}
      submitLabel={intl.formatMessage(rsm.startSubmit)}
      cancelLabel={intl.formatMessage(rsm.cancel)}
      onSubmit={submit}
      onClose={onClose}
    >
      <form.AppField name="period">
        {(field) => (
          <field.TextField
            label={intl.formatMessage(rsm.startPeriod)}
            hint={intl.formatMessage(rsm.startPeriodHint)}
            required
            dir="ltr"
          />
        )}
      </form.AppField>
      <form.AppField
        name="next"
        validators={{
          onDynamic: ({ value }) => {
            const n = Number(value)
            return value.trim() && Number.isInteger(n) && n >= 1 ? undefined : intl.formatMessage(rsm.RANGE)
          },
        }}
      >
        {(field) => (
          <field.TextField label={intl.formatMessage(rsm.startNext)} required inputMode="numeric" className="w-48" />
        )}
      </form.AppField>
    </FormDialog>
  )
}
