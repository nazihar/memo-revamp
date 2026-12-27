import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { ActionSummary, MeetingResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { PageColumns } from '@/components/page/PageColumns'
import { RecordHeader } from '@/components/page/RecordHeader'
import { FormRefusal } from '@/components/ui/form'
import { useActionsCount, useGivenActions } from '@/features/actions/open/given'
import { MeetingItemActions } from '@/features/actions/open/MeetingItemActions'
import { CardFrame } from '@/features/memo/aside/state-card'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { CommitteeRequestBanner } from '../formal/CommitteeState'
import { mms } from '../messages'
import { lm } from '../page/layout-messages'
import { pmv, smv } from '../page/messages'
import { countItems } from '../page/words'
import { meetingName, whenLine } from '../shared'
import { StatusBadge } from '../StatusBadge'
import { cityOf, viewerZone, yourTimes } from '../time'
import { About } from './About'
import { AgreedCorrection, AgreedField, AgreedText, ShowOnMemo } from './Agreed'
import { om, omt, omv } from './messages'
import { OpenAgenda } from './OpenAgenda'
import { OpenBanner } from './OpenBanner'
import { OpenSteps } from './OpenSteps'
import { People } from './People'
import { Running, SavingHere, type Pager } from './Running'
import { useAgreed, useWriteAgreed } from './use-agreed'
import { useOpenAgenda } from './use-open-agenda'
import { organises } from './words'

const NO_PAGER: Pager = { previous: undefined, next: undefined }

/**
 * `/meetings/$meetingId` without a committee (ADR-0085; the memo-meeting boards 4 to 6): what it is and where it stands,
 * then before it the agenda beside the people; while it runs, for its organiser, the items and what was agreed on the
 * open one; after it the agenda with what was agreed. No tabs: it has no register, votes, minutes or board book.
 */
export default function OpenMeetingPage({ meeting: m }: { meeting: MeetingResponse }) {
  const phone = usePhone()
  const [editing, setEditing] = useState(false)
  const [pager, setPager] = useState<Pager>(NO_PAGER)
  const [refused, setRefused] = useState<string>()
  const running = organises(m) && m.status === 'IN_PROGRESS'
  const steps = (
    <OpenSteps
      meeting={m}
      phone={phone}
      editing={{ on: editing, set: setEditing }}
      pager={pager}
      onRefused={setRefused}
    />
  )
  return (
    <section
      aria-labelledby="meeting-title"
      className={cn('meeting-print flex flex-col gap-5 text-sm', phone && 'pb-20')}
    >
      <Header meeting={m} actions={phone ? null : steps} />
      <OpenBanner meeting={m} phone={phone} />
      <CommitteeRequestBanner meeting={m} />
      <FormRefusal sentences={refused ? [refused] : []} />
      {running ? <Running meeting={m} onPager={setPager} /> : <Reading meeting={m} editing={editing} />}
      {phone ? steps : null}
    </section>
  )
}

function Header({ meeting: m, actions }: { meeting: MeetingResponse; actions: ReactNode }) {
  const intl = useIntl()
  const terms = useTerms()
  const zone = viewerZone()
  const mine = yourTimes(intl, m, zone)
  const mode = intl.formatMessage(mms[m.mode])
  return (
    <RecordHeader
      back={
        <BackLink to="/me/meetings" className="w-fit print:hidden">
          {intl.formatMessage(om.back)}
        </BackLink>
      }
      titleId="meeting-title"
      title={meetingName(m)}
      status={<StatusBadge meeting={m} officer={organises(m)} />}
      facts={[
        intl.formatMessage(omt.noCommittee, terms),
        organises(m)
          ? intl.formatMessage(om.byYou)
          : intl.formatMessage(omv.organisedBy, { name: m.organiser?.name ?? '' }),
        whenLine(intl, m),
        mine ? intl.formatMessage(pmv.yourTimes, { times: mine, city: cityOf(zone) }) : undefined,
        !m.location || m.mode === 'ONLINE'
          ? mode
          : m.mode === 'HYBRID'
            ? intl.formatMessage(smv.withOnline, { place: m.location })
            : m.location,
      ]}
      size="base"
      actions={actions}
    />
  )
}

/** The agenda beside the people, before the meeting and after it. */
function Reading({ meeting: m, editing }: { meeting: MeetingResponse; editing: boolean }) {
  const intl = useIntl()
  const held = m.status === 'HELD'
  // The people invited read nothing here until it is shared; the server sends them no text before that either.
  const shows = held && (organises(m) || Boolean(m.agreedSharedAt))
  const agreed = useAgreed(m.id, shows)
  const given = useGivenActions(m.id, shows)
  const write = useWriteAgreed(m.id)
  const under = (item: MemberItemResponse) => (
    <div className="flex flex-col gap-2">
      {agreedOn(item)}
      <MeetingItemActions meeting={m} item={{ ...item, title: item.title ?? '' }} given={given} adding={editing} />
    </div>
  )
  const agreedOn = (item: MemberItemResponse) => {
    const text = agreed.byItem.get(item.id)
    const save = (next: string) => write(item.id, { text: next })
    if (!editing) return <AgreedText agreed={text} />
    return (
      <>
        {m.agreedSharedAt ? (
          <AgreedCorrection key={text?.writtenAt ?? ''} agreed={text} onSave={save} />
        ) : (
          <AgreedField agreed={text} hint={intl.formatMessage(om.agreedHint)} onSave={save} />
        )}
        {item.memo ? <ShowOnMemo agreed={text} onSave={(showOnMemo) => write(item.id, { showOnMemo })} /> : null}
      </>
    )
  }
  const agenda = (
    <OpenAgenda
      meeting={m}
      title={intl.formatMessage(shows ? om.agendaAndAgreed : om.agenda)}
      under={shows && agreed.isSuccess ? under : undefined}
    />
  )
  return (
    <PageColumns
      asideLabel={intl.formatMessage(lm.asideLabel)}
      asideClassName="print:hidden"
      aside={
        <>
          {shows && agreed.isSuccess ? (
            <FromMeeting
              meeting={m}
              agreed={[...agreed.byItem.values()].filter((i) => i.text).length}
              given={given?.actions ?? []}
            />
          ) : null}
          {held ? null : <People meeting={m} />}
          <About meeting={m} />
        </>
      }
    >
      {editing ? <SavingHere>{agenda}</SavingHere> : agenda}
    </PageColumns>
  )
}

function FromMeeting({
  meeting: m,
  agreed,
  given,
}: {
  meeting: MeetingResponse
  agreed: number
  given: ActionSummary[]
}) {
  const intl = useIntl()
  const actions = useActionsCount()(given)
  const agenda = useOpenAgenda(m)
  if (!agenda.data) return null
  return (
    <CardFrame id="meeting-from" title={intl.formatMessage(om.fromMeeting)} className="text-sm print:hidden">
      <dl className="grid grid-cols-[108px_1fr] gap-2.5">
        <dt className="text-meta text-muted-foreground">{intl.formatMessage(om.agreedShort)}</dt>
        <dd>{intl.formatMessage(omv.agreedCount, { agreed, count: countItems(agenda.data) })}</dd>
        {actions ? (
          <>
            <dt className="text-meta text-muted-foreground">{intl.formatMessage(om.actions)}</dt>
            <dd>{actions}</dd>
          </>
        ) : null}
      </dl>
    </CardFrame>
  )
}
