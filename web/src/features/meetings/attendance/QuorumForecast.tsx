import { useQuery } from '@tanstack/react-query'
import { CircleCheck, TriangleAlert } from 'lucide-react'
import { useIntl } from 'react-intl'
import { getMeetingQuorumForecastOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ItemForecastResponse } from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
import { cn } from '@/lib/utils'
import { amv, am } from './messages'
import { useQuorumPolicy } from './policy'
import { unmetWords } from './words'

/** Items short by the same numbers, said in one line: "Items 5 and 6: 3 of 4 needed". */
interface Short {
  numbers: string[]
  present: number
  needed: number
  declared: number
}

/**
 * The quorum forecast of the officers' "Invitations and replies" tab (flow W1, `GET …/quorum/forecast`; the `Meeting`
 * boards as redrawn on 2026-12-17), in one box: green "Quorate if everyone who said yes attends" with the numbers, amber
 * when not. Items short even then follow, grouped by their numbers ("Items 5 and 6: 3 of 4 needed, as 2 members have
 * declared an interest"), instead of a line each; when the whole meeting is short, an item short by the same numbers
 * is not said again. An officer recused from an item gets its numbers only. Shown while the meeting is scheduled; from
 * the start the live quorum takes over.
 */
export function QuorumForecast({ meeting: m }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const forecast = useQuery(getMeetingQuorumForecastOptions({ path: { meetingId: m.id } }))
  const { labels } = useQuorumPolicy(m)
  if (forecast.isPending) return null
  if (forecast.isError) {
    return <p className="text-sm text-muted-foreground">{intl.formatMessage(am.forecastUnavailable)}</p>
  }
  const f = forecast.data
  const meeting = f.meeting
  const unmet = meeting.unmet.filter((u) => u.kind !== 'COUNT').map((u) => unmetWords(intl, u, labels))
  const sameAsMeeting = (i: ItemForecastResponse) =>
    !meeting.quorate && !i.declared && i.quorum.present === meeting.present && i.quorum.needed === meeting.needed
  const short: Short[] = []
  for (const i of f.items) {
    if (i.quorum.quorate || sameAsMeeting(i)) continue
    const declared = i.declared ?? 0
    const group = short.find(
      (s) => s.present === i.quorum.present && s.needed === i.quorum.needed && s.declared === declared,
    )
    const number = i.number ?? ''
    if (group) group.numbers.push(number)
    else short.push({ numbers: [number], present: i.quorum.present, needed: i.quorum.needed, declared })
  }
  const ok = meeting.quorate && !short.length
  const Icon = ok ? CircleCheck : TriangleAlert
  const title = ok ? am.forecastQuorate : meeting.quorate ? am.forecastItemsShort : am.forecastShort
  return (
    <section
      aria-label={intl.formatMessage(title)}
      className={cn(
        'flex gap-2.5 rounded-[10px] border px-3 py-3 text-sm sm:px-4',
        ok ? 'border-status-ok-border bg-status-ok-bg' : 'border-status-warn-border bg-status-warn-bg',
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn('mt-0.5 size-4 shrink-0', ok ? 'text-status-ok-fg' : 'text-status-warn-fg')}
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-semibold">{intl.formatMessage(title)}</p>
        <p>
          {intl.formatMessage(amv.forecastNumbers, {
            present: meeting.present,
            basis: meeting.basis,
            needed: meeting.needed,
          })}
        </p>
        {unmet.length ? (
          <ul className="list-disc ps-5">
            {unmet.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        ) : null}
        {short.map((s) => {
          const values = {
            count: s.numbers.length,
            numbers: intl.formatList(s.numbers),
            present: s.present,
            needed: s.needed,
          }
          return (
            <p key={s.numbers.join()}>
              {s.declared
                ? intl.formatMessage(amv.forecastItemsDeclared, { ...values, declared: s.declared })
                : intl.formatMessage(amv.forecastItems, values)}
            </p>
          )
        })}
      </div>
    </section>
  )
}
