import { Link } from '@tanstack/react-router'
import { FileSpreadsheet, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { exportCommitteeAttendance } from '@/api/generated/sdk.gen'
import type { MemberAttendanceResponse } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { SortButton } from '@/components/page/SortButton'
import { EmptyState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import type { PeriodSearch } from './analytics-params'
import { DataBar } from './bars'
import { am, amt, amv } from './messages'
import { formatDay, periodQuery } from './period'
import type { Detail } from './shared'
import { titleLink } from '@/components/ui/link-styles'
import { End } from './table-bits'
import { nameOf, rateWords, roleWords, sortMembers } from './words'

type Sort = 'name' | 'rate'

/**
 * A committee's Attendance tab (flow AV; it was a page of its own until 2026-12-17): attendance per seat holder over
 * the period for officers and oversight, with the sort and the export for the annual report on the right; a member
 * reads their own row and the committee's total. An alternate's attendance is "by alternate", never the member's. A
 * seat that began or ended inside the period says so beside the meetings expected ("(from 15 Dec)", E09-D12). Cards on
 * a phone.
 */
export function AttendanceTab({
  data,
  sort,
  period,
  onSort,
}: {
  data: Detail
  sort: 'rate' | undefined
  period: PeriodSearch
  onSort: (sort: 'rate' | undefined) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const a = data.attendance
  const total = rateWords(intl, a.summary.ratePercent)
  const rows = sortMembers(a.members, sort, intl.locale)
  const own = a.ownRowOnly ? a.members[0] : undefined
  const anyAlternate = rows.some((r) => r.byAlternate > 0)
  const exportable = data.access === 'FULL' && !a.membersOmitted
  const orders: { value: Sort; label: string }[] = [
    { value: 'name', label: intl.formatMessage(am.orderName) },
    { value: 'rate', label: intl.formatMessage(am.orderRate) },
  ]
  const member = (r: MemberAttendanceResponse) => (
    <Link
      to="/analytics/committees/$forumId/attendance/$userId"
      params={{ forumId: data.forumId, userId: r.userId }}
      search={period}
      className={titleLink}
    >
      {nameOf(intl, r)}
    </Link>
  )
  const columns = phone ? phoneColumns(intl, data, member) : tableColumns(intl, data, member)
  return (
    <>
      {rows.length > 1 || exportable ? (
        // Export, then the sort at the toolbar's end (owner feedback 2026-12-19).
        <div className="flex flex-wrap items-center justify-end gap-2">
          {exportable ? <ExportButton forumId={data.forumId} period={period} /> : null}
          {rows.length > 1 ? (
            <SortButton<Sort>
              value={sort ?? 'name'}
              options={orders}
              onValueChange={(value) => {
                onSort(value === 'rate' ? 'rate' : undefined)
              }}
            />
          ) : null}
        </div>
      ) : null}
      {a.ownRowOnly ? (
        <p className="text-sm">
          {own
            ? intl.formatMessage(amv.ownRow, {
                forum: terms.forum ?? '',
                attended: own.attended,
                expected: own.expected,
                rate: rateWords(intl, own.ratePercent),
                overall: total,
              })
            : intl.formatMessage(am.noOwnRow)}
        </p>
      ) : null}
      {a.membersOmitted ? (
        <p role="note" className="rounded-md border bg-card p-4 text-sm">
          {intl.formatMessage(am.membersOmitted)}
        </p>
      ) : rows.length === 0 ? (
        a.ownRowOnly ? null : (
          <EmptyState icon={Users} title={intl.formatMessage(am.noRows)} />
        )
      ) : (
        <>
          <p className="text-meta text-muted-foreground">
            {intl.formatMessage(amv.membersLine, {
              count: rows.length,
              order: intl.formatMessage(sort === 'rate' ? am.orderRateLine : am.orderNameLine),
            })}
          </p>
          <DataTable
            caption={intl.formatMessage(amv.attendanceHeading, { committee: data.name })}
            columns={columns}
            rows={rows}
            getRowId={(r) => r.userId}
            {...(exportable ? { note: intl.formatMessage(amt.exportHint, terms) } : {})}
          />
        </>
      )}
      {anyAlternate ? <p className="text-xs text-muted-foreground">{intl.formatMessage(am.altNote)}</p> : null}
    </>
  )
}

type Column = DataTableColumn<MemberAttendanceResponse>

function tableColumns(intl: IntlShape, data: Detail, member: (r: MemberAttendanceResponse) => ReactNode): Column[] {
  const count = (id: string, header: string, value: (r: MemberAttendanceResponse) => string): Column => ({
    id,
    header: () => <End>{header}</End>,
    cell: ({ row }) => <End>{value(row.original)}</End>,
  })
  return [
    {
      id: 'member',
      phone: 'title',
      rowHeader: true,
      grow: true,
      header: intl.formatMessage(am.colMember),
      cell: ({ row }) => member(row.original),
    },
    {
      id: 'role',
      header: intl.formatMessage(am.colRole),
      cell: ({ row }) => <span className="whitespace-nowrap">{roleWords(intl, row.original.role)}</span>,
    },
    count('expected', intl.formatMessage(am.colExpected), (r) => expectedWords(intl, r, data)),
    count('attended', intl.formatMessage(am.colAttended), (r) => intl.formatNumber(r.attended)),
    count('remote', intl.formatMessage(am.colRemote), (r) => intl.formatNumber(r.remote)),
    count('apologies', intl.formatMessage(am.colApologies), (r) => apologiesWords(intl, r)),
    count('absent', intl.formatMessage(am.colAbsent), (r) => intl.formatNumber(r.absent)),
    {
      id: 'rate',
      header: () => <End>{intl.formatMessage(am.colRate)}</End>,
      cell: ({ row }) => (
        <span className="flex items-center justify-end gap-2">
          {row.original.ratePercent != null ? (
            <DataBar value={row.original.ratePercent} className="w-14 min-w-14 flex-none" />
          ) : null}
          <span className="min-w-10 text-end tabular-nums">{rateWords(intl, row.original.ratePercent)}</span>
        </span>
      ),
    },
  ]
}

/** Phones: a card per person. The name; the role and the rate; attended and remote; apologies and absent. */
function phoneColumns(intl: IntlShape, data: Detail, member: (r: MemberAttendanceResponse) => ReactNode): Column[] {
  return [
    { id: 'member', phone: 'title', header: '', cell: ({ row }) => member(row.original) },
    { id: 'role', phone: 'meta', header: '', cell: ({ row }) => roleWords(intl, row.original.role) },
    { id: 'rate', phone: 'meta', header: '', cell: ({ row }) => rateWords(intl, row.original.ratePercent) },
    {
      id: 'attended',
      phone: { line: 1 },
      header: '',
      cell: ({ row }) =>
        intl.formatMessage(amv.cardAttended, {
          attended: row.original.attended,
          expected: expectedWords(intl, row.original, data),
        }),
    },
    {
      id: 'remote',
      phone: { line: 1 },
      header: '',
      cell: ({ row }) => intl.formatMessage(amv.cardRemote, { count: row.original.remote }),
    },
    {
      id: 'apologies',
      phone: { line: 2 },
      header: '',
      cell: ({ row }) => intl.formatMessage(amv.cardApologies, { apologies: apologiesWords(intl, row.original) }),
    },
    {
      id: 'absent',
      phone: { line: 2 },
      header: '',
      cell: ({ row }) => intl.formatMessage(amv.cardAbsent, { count: row.original.absent }),
    },
  ]
}

function ExportButton({ forumId, period }: { forumId: string; period: PeriodSearch }) {
  const intl = useIntl()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const download = async () => {
    setBusy(true)
    try {
      const { data } = await exportCommitteeAttendance({
        path: { forumId },
        query: periodQuery(period),
        parseAs: 'blob',
        throwOnError: true,
      })
      const url = URL.createObjectURL(data)
      const link = document.createElement('a')
      link.href = url
      link.download = `attendance-${new Date().toISOString().slice(0, 10)}.xlsx`
      link.click()
      URL.revokeObjectURL(url)
      toast.show(intl.formatMessage(am.exported), 'success')
    } catch (problem) {
      const limited = problemType(problem) === PROBLEM.rateLimited || (isProblem(problem) && problem.status === 429)
      toast.show(intl.formatMessage(limited ? am.exportTooMany : am.exportFailed), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button variant="outline" className="touch:px-3" disabled={busy} onClick={() => void download()}>
      <FileSpreadsheet aria-hidden="true" />
      {intl.formatMessage(am.export)}
    </Button>
  )
}

/** The meetings a seat holder was expected at, with the day their seat began or ended inside the period (E09-D12). */
function expectedWords(intl: IntlShape, r: MemberAttendanceResponse, data: Detail) {
  const short = (day: string) => formatDay(intl, day, { day: 'numeric', month: 'short' })
  const from = r.seatFrom > data.from ? short(r.seatFrom) : undefined
  const to = r.seatTo < data.to ? short(r.seatTo) : undefined
  if (from && to) return intl.formatMessage(amv.expectedFromTo, { expected: r.expected, from, to })
  if (from) return intl.formatMessage(amv.expectedFrom, { expected: r.expected, from })
  if (to) return intl.formatMessage(amv.expectedTo, { expected: r.expected, to })
  return intl.formatNumber(r.expected)
}

/** Apologies, with how many of them an alternate attended for. */
function apologiesWords(intl: IntlShape, r: MemberAttendanceResponse) {
  return r.byAlternate > 0
    ? intl.formatMessage(amv.apologiesAlt, { apologies: r.apologies, alternate: r.byAlternate })
    : intl.formatNumber(r.apologies)
}
