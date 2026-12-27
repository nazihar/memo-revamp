import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { listClassificationLevelsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { CardFrame } from '@/features/memo/aside/state-card'
import { LinkedMeetings } from '../formal/CommitteeState'
import { mm, mms, mmv } from '../messages'
import { lm } from '../page/layout-messages'
import { pm } from '../page/messages'
import { cityOf, whenIn } from '../time'
import { om } from './messages'

/** "About this meeting": who organises it, when, where, how secret it is, and who can see it. */
export function About({ meeting: m }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const levels = useQuery(listClassificationLevelsOptions())
  const level = levels.data?.find((l) => l.id === m.classificationId)?.name
  const { date, times } = whenIn(intl, m, m.timeZone)
  return (
    <CardFrame id="meeting-about" title={intl.formatMessage(pm.about)} className="text-sm print:hidden">
      <dl className="flex flex-col divide-y divide-border/60">
        <Fact label={intl.formatMessage(om.organiser)}>{m.organiser?.name}</Fact>
        <Fact label={intl.formatMessage(lm.aboutWhen)}>
          {date}
          <span className="text-xs text-muted-foreground">
            {intl.formatMessage(mmv.zoneTimes, { times, city: cityOf(m.timeZone) })}
          </span>
        </Fact>
        <Fact label={intl.formatMessage(mm.where)}>{m.location ?? intl.formatMessage(mms[m.mode])}</Fact>
        {m.joinDetails ? (
          <Fact label={intl.formatMessage(mm.joinDetails)}>
            <span className="whitespace-pre-line">{m.joinDetails}</span>
          </Fact>
        ) : null}
        {level ? <Fact label={intl.formatMessage(mm.classification)}>{level}</Fact> : null}
        <Fact label={intl.formatMessage(om.whoSees)}>{intl.formatMessage(om.whoSeesValue)}</Fact>
        <LinkedMeetings
          meetingId={m.id}
          row={(key, label, children) => (
            <Fact key={key} label={label}>
              {children}
            </Fact>
          )}
        />
      </dl>
    </CardFrame>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[108px_1fr] gap-2.5 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col break-words">{children}</dd>
    </div>
  )
}
