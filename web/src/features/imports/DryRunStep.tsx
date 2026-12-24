import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, Play, Rows3, SearchX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  listImportProblemsInfiniteOptions,
  listImportProblemsOptions,
  listImportRowsInfiniteOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { startImportDryRun } from '@/api/generated/sdk.gen'
import type {
  ImportBatchView,
  ImportProblemView,
  ImportRowView,
  ListImportProblemsData,
} from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { EmptyState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ListFilters } from '@/components/page/ListFilters'
import { problemText } from './codes'
import { levelLabels, resultLabels, sheetLabels } from './format'
import { im, imv } from './messages'
import { stepRefusal } from './refusal'

type Level = ImportProblemView['level']
type Sheet = NonNullable<ImportProblemView['sheet']>
type Result = ImportRowView['result']
const LEVELS: Level[] = ['BATCH', 'ERROR', 'WARNING', 'FILE', 'INFO']
const SHEETS: Sheet[] = ['MEMOS', 'FILES', 'APPROVALS', 'ORIGINALS', 'BATCH']
const RESULTS: Result[] = ['READY', 'REJECTED', 'PENDING', 'IMPORTED', 'SKIPPED', 'FAILED', 'NOT_STARTED']

/**
 * Step 4, Dry run (ux-review M2): run it, follow it while it runs (the page polls the batch), then read its totals and
 * the problems, filtered by level, code, sheet and row, each with the sheet's row number, and the rows with their
 * results. Problems never show a subject; a row's subject shows only within the reader's clearance.
 */
export function DryRunStep({
  batch,
  onChanged,
  onRefused,
}: {
  batch: ImportBatchView
  onChanged: (next: ImportBatchView) => void
  onRefused: (error: unknown) => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  // The run's refusal, in the step's "Not done" alert (owner feedback 2026-12-19: never a passing toast).
  const [notDone, setNotDone] = useState<string[]>([])
  const running = batch.state === 'DRY_RUN'
  const counts = useQuery({
    ...listImportProblemsOptions({ path: { id: batch.id }, query: { limit: 1 } }),
    enabled: Boolean(batch.dryRunAt) && !running,
  })
  const byCode = counts.data?.byCode ?? {}

  useEffect(() => {
    // A new dry run (or a change) replaces the problems and rows.
    void queryClient.invalidateQueries({ queryKey: [{ _id: 'listImportProblems' }] })
    void queryClient.invalidateQueries({ queryKey: [{ _id: 'listImportRows' }] })
  }, [batch.version, queryClient])

  const run = async () => {
    setBusy(true)
    setNotDone([])
    try {
      const next = await startImportDryRun({ path: { id: batch.id }, throwOnError: true })
      onChanged(next.data)
    } catch (error) {
      setNotDone([stepRefusal(intl, error)])
      onRefused(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="step-dry-run" className="flex flex-col gap-4 rounded-md border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="step-dry-run" className="me-auto text-base font-semibold">
          {intl.formatMessage(im.stepDryRun)}
        </h2>
        {batch.allowedActions.includes('DRY_RUN') ? (
          <Button disabled={busy || running} onClick={() => void run()} data-testid="run-dry-run">
            <Play aria-hidden="true" />
            {intl.formatMessage(im.runDryRun)}
          </Button>
        ) : null}
      </div>
      <FormRefusal sentences={notDone} />
      <p role="status" className="text-sm" data-testid="dry-run-status">
        {running
          ? intl.formatMessage(im.dryRunning)
          : batch.dryRunAt
            ? intl.formatMessage(imv.lastRun, {
                date: intl.formatDate(batch.dryRunAt, { dateStyle: 'medium', timeStyle: 'short' }),
              })
            : intl.formatMessage(im.dryRunNever)}
      </p>
      {batch.dryRunAt && !running ? (
        <>
          <div className="flex flex-col gap-1 text-sm" data-testid="dry-run-totals">
            <p className="font-medium">
              {intl.formatMessage(imv.totals, {
                ready: batch.rows.READY ?? 0,
                rejected: batch.rows.REJECTED ?? 0,
                warnings: batch.problems.WARNING ?? 0,
                already: byCode.ALREADY_IMPORTED ?? 0,
              })}
            </p>
            <p>
              {intl.formatMessage(imv.originals, {
                received: batch.originals.received,
                unused: byCode.FILE_UNREFERENCED ?? 0,
                refused: batch.originals.refused,
              })}
            </p>
          </div>
          <Tabs defaultValue="problems">
            <TabsList aria-label={intl.formatMessage(im.stepDryRun)}>
              <TabsTrigger value="problems">{intl.formatMessage(im.problems)}</TabsTrigger>
              <TabsTrigger value="rows">{intl.formatMessage(im.rows)}</TabsTrigger>
            </TabsList>
            <TabsContent value="problems" className="pt-1">
              <ProblemList batchId={batch.id} />
            </TabsContent>
            <TabsContent value="rows" className="pt-1">
              <RowList batchId={batch.id} />
            </TabsContent>
          </Tabs>
        </>
      ) : null}
    </section>
  )
}

/**
 * The problems with their filters (level, code and sheet as filter buttons with their counts, the row number as the
 * words, and Clear filters while one is on; owner feedback 2026-12-19), in batches with Show more.
 */
export function ProblemList({ batchId }: { batchId: string }) {
  const intl = useIntl()
  const [level, setLevel] = useState<Level | ''>('')
  const [code, setCode] = useState('')
  const [sheet, setSheet] = useState<Sheet | ''>('')
  const [row, setRow] = useState('')
  const rowNumber = /^\d+$/.test(row.trim()) ? Number(row.trim()) : undefined
  const filters: Omit<NonNullable<ListImportProblemsData['query']>, 'limit'> = {
    ...(level ? { level: [level] } : {}),
    ...(code ? { code: [code] } : {}),
    ...(sheet ? { sheet } : {}),
    ...(rowNumber !== undefined ? { row: rowNumber } : {}),
  }
  const problems = useShowMore(
    (limit) => listImportProblemsInfiniteOptions({ path: { id: batchId }, query: { limit, ...filters } }),
    (page) => ({ items: page.problems, next: page.next }),
  )
  const first = problems.query.data?.pages[0]
  const byLevel = first?.byLevel ?? {}
  const byCode = first?.byCode ?? {}
  const narrowed = Boolean(level || code || sheet || row.trim())

  const columns: DataTableColumn<ImportProblemView>[] = [
    {
      id: 'level',
      header: intl.formatMessage(im.colLevel),
      cell: ({ row: r }) => intl.formatMessage(levelLabels[r.original.level]),
    },
    {
      id: 'sheet',
      header: intl.formatMessage(im.colSheet),
      cell: ({ row: r }) => (r.original.sheet ? intl.formatMessage(sheetLabels[r.original.sheet]) : ''),
    },
    {
      id: 'row',
      phoneLabel: true,
      header: intl.formatMessage(im.colRow),
      cell: ({ row: r }) => (
        <span className="tabular-nums">
          {r.original.rowNumber != null ? intl.formatNumber(r.original.rowNumber) : ''}
        </span>
      ),
    },
    {
      id: 'column',
      header: intl.formatMessage(im.colColumn),
      cell: ({ row: r }) =>
        r.original.column ? (
          <bdi dir="ltr" className="font-mono text-xs">
            {r.original.column}
          </bdi>
        ) : null,
    },
    {
      id: 'problem',
      phone: 'title',
      header: intl.formatMessage(im.colProblem),
      cell: ({ row: r }) => problemText(intl, r.original),
    },
  ]

  return (
    <div className="flex flex-col gap-3">
      <ListFilters
        label={intl.formatMessage(im.problemFilters)}
        words={row.trim()}
        wordsLabel={intl.formatMessage(im.rowSearch)}
        placeholder={intl.formatMessage(im.rowPlaceholder)}
        onWords={setRow}
        filters={[
          {
            id: 'level',
            label: intl.formatMessage(im.level),
            kind: 'one',
            options: LEVELS.map((l) => ({
              value: l,
              label: intl.formatMessage(levelLabels[l]),
              count: byLevel[l] ?? 0,
            })),
            value: level ? [level] : [],
            onChange: (values) => {
              setLevel(LEVELS.find((l) => l === values.at(-1)) ?? '')
            },
          },
          {
            id: 'code',
            label: intl.formatMessage(im.code),
            kind: 'one',
            // The codes found, which can be many: the choices get a field to find one from eight of them.
            options: Object.entries(byCode)
              .sort(([x], [y]) => x.localeCompare(y))
              .map(([c, n]) => ({ value: c, label: c, count: n })),
            value: code ? [code] : [],
            onChange: (values) => {
              setCode(values.at(-1) ?? '')
            },
            none: intl.formatMessage(im.noCodes),
          },
          {
            id: 'sheet',
            label: intl.formatMessage(im.sheet),
            kind: 'one',
            options: SHEETS.map((x) => ({ value: x, label: intl.formatMessage(sheetLabels[x]) })),
            value: sheet ? [sheet] : [],
            onChange: (values) => {
              setSheet(SHEETS.find((x) => x === values.at(-1)) ?? '')
            },
          },
        ]}
        showLabel={intl.formatMessage(im.showProblems)}
        onClear={() => {
          setLevel('')
          setCode('')
          setSheet('')
        }}
      />
      <div data-testid="problem-table">
        <DataTable
          caption={intl.formatMessage(im.problemsCaption)}
          columns={columns}
          getRowId={(p) => p.id}
          {...problems.table}
          empty={
            narrowed ? (
              <EmptyState
                icon={SearchX}
                title={intl.formatMessage(im.noProblems)}
                onClearFilters={() => {
                  setLevel('')
                  setCode('')
                  setSheet('')
                  setRow('')
                }}
              />
            ) : (
              <EmptyState
                icon={CircleCheck}
                title={intl.formatMessage(im.noProblemsYet)}
                description={intl.formatMessage(im.noProblemsLead)}
              />
            )
          }
        />
      </div>
    </div>
  )
}

/** The Memos rows with their results; the subject as the API returns it ("Restricted" above the reader's clearance). */
function RowList({ batchId }: { batchId: string }) {
  const intl = useIntl()
  const [result, setResult] = useState<Result | ''>('')
  const rows = useShowMore(
    (limit) =>
      listImportRowsInfiniteOptions({
        path: { id: batchId },
        query: { limit, ...(result ? { result: [result] } : {}) },
      }),
    (page) => ({ items: page.rows, next: page.next }),
  )

  const columns: DataTableColumn<ImportRowView>[] = [
    {
      id: 'row',
      phoneLabel: true,
      header: intl.formatMessage(im.colRow),
      cell: ({ row: r }) => <span className="tabular-nums">{intl.formatNumber(r.original.rowNumber)}</span>,
    },
    {
      id: 'legacyNumber',
      header: intl.formatMessage(im.colLegacyNumber),
      cell: ({ row: r }) =>
        r.original.legacyNumber ? (
          <bdi dir="ltr" className="font-mono text-xs">
            {r.original.legacyNumber}
          </bdi>
        ) : null,
    },
    {
      id: 'result',
      phone: 'badge',
      header: intl.formatMessage(im.colResult),
      cell: ({ row: r }) => intl.formatMessage(resultLabels[r.original.result]),
    },
    {
      id: 'codes',
      header: intl.formatMessage(im.colCodes),
      cell: ({ row: r }) =>
        r.original.codes.length ? (
          <bdi dir="ltr" className="font-mono text-xs">
            {r.original.codes.join(', ')}
          </bdi>
        ) : null,
    },
    {
      id: 'subject',
      phone: 'title',
      header: intl.formatMessage(im.colSubject),
      cell: ({ row: r }) =>
        r.original.restricted ? (
          <span className="text-muted-foreground">{intl.formatMessage(im.restricted)}</span>
        ) : (
          r.original.subject
        ),
    },
  ]

  return (
    <div className="flex flex-col gap-3">
      <ListFilters
        label={intl.formatMessage(im.rowFilters)}
        filters={[
          {
            id: 'result',
            label: intl.formatMessage(im.result),
            kind: 'one',
            options: RESULTS.map((r) => ({ value: r, label: intl.formatMessage(resultLabels[r]) })),
            value: result ? [result] : [],
            onChange: (values) => {
              setResult(RESULTS.find((r) => r === values.at(-1)) ?? '')
            },
          },
        ]}
        showLabel={intl.formatMessage(im.showRows)}
        onClear={() => {
          setResult('')
        }}
      />
      <div data-testid="row-table">
        <DataTable
          caption={intl.formatMessage(im.rowsCaption)}
          columns={columns}
          getRowId={(r) => r.rowId}
          {...rows.table}
          empty={
            result ? (
              <EmptyState
                icon={SearchX}
                title={intl.formatMessage(im.noRows)}
                onClearFilters={() => {
                  setResult('')
                }}
              />
            ) : (
              <EmptyState
                icon={Rows3}
                title={intl.formatMessage(im.noRowsYet)}
                description={intl.formatMessage(im.noRowsLead)}
              />
            )
          }
        />
      </div>
    </div>
  )
}
