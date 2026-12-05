import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { previewWorkflowDue } from '@/api/generated/sdk.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { calendarMessages as m, calendarValues as mv } from './calendar-messages'
import { DUE_EXAMPLE_KEY } from './month'

/** A due time as people read it on this page: "Sun 22 Nov 2026, 11:30", in the calendar's time zone. */
function dueTime(intl: IntlShape, iso: string, timeZone: string): string {
  const locale = intl.locale.split('-')[0] === 'en' ? 'en-GB' : intl.locale
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso))
}

/**
 * "When is it due?" (board `BusinessCalendar`): a deadline in ISO form counted from now, in working time or not, worked
 * out by the server; and an example line, "a task due in 3 working days from now is due Thu 10 Dec 2026, 11:30",
 * from the same calculation, so it skips the days off and the holidays exactly as tasks do.
 */
export function DueCard({ timeZone }: { timeZone: string }) {
  const intl = useIntl()
  const [due, setDue] = useState('P2D')
  const [working, setWorking] = useState(true)
  const [result, setResult] = useState<string | null>()
  const [error, setError] = useState<string>()
  const example = useQuery({
    queryKey: DUE_EXAMPLE_KEY,
    queryFn: async () =>
      (await previewWorkflowDue({ body: { due: 'P3D', workingTime: true }, throwOnError: true })).data,
  })

  const calculate = async () => {
    setError(undefined)
    try {
      const answer = await previewWorkflowDue({ body: { due: due.trim(), workingTime: working }, throwOnError: true })
      setResult(answer.data.due ?? null)
    } catch (problem) {
      setResult(undefined)
      setError((isProblem(problem) ? problem.detail : undefined) ?? intl.formatMessage(m.failed))
    }
  }

  return (
    <Card role="region" aria-labelledby="calendar-preview">
      <CardHeader>
        <CardTitle as="h2" id="calendar-preview">
          {intl.formatMessage(m.preview)}
        </CardTitle>
        <CardDescription>{intl.formatMessage(m.previewLead)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={intl.formatMessage(m.duration)} error={error}>
            {(p) => (
              <Input
                {...p}
                dir="ltr"
                className="w-32"
                value={due}
                onChange={(e) => {
                  setDue(e.target.value)
                }}
              />
            )}
          </Field>
          <label className="flex min-h-9 items-center gap-2 text-sm">
            <Checkbox checked={working} onCheckedChange={setWorking} />
            {intl.formatMessage(m.workingTime)}
          </label>
          <Button variant="outline" onClick={() => void calculate()}>
            {intl.formatMessage(m.calculate)}
          </Button>
        </div>
        <p role="status" className="min-h-5 text-sm font-medium">
          {result === undefined
            ? null
            : result
              ? intl.formatMessage(mv.due, { time: dueTime(intl, result, timeZone) })
              : intl.formatMessage(m.noWorkingTime)}
        </p>
        {example.data?.due ? (
          <p data-slot="due-example" className="text-sm text-muted-foreground">
            {intl.formatMessage(mv.example, { time: dueTime(intl, example.data.due, timeZone) })}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
