import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Play } from 'lucide-react'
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
import { useShowMore } from '@/components/page/use-show-more'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { problemText } from './codes'
import { levelLabels, resultLabels, sheetLabels } from './format'
import { im, imv } from './messages'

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
    try {
      const next = await startImportDryRun({ path: { id: batch.id }, throwOnError: true })
      onChanged(next.data)
    } catch (error) {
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

/** The problems with their filters (level, code, sheet, row) and counts, in batches with Show more. */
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
  const any = intl.formatMessage(im.any)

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
      <div className="flex flex-wrap items-end gap-3" data-testid="problem-filters">
        <Field label={intl.formatMessage(im.level)} className="w-44">
          {(p) => (
            <SimpleSelect<Level | ''>
              {...p}
              value={level}
              onValueChange={setLevel}
              options={[
                { value: '', label: any },
                ...LEVELS.map((l) => ({
                  value: l,
                  label: intl.formatMessage(imv.levelCount, {
                    level: intl.formatMessage(levelLabels[l]),
                    count: byLevel[l] ?? 0,
                  }),
                })),
              ]}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(im.code)} className="w-64">
          {(p) => (
            // The codes found, which can be many: a Combobox (redesign E02 T6b, design §5).
            <ComboboxSelect
              {...p}
              value={code}
              onValueChange={(next) => {
                setCode(next ?? '')
              }}
              options={[
                { value: '', label: any },
                ...Object.entries(byCode)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([c, n]) => ({ value: c, label: intl.formatMessage(imv.levelCount, { level: c, count: n }) })),
              ]}
              searchLabel={intl.formatMessage(im.searchCodes)}
              emptyText={intl.formatMessage(im.noCodes)}
              // Codes read left to right on an Arabic page; "Any code" keeps its own direction.
              dir="auto"
            />
          )}
        </Field>
        <Field label={intl.formatMessage(im.sheet)} className="w-40">
          {(p) => (
            <SimpleSelect<Sheet | ''>
              {...p}
              value={sheet}
              onValueChange={setSheet}
              options={[
                { value: '', label: any },
                ...SHEETS.map((s) => ({ value: s, label: intl.formatMessage(sheetLabels[s]) })),
              ]}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(im.row)} className="w-28">
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              value={row}
              onChange={(e) => {
                setRow(e.target.value)
              }}
            />
          )}
        </Field>
      </div>
      <div data-testid="problem-table">
        <DataTable
          caption={intl.formatMessage(im.problemsCaption)}
          columns={columns}
          getRowId={(p) => p.id}
          {...problems.table}
          empty={intl.formatMessage(im.noProblems)}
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
      <Field label={intl.formatMessage(im.result)} className="w-44">
        {(p) => (
          <SimpleSelect<Result | ''>
            {...p}
            value={result}
            onValueChange={setResult}
            options={[
              { value: '', label: intl.formatMessage(im.any) },
              ...RESULTS.map((r) => ({ value: r, label: intl.formatMessage(resultLabels[r]) })),
            ]}
          />
        )}
      </Field>
      <div data-testid="row-table">
        <DataTable
          caption={intl.formatMessage(im.rowsCaption)}
          columns={columns}
          getRowId={(r) => r.rowId}
          {...rows.table}
          empty={intl.formatMessage(im.noRows)}
        />
      </div>
    </div>
  )
}
