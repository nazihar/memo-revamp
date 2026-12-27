import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { listMyCommitteeRequestsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { acceptCommitteeRequest, declineCommitteeRequest } from '@/api/generated/sdk.gen'
import type { CommitteeTimesRequest, WaitingCommitteeRequestResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { all, atMost, FormRefusal, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { CardFrame } from '@/features/memo/aside/state-card'
import { useTerms } from '@/features/terms/terms'
import { meetingValues, timesBody } from '../form'
import { TimesFields } from '../MeetingFields'
import { ifMatch, refreshMeetings } from '../shared'
import { cityOf, whenIn } from '../time'
import { mmv } from '../messages'
import { fm, fmv } from './messages'
import { formalRefusal } from './words'

/** The meetings the reader's committees are asked to hold (ADR-0088, board 8), a card each; nothing when none waits. */
export function WaitingRequests() {
  const waiting = useQuery(listMyCommitteeRequestsOptions())
  if (!waiting.data?.length) return null
  return (
    <div className="flex flex-col gap-3">
      {waiting.data.map((r) => (
        <RequestCard key={r.id} request={r} />
      ))}
    </div>
  )
}

function RequestCard({ request: r }: { request: WaitingCommitteeRequestResponse }) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState<'accept' | 'decline'>()
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string>()
  const close = () => {
    setOpen(undefined)
  }
  const accept = async (times: CommitteeTimesRequest | null) => {
    const { data } = await acceptCommitteeRequest({
      path: { requestId: r.id },
      headers: ifMatch(r),
      body: { times },
      throwOnError: true,
    })
    toast.show(intl.formatMessage(fm.accepted), 'success')
    await refreshMeetings(queryClient)
    await navigate({ to: '/meetings/$meetingId', params: { meetingId: data.meetingId } })
  }
  const acceptNow = async () => {
    setBusy(true)
    setRefusal(undefined)
    try {
      await accept(null)
    } catch (problem) {
      const words = formalRefusal(intl, terms, problem)
      setRefusal(typeof words === 'string' ? words : words.message)
    } finally {
      setBusy(false)
    }
  }
  const { date, times } = whenIn(intl, r, r.timeZone)
  const becomes = r.kind === 'BECOME'
  return (
    <CardFrame
      id={`committee-request-${r.id}`}
      title={intl.formatMessage(fmv.cardTitle, { committee: r.committee })}
      className="max-w-2xl text-sm"
    >
      <dl className="flex flex-col divide-y divide-border/60">
        <Fact label={intl.formatMessage(fm.from)}>{r.from}</Fact>
        <Fact label={intl.formatMessage(fm.title)}>{r.title}</Fact>
        <Fact label={intl.formatMessage(becomes ? fm.when : fm.firstMeeting)}>
          {date}
          <span className="text-xs text-muted-foreground">
            {intl.formatMessage(mmv.zoneTimes, { times, city: cityOf(r.timeZone) })}
          </span>
        </Fact>
        <Fact label={intl.formatMessage(fm.agenda)}>
          {intl.formatMessage(fmv.itemsAndPapers, { items: r.items, papers: r.papers })}
        </Fact>
        <Fact label={intl.formatMessage(fm.guests)}>{intl.formatList(r.guests, { type: 'unit' })}</Fact>
        {r.message ? <Fact label={intl.formatMessage(fm.message)}>{r.message}</Fact> : null}
      </dl>
      <p className="text-meta text-muted-foreground">
        {!becomes
          ? intl.formatMessage(fm.youSetDate)
          : r.becomes
            ? intl.formatMessage(fmv.becomes, { label: r.becomes })
            : intl.formatMessage(fmv.becomesOf, { committee: r.committee })}
      </p>
      <FormRefusal sentences={refusal ? [refusal] : []} />
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy}
          onClick={() => {
            if (becomes) void acceptNow()
            else setOpen('accept')
          }}
        >
          {intl.formatMessage(fm.accept)}
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setOpen('decline')
          }}
        >
          {intl.formatMessage(fm.decline)}
        </Button>
      </div>
      {open === 'accept' ? <DateDialog onAccept={accept} onClose={close} /> : null}
      {open === 'decline' ? <DeclineDialog request={r} onClose={close} /> : null}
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

/** The date of the committee's new meeting, then it is accepted. */
function DateDialog({
  onAccept,
  onClose,
}: {
  onAccept: (times: CommitteeTimesRequest) => Promise<void>
  onClose: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const form = useAppForm({ defaultValues: meetingValues() })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(fm.acceptTitle)}
      submitLabel={intl.formatMessage(fm.accept)}
      problemMessage={(problem) => formalRefusal(intl, terms, problem, form.state.values.otherDay)}
      onSubmit={(values) => onAccept(timesBody(values))}
      onClose={onClose}
    >
      <TimesFields form={form} />
    </FormDialog>
  )
}

function DeclineDialog({ request: r, onClose }: { request: WaitingCommitteeRequestResponse; onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: { reason: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(fm.declineTitle)}
      description={intl.formatMessage(fm.declineText)}
      submitLabel={intl.formatMessage(fm.decline)}
      destructive
      problemMessage={(problem): Refusal => formalRefusal(intl, terms, problem)}
      onSubmit={async ({ reason }) => {
        await declineCommitteeRequest({
          path: { requestId: r.id },
          headers: ifMatch(r),
          body: { reason: reason.trim() },
          throwOnError: true,
        })
        toast.show(intl.formatMessage(fm.declined), 'success')
        onClose()
        await refreshMeetings(queryClient)
      }}
      onClose={onClose}
    >
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(500)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(fm.reason)} required rows={3} />}
      </form.AppField>
    </FormDialog>
  )
}
