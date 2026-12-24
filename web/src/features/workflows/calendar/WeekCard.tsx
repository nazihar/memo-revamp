import { useSelector } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { useIntl } from 'react-intl'
import { getWorkflowCalendarQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { replaceWorkflowCalendar } from '@/api/generated/sdk.gen'
import type { CalendarResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { SaveBarForm } from '@/components/admin/SaveBar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAppForm } from '@/components/ui/form'
import { TimeInput } from '@/components/ui/time-input'
import { calendarMessages as m, calendarValues as mv } from './calendar-messages'
import { WEEK, weekdayName, type Week } from './month'

/** Between a period's two times. */
const DASH = '–'

/**
 * The working week (board `BusinessCalendar`, "Working hours"): each day's periods as two time fields with Remove, "Not
 * worked" when it has none, and Add hours. Saved from the settings pages' save bar (feature updates, item 16), with
 * If-Match: a conflict keeps the hours as typed and offers Reload.
 */
export function WeekCard({ calendar, onSaved }: { calendar: CalendarResponse; onSaved: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm<{ week: Week }>({ defaultValues: { week: calendar.week } })
  const week = useSelector(form.store, (s) => s.values.week)
  const reload = () => queryClient.invalidateQueries({ queryKey: getWorkflowCalendarQueryKey() })

  const setPeriods = (day: string, periods: string[][]) => {
    form.setFieldValue('week', { ...form.state.values.week, [day]: periods })
  }

  return (
    <SaveBarForm
      form={form}
      label={intl.formatMessage(m.saveWeek)}
      note={intl.formatMessage(m.saveNote)}
      onSave={async (value) => {
        const worked = Object.entries(value.week).filter(([, periods]) => (periods ?? []).length > 0)
        await replaceWorkflowCalendar({
          headers: { 'If-Match': `"${String(calendar.version)}"` },
          body: { week: Object.fromEntries(worked) as Record<string, string[][]> },
          throwOnError: true,
        })
      }}
      onSaved={async () => {
        onSaved()
        await reload()
      }}
      problemMessage={(problem) => (isProblem(problem) ? problem.detail : undefined) ?? intl.formatMessage(m.failed)}
      onReload={reload}
    >
      <Card role="region" aria-labelledby="calendar-week">
        <CardHeader>
          <CardTitle as="h2" id="calendar-week">
            {intl.formatMessage(m.week)}
          </CardTitle>
          <CardDescription>{intl.formatMessage(mv.timeZone, { zone: calendar.timeZone })}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {calendar.defaulted ? <p className="text-sm">{intl.formatMessage(m.defaulted)}</p> : null}
          <ul className="flex flex-col rounded-md border">
            {WEEK.map((day, index) => {
              const name = weekdayName(intl.locale, index)
              const periods = week[day] ?? []
              return (
                <li
                  key={day}
                  className="flex flex-wrap items-start gap-x-2 gap-y-3 border-t px-3 py-2 first:border-t-0"
                >
                  <span className="w-20 shrink-0 pt-2 text-sm font-medium">{name}</span>
                  <span className="flex min-w-min flex-1 flex-col gap-2">
                    {periods.length === 0 ? (
                      <span className="pt-2 text-sm text-muted-foreground">{intl.formatMessage(m.notWorked)}</span>
                    ) : null}
                    {periods.map((period, i) => (
                      <span key={i} className="flex items-center gap-2 max-[22.5rem]:flex-wrap">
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
      </Card>
    </SaveBarForm>
  )
}
