import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarX2, ChevronLeft, ChevronRight, Plus, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listWorkflowCalendarDaysOptions } from '@/api/generated/@tanstack/react-query.gen'
import { removeWorkflowCalendarDay, setWorkflowCalendarDays } from '@/api/generated/sdk.gen'
import type { CalendarDayResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { RowActions } from '@/components/page/RowActions'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { TableScroll } from '@/components/page/TableScroll'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { atMost, notBefore, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from '@/components/ui/table'
import { orgToday } from '@/lib/org-today'
import { cn } from '@/lib/utils'
import { calendarMessages as m, calendarValues as mv } from './calendar-messages'
import {
  DUE_EXAMPLE_KEY,
  dayKind,
  monthOf,
  monthRange,
  monthWeeks,
  shiftMonth,
  weekdayName,
  type DayKind,
  type Week,
} from './month'
import { useConfirm } from '@/components/ui/confirm'

/** Every month's special days, after a change that may touch several months. */
const ALL_DAYS = [{ _id: 'listWorkflowCalendarDays' }]

function dayLocale(intl: IntlShape): string {
  return intl.locale.split('-')[0] === 'en' ? 'en-GB' : intl.locale
}

/** "Wed 16 Dec" for the list, "Wednesday 16 December 2026" for names. */
function dayText(intl: IntlShape, iso: string, long = false): string {
  return new Intl.DateTimeFormat(
    dayLocale(intl),
    long
      ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }
      : { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' },
  ).format(new Date(`${iso}T12:00:00Z`))
}

const hoursOf = (day: CalendarDayResponse) => day.periods.map((p) => p.join('–')).join(', ')

const CELL: Record<DayKind, string> = {
  working: 'text-foreground hover:bg-hover',
  off: 'text-muted-foreground hover:bg-hover',
  closed: 'border-status-danger-border bg-status-danger-bg font-semibold text-status-danger-fg',
  hours: 'border-status-warn-border bg-status-warn-bg font-semibold text-status-warn-fg',
}

/**
 * Holidays and special days (board `BusinessCalendar`): a month grid, Sunday first, with closed days red, days with
 * other hours amber and days off grey (the legend says so); a day opens the dialog for that day. Under it the month's
 * special days with Remove, and "Add a day or a range" in the card's header.
 */
export function MonthCard({ week }: { week: Week }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const today = orgToday()
  const [month, setMonth] = useState(() => monthOf(today))
  const [adding, setAdding] = useState<{ first: string }>()
  const [alert, setAlert] = useState<string>()
  const [confirm, confirmDialog] = useConfirm()
  const range = monthRange(month)
  const days = useQuery(listWorkflowCalendarDaysOptions({ query: range }))
  const special = new Map((days.data ?? []).map((d) => [d.day, d]))
  const monthName = new Intl.DateTimeFormat(dayLocale(intl), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(month.year, month.month, 15)))

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ALL_DAYS })
    await queryClient.invalidateQueries({ queryKey: DUE_EXAMPLE_KEY })
  }

  const remove = async (day: string) => {
    setAlert(undefined)
    try {
      await removeWorkflowCalendarDay({ path: { day }, throwOnError: true })
      await refresh()
    } catch (problem) {
      setAlert((isProblem(problem) ? problem.detail : undefined) ?? intl.formatMessage(m.failed))
    }
  }

  const cellName = (iso: string, kind: DayKind) => {
    const day = dayText(intl, iso, true)
    const found = special.get(iso)
    if (kind === 'closed') return intl.formatMessage(mv.cellClosed, { day })
    if (kind === 'hours' && found) return intl.formatMessage(mv.cellHours, { day, hours: hoursOf(found) })
    if (kind === 'off') return intl.formatMessage(mv.cellOff, { day })
    return day
  }

  return (
    <Card role="region" aria-labelledby="calendar-days">
      <CardHeader>
        <CardTitle as="h2" id="calendar-days">
          {intl.formatMessage(m.days)}
        </CardTitle>
        <CardAction>
          <Button
            onClick={() => {
              setAdding({ first: today })
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(m.addDays)}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(m.previousMonth)}
            onClick={() => {
              setMonth(shiftMonth(month, -1))
            }}
          >
            <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <span className="min-w-40 text-center text-sm font-medium" aria-live="polite">
            {monthName}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(m.nextMonth)}
            onClick={() => {
              setMonth(shiftMonth(month, 1))
            }}
          >
            <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </div>
        {days.isError ? (
          <ErrorState error={days.error} onRetry={() => void days.refetch()} />
        ) : (
          <>
            <TableScroll className="max-w-xl">
              <table className="w-full min-w-72 table-fixed border-separate border-spacing-1 text-sm">
                <caption className="sr-only">{monthName}</caption>
                <thead>
                  <tr>
                    {Array.from({ length: 7 }, (_, i) => (
                      <th
                        key={i}
                        scope="col"
                        abbr={weekdayName(intl.locale, i)}
                        className="pb-1 text-xs font-medium text-muted-foreground"
                      >
                        {weekdayName(intl.locale, i, 'short')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthWeeks(month).map((row, r) => (
                    <tr key={r}>
                      {row.map((iso, c) => {
                        if (!iso) return <td key={c} />
                        const kind = dayKind(iso, week, special)
                        return (
                          <td key={c} className="p-0">
                            <button
                              type="button"
                              aria-label={cellName(iso, kind)}
                              aria-current={iso === today ? 'date' : undefined}
                              data-kind={kind}
                              className={cn(
                                'flex h-11 w-full items-center justify-center rounded-md border border-transparent tabular-nums focus-visible:-outline-offset-2',
                                CELL[kind],
                                iso === today && 'ring-1 ring-foreground',
                              )}
                              onClick={() => {
                                setAdding({ first: iso })
                              }}
                            >
                              {Number(iso.slice(8))}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
            <ul
              aria-label={intl.formatMessage(m.legend)}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
            >
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-3 rounded-sm border border-status-danger-border bg-status-danger-bg"
                />
                {intl.formatMessage(m.closed)}
              </li>
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-3 rounded-sm border border-status-warn-border bg-status-warn-bg"
                />
                {intl.formatMessage(m.otherHours)}
              </li>
              <li>{intl.formatMessage(m.notWorkingDays)}</li>
            </ul>
          </>
        )}
        {alert ? (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>{intl.formatMessage(m.notDone)}</AlertTitle>
            <AlertDescription>{alert}</AlertDescription>
          </Alert>
        ) : null}
        {days.isPending ? (
          <LoadingState />
        ) : days.isError ? null : days.data.length === 0 ? (
          <EmptyState
            icon={CalendarX2}
            title={intl.formatMessage(m.noDays)}
            description={intl.formatMessage(m.noDaysLead)}
          />
        ) : (
          // The month's special days on the kit's table parts, Remove at each row's end (owner feedback 2026-12-19).
          <div className="rounded-lg border">
            <Table>
              <caption className="sr-only">{intl.formatMessage(m.days)}</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col">{intl.formatMessage(m.colDay)}</TableHead>
                  <TableHead scope="col">{intl.formatMessage(m.colHours)}</TableHead>
                  <TableHead scope="col">{intl.formatMessage(m.note)}</TableHead>
                  <TableHead scope="col">
                    <span className="sr-only">{intl.formatMessage(m.colActions)}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {days.data.map((d) => (
                  <TableRow key={d.day}>
                    <TableRowHead className="whitespace-nowrap">{dayText(intl, d.day)}</TableRowHead>
                    <TableCell>
                      {d.periods.length === 0 ? (
                        <Badge tone="neutral">{intl.formatMessage(m.closed)}</Badge>
                      ) : (
                        <Badge tone="warn">
                          <span dir="ltr">{hoursOf(d)}</span>
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{d.note}</TableCell>
                    <TableCell>
                      <RowActions>
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={intl.formatMessage(mv.removeDay, { day: dayText(intl, d.day, true) })}
                          onClick={() => {
                            confirm({
                              title: intl.formatMessage(mv.removeDayTitle, { day: dayText(intl, d.day, true) }),
                              description: intl.formatMessage(m.removeDayText),
                              confirmLabel: intl.formatMessage(m.removeDayConfirm),
                              destructive: true,
                              onConfirm: () => void remove(d.day),
                            })
                          }}
                        >
                          {intl.formatMessage(m.removeDayConfirm)}
                        </Button>
                      </RowActions>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      {confirmDialog}
      {adding ? (
        <DayDialog
          first={adding.first}
          onSaved={async (first) => {
            setMonth(monthOf(first))
            await refresh()
          }}
          onClose={() => {
            setAdding(undefined)
          }}
        />
      ) : null}
    </Card>
  )
}

/** "Add a day or a range": the first day (and the last of a range), closed or worked with other hours, a note. */
function DayDialog({
  first,
  onSaved,
  onClose,
}: {
  first: string
  onSaved: (first: string) => Promise<void>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({
    defaultValues: { first, last: '', kind: 'closed', start: '09:00', end: '17:00', note: '' },
  })
  const from = useSelector(form.store, (s) => s.values.first)
  const kind = useSelector(form.store, (s) => s.values.kind)

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(m.addDays)}
      description={intl.formatMessage(m.addDaysLead)}
      submitLabel={intl.formatMessage(m.add)}
      cancelLabel={intl.formatMessage(m.cancel)}
      saved={intl.formatMessage(m.saved)}
      problemMessage={(problem) => (isProblem(problem) ? problem.detail : undefined) ?? intl.formatMessage(m.failed)}
      onSubmit={async (value) => {
        await setWorkflowCalendarDays({
          body: {
            from: value.first,
            to: value.last || undefined,
            periods: value.kind === 'closed' ? [] : [[value.start, value.end]],
            note: value.note.trim() || undefined,
          },
          throwOnError: true,
        })
        await onSaved(value.first)
      }}
      onClose={onClose}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <form.AppField name="first" validators={{ onDynamic: required }}>
          {(field) => <field.DateField label={intl.formatMessage(m.firstDay)} required />}
        </form.AppField>
        <form.AppField
          name="last"
          validators={{
            onDynamic: ({ value, fieldApi }) => notBefore(fieldApi.form.getFieldValue('first'))({ value }),
          }}
        >
          {(field) => <field.DateField label={intl.formatMessage(m.lastDay)} optional min={from} />}
        </form.AppField>
      </div>
      <form.AppField name="kind">
        {(field) => (
          <field.RadioField<'closed' | 'hours'>
            label={intl.formatMessage(m.dayKind)}
            options={[
              { value: 'closed', label: intl.formatMessage(m.kindClosed) },
              { value: 'hours', label: intl.formatMessage(m.kindHours) },
            ]}
          />
        )}
      </form.AppField>
      {kind === 'hours' ? (
        <div className="flex flex-wrap gap-4">
          <form.AppField name="start" validators={{ onDynamic: required }}>
            {(field) => <field.TimeField label={intl.formatMessage(m.from)} required />}
          </form.AppField>
          <form.AppField name="end" validators={{ onDynamic: required }}>
            {(field) => <field.TimeField label={intl.formatMessage(m.until)} required />}
          </form.AppField>
        </div>
      ) : null}
      <form.AppField name="note" validators={{ onDynamic: atMost(200) }}>
        {(field) => <field.TextField label={intl.formatMessage(m.note)} optional autoComplete="off" />}
      </form.AppField>
    </FormDialog>
  )
}
