import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Info } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { listMemoMeetingsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { takeMemoToMeeting } from '@/api/generated/sdk.gen'
import type { MeetingSummaryResponse, MemoView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { ComboboxSelect } from '@/components/ui/combobox'
import { FormDialog } from '@/components/ui/form-dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useToast } from '@/components/ui/toast-context'
import { refreshPapers } from '@/features/forums/submissions'
import { upcoming, useMyMeetings } from '@/features/meetings/mine'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { cn } from '@/lib/utils'
import { mm } from '../memo-messages'
import { tm, tmt, tmv } from './meeting-messages'
import { SendToCommitteeDialog } from './SendToCommitteeDialog'
import { useMemoMeetings } from './use-memo-meetings'

type Where = 'mine' | 'new' | 'committee'

const REASONS = ['ALREADY_THERE', 'MEMO_WITHDRAWN', 'FROZEN', 'MEMO_NOT_SHARED'] as const

/**
 * "Take this memo to a meeting" (memo board 1, ADR-0086): one question, where it should go. To a meeting the reader
 * runs, straight on its agenda; to a new one, with "Schedule a meeting" filled in; or, for those who may share the memo, to
 * a committee, whose secretary receives it (`SendToCommitteeDialog`).
 */
export function TakeToMeetingDialog({ view, onClose }: { view: MemoView; onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const on = useMemoMeetings(view.id)
  const sharer = view.allowedActions.includes('SEND_TO_COMMITTEE')
  const mine = useMyMeetings()
  const there = new Set((on.data?.meetings ?? []).map((m) => m.meetingId))
  const meetings = upcoming(mine.data ?? []).filter((m) => runs(m, sharer) && !there.has(m.id))
  const [chosen, setChosen] = useState<Where>()
  const [meetingId, setMeetingId] = useState<string>()
  const [committee, setCommittee] = useState(false)
  const [key] = useState(newIdempotencyKey)
  const where = chosen ?? (meetings.length ? 'mine' : 'new')
  const meeting = meetings.find((m) => m.id === meetingId) ?? meetings[0]

  if (committee) return <SendToCommitteeDialog memoId={view.id} onClose={onClose} />

  const submit = async () => {
    if (where === 'committee') {
      setCommittee(true)
      return
    }
    if (where === 'new' || !meeting) {
      onClose()
      await navigate({ to: '/meetings/new', search: { memo: view.id } })
      return
    }
    await takeMemoToMeeting({
      path: { memoId: view.id },
      // Another meeting is another request.
      headers: { 'Idempotency-Key': `${key}-${meeting.id}` },
      body: { meetingId: meeting.id },
      throwOnError: true,
    })
    toast.show(intl.formatMessage(tmv.added, { name: nameOf(meeting) }), 'success')
    onClose()
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: listMemoMeetingsQueryKey({ path: { memoId: view.id } }) }),
      ...(meeting.forumId ? [refreshPapers(queryClient)] : []),
    ])
  }
  const refusal = (problem: unknown): string => {
    const known = isProblem(problem) ? REASONS.find((r) => r === problem.reason) : undefined
    return intl.formatMessage(known ? tm[known] : mm.failed)
  }

  return (
    <FormDialog
      title={intl.formatMessage(tm.takeTitle)}
      submitLabel={intl.formatMessage(where === 'mine' ? tm.add : tm.continue)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      size="list"
      waiting={mine.isPending || on.isPending}
      asksBeforeClosing={false}
      problemMessage={refusal}
      onSubmit={submit}
      onClose={onClose}
    >
      <RadioGroup
        aria-label={intl.formatMessage(tm.where)}
        value={where}
        onValueChange={(next) => {
          setChosen(next as Where)
        }}
        className="flex flex-col gap-3"
      >
        <Choice
          value="mine"
          chosen={where === 'mine'}
          disabled={!meetings.length}
          title={intl.formatMessage(tm.mine)}
          hint={intl.formatMessage(meetings.length || mine.isPending ? tm.mineHint : tm.mineNone)}
        >
          {where === 'mine' && meeting ? (
            <ComboboxSelect
              aria-label={intl.formatMessage(tm.which)}
              value={meeting.id}
              onValueChange={(next) => {
                if (next !== null) setMeetingId(next)
              }}
              options={meetings.map((m) => ({
                value: m.id,
                label: intl.formatMessage(tmv.meetingOn, {
                  name: nameOf(m),
                  date: intl.formatDate(m.startsAt, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                    timeZone: m.timeZone,
                  }),
                }),
              }))}
              searchLabel={intl.formatMessage(tm.searchMeetings)}
              emptyText={intl.formatMessage(tm.noMeetings)}
            />
          ) : null}
        </Choice>
        <Choice
          value="new"
          chosen={where === 'new'}
          title={intl.formatMessage(tm.new)}
          hint={intl.formatMessage(tm.newHint)}
        />
        {sharer ? (
          <Choice
            value="committee"
            chosen={where === 'committee'}
            title={intl.formatMessage(tmt.forum, terms)}
            hint={intl.formatMessage(tmt.forumHint, terms)}
          />
        ) : null}
      </RadioGroup>
      {on.data ? (
        <p className="flex gap-2.5 rounded-lg border border-info-border bg-info-bg px-3 py-2.5 text-sm text-info-fg">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {intl.formatMessage(tmv.carryOn, { count: on.data.papers })}
        </p>
      ) : null}
    </FormDialog>
  )
}

/** Whether the reader puts a memo on [m]'s agenda: they organise it, or run its committee and may send the memo there. */
function runs(m: MeetingSummaryResponse, sharer: boolean): boolean {
  if (m.kind !== 'ORDINARY' && m.kind !== 'SPECIAL') return false
  return m.relation === 'ORGANISER' || (m.relation === 'OFFICER' && sharer)
}

const nameOf = (m: MeetingSummaryResponse) => m.label ?? m.title ?? m.forumName ?? ''

/** One place the memo can go: a box around its radio, with what it opens inside. */
function Choice({
  value,
  chosen,
  disabled = false,
  title,
  hint,
  children,
}: {
  value: Where
  chosen: boolean
  disabled?: boolean
  title: string
  hint: string
  children?: ReactNode
}) {
  const id = useId()
  return (
    <div
      className={cn(
        'relative flex items-start gap-3 rounded-lg border px-4 py-3 text-sm',
        chosen && 'border-submit ring-1 ring-submit',
        disabled && 'text-muted-foreground',
      )}
    >
      <RadioGroupItem
        id={`${id}-radio`}
        value={value}
        disabled={disabled}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-hint`}
        className="relative z-1 mt-0.5"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* The whole box picks it; the field inside lies over that. */}
        <label
          id={`${id}-title`}
          htmlFor={`${id}-radio`}
          className="font-medium after:absolute after:inset-0 not-disabled:cursor-pointer"
        >
          {title}
        </label>
        <p id={`${id}-hint`} className="text-muted-foreground">
          {hint}
        </p>
        {children ? <div className="relative z-1 mt-2">{children}</div> : null}
      </div>
    </div>
  )
}
