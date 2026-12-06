import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { getWorkflowCalendarOptions } from '@/api/generated/@tanstack/react-query.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { calendarMessages as m } from './calendar/calendar-messages'
import { DueCard } from './calendar/DueCard'
import { DUE_EXAMPLE_KEY } from './calendar/month'
import { MonthCard } from './calendar/MonthCard'
import { WeekCard } from './calendar/WeekCard'

/**
 * `/admin/workflow/calendar` (redesign E07 T9, design §4.7; board `BusinessCalendar`), for holders of
 * `workflow.calendar.manage`: the working week and "When is it due?" side by side, with an example due date worked out
 * by the server; under them the month grid of holidays and special days, whose days open the day dialog.
 */
export function CalendarPage() {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const calendar = useQuery(getWorkflowCalendarOptions())

  return (
    <section aria-labelledby="calendar-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="calendar-title">{intl.formatMessage(m.title)}</span>}
        description={intl.formatMessage(m.lead)}
      />
      {calendar.isPending ? (
        <LoadingState />
      ) : calendar.isError ? (
        <ErrorState error={calendar.error} onRetry={() => void calendar.refetch()} />
      ) : (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <WeekCard
              key={calendar.data.version}
              calendar={calendar.data}
              onSaved={() => void queryClient.invalidateQueries({ queryKey: DUE_EXAMPLE_KEY })}
            />
            <DueCard timeZone={calendar.data.timeZone} />
          </div>
          <MonthCard week={calendar.data.week} />
        </>
      )}
    </section>
  )
}
