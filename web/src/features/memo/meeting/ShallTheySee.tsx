import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listMemoMeetingsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { answerMemoMeeting } from '@/api/generated/sdk.gen'
import type { MemoMeetingRequestResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { FormRefusal } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { PersonLine } from '../aside/PersonLine'
import { CardFrame } from '../aside/state-card'
import { mm } from '../memo-messages'
import { tm, tmv } from './meeting-messages'
import { useMemoMeetings } from './use-memo-meetings'

/**
 * "Shall they see this memo?" (memo board 3, ADR-0086): somebody organises a meeting with people who cannot read it. Its
 * author, a co-author or an approver answers for those named; the first answer counts. The meeting's title is not shown:
 * the reader is not at it.
 */
export function ShallTheySee({ memoId }: { memoId: string }) {
  const meetings = useMemoMeetings(memoId)
  return (meetings.data?.requests ?? []).map((r) => <Request key={r.itemId} memoId={memoId} request={r} />)
}

function Request({ memoId, request: r }: { memoId: string; request: MemoMeetingRequestResponse }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string>()
  const key = listMemoMeetingsQueryKey({ path: { memoId } })
  const answer = async (allow: boolean) => {
    setBusy(true)
    setRefusal(undefined)
    try {
      const { data } = await answerMemoMeeting({
        path: { memoId, itemId: r.itemId },
        body: { allow, people: r.people.map((p) => p.id) },
        throwOnError: true,
      })
      queryClient.setQueryData(key, data)
      toast.show(intl.formatMessage(allow ? tm.allowed : tm.notAllowed), 'success')
    } catch (problem) {
      const answered = isProblem(problem) && problem.reason === 'ALREADY_ANSWERED'
      if (answered) {
        toast.show(intl.formatMessage(tm.alreadyAnswered))
        await queryClient.invalidateQueries({ queryKey: key })
      } else setRefusal(intl.formatMessage(mm.failed))
    } finally {
      setBusy(false)
    }
  }
  const date = intl.formatDate(r.startsAt, { day: 'numeric', month: 'short', year: 'numeric', timeZone: r.timeZone })
  return (
    <CardFrame id={`shall-${r.itemId}`} title={intl.formatMessage(tm.shallTitle)} strong className="text-sm">
      <div className="flex flex-col gap-1">
        <p>{intl.formatMessage(tmv.wants, { name: r.organiser.name, date })}</p>
        <p className="text-muted-foreground">{intl.formatMessage(tmv.cannotRead, { count: r.people.length })}</p>
      </div>
      <ul className="flex flex-col divide-y divide-border/60">
        {r.people.map((p) => (
          <PersonLine key={p.id} name={p.name} />
        ))}
      </ul>
      <p className="text-muted-foreground">{intl.formatMessage(tmv.wouldRead, { count: r.papers })}</p>
      <FormRefusal sentences={refusal ? [refusal] : []} />
      <div className="flex gap-2 max-sm:flex-row-reverse max-sm:*:flex-1">
        <Button disabled={busy} onClick={() => void answer(true)}>
          {intl.formatMessage(tm.allow)}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void answer(false)}>
          {intl.formatMessage(tm.dontAllow)}
        </Button>
      </div>
    </CardFrame>
  )
}
