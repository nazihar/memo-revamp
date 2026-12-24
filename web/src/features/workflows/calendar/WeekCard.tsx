import { useQueryClient } from '@tanstack/react-query'
import { Plus, TriangleAlert, X } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getWorkflowCalendarQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { replaceWorkflowCalendar } from '@/api/generated/sdk.gen'
import type { CalendarResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { TimeInput } from '@/components/ui/time-input'
import { useToast } from '@/components/ui/toast-context'
import { calendarMessages as m, calendarValues as mv } from './calendar-messages'
import { WEEK, weekdayName, type Week } from './month'

/** Between a period's two times. */
const DASH = '–'

/**
 * The working week (board `BusinessCalendar`, "Working hours"): each day's periods as two time fields with Remove, "Not
 * worked" when it has none, and Add hours; Save working hours sends the week with If-Match. A conflict reloads the
 * hours and says so in the card; a refusal stays in the card too.
 */
export function WeekCard({ calendar, onSaved }: { calendar: CalendarResponse; onSaved: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [week, setWeek] = useState<Week>(calendar.week)
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)

  const setPeriods = (day: string, periods: string[][]) => {
    setWeek({ ...week, [day]: periods })
  }

  const save = async () => {
    setBusy(true)
    setAlert(undefined)
    try {
      const body = Object.fromEntries(Object.entries(week).filter(([, periods]) => (periods ?? []).length > 0))
      await replaceWorkflowCalendar({
        headers: { 'If-Match': `"${String(calendar.version)}"` },
        body: { week: body as Record<string, string[][]> },
        throwOnError: true,
      })
      toast.show(intl.formatMessage(m.saved), 'success')
      onSaved()
      await queryClient.invalidateQueries({ queryKey: getWorkflowCalendarQueryKey() })
    } catch (problem) {
      if (isProblem(problem) && problem.status === 412) {
        setAlert(intl.formatMessage(m.conflict))
        await queryClient.invalidateQueries({ queryKey: getWorkflowCalendarQueryKey() })
      } else {
        setAlert((isProblem(problem) ? problem.detail : undefined) ?? intl.formatMessage(m.failed))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card role="region" aria-labelledby="calendar-week" className="pb-0">
      <CardHeader>
        <CardTitle as="h2" id="calendar-week">
          {intl.formatMessage(m.week)}
        </CardTitle>
        <CardDescription>{intl.formatMessage(mv.timeZone, { zone: calendar.timeZone })}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {calendar.defaulted ? <p className="text-sm">{intl.formatMessage(m.defaulted)}</p> : null}
        {alert ? (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>{intl.formatMessage(m.notDone)}</AlertTitle>
            <AlertDescription>{alert}</AlertDescription>
          </Alert>
        ) : null}
        <ul className="flex flex-col rounded-md border">
          {WEEK.map((day, index) => {
            const name = weekdayName(intl.locale, index)
            const periods = week[day] ?? []
            return (
              <li key={day} className="flex flex-wrap items-start gap-3 border-t px-3 py-2 first:border-t-0">
                <span className="w-24 shrink-0 pt-2 text-sm font-medium">{name}</span>
                <span className="flex min-w-min flex-1 flex-col gap-2">
                  {periods.length === 0 ? (
                    <span className="pt-2 text-sm text-muted-foreground">{intl.formatMessage(m.notWorked)}</span>
                  ) : null}
                  {periods.map((period, i) => (
                    <span key={i} className="flex flex-wrap items-center gap-2">
                      <TimeInput
                        aria-label={intl.formatMessage(mv.periodFrom, { day: name })}
                        value={period[0] ?? ''}
                        onChange={(next) => {
                          setPeriods(
                            day,
                            periods.map((p, j) => (j === i ? [next, p[1] ?? ''] : p)),
                          )
                        }}
                      />
                      <span aria-hidden="true" className="text-muted-foreground">
                        {DASH}
                      </span>
                      <TimeInput
                        aria-label={intl.formatMessage(mv.periodUntil, { day: name })}
                        value={period[1] ?? ''}
                        onChange={(next) => {
                          setPeriods(
                            day,
                            periods.map((p, j) => (j === i ? [p[0] ?? '', next] : p)),
                          )
                        }}
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={intl.formatMessage(mv.removePeriod, { day: name })}
                        onClick={() => {
                          setPeriods(
                            day,
                            periods.filter((_, j) => j !== i),
                          )
                        }}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </span>
                  ))}
                </span>
                <Button
                  variant="outline"
                  aria-label={intl.formatMessage(mv.addOn, { day: name })}
                  onClick={() => {
                    setPeriods(day, [...periods, ['09:00', '17:00']])
                  }}
                >
                  <Plus aria-hidden="true" />
                  {intl.formatMessage(m.addPeriod)}
                </Button>
              </li>
            )
          })}
        </ul>
      </CardContent>
      <CardFooter className="mt-1 justify-end">
        <Button disabled={busy} onClick={() => void save()}>
          {intl.formatMessage(m.saveWeek)}
        </Button>
      </CardFooter>
    </Card>
  )
}
