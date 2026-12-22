import { useRef, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { changeDeclarationIntent, withdrawDeclaration } from '@/api/generated/sdk.gen'
import type { DeclarationResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { all, atMost, FormRefusal, required, useAppForm } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { FormDialog } from '@/components/ui/form-dialog'
import { noteControl } from './fields'
import { dm, dmv } from './messages'
import { fieldCode, fieldWords, isOpen, refusal } from './words'

const MAX_REASON = 500

/** What the member chose, by intent (Phase 5 E05: or to stay for the discussion without voting). */
const chosen = {
  LEAVE: dm.choseLeave,
  ASK_CHAIR: dm.choseAsk,
  STAY_NO_VOTE: dm.choseStayNoVote,
} satisfies Record<DeclarationResponse['intent'], unknown>

type Intent = DeclarationResponse['intent']

/** The buttons that change the intent, by the intent they ask for. */
const INSTEAD = {
  ASK_CHAIR: dm.askInstead,
  LEAVE: dm.leaveInstead,
  STAY_NO_VOTE: dm.stayInstead,
} satisfies Record<Intent, unknown>

/** What the chair decided, by outcome. */
const ruled = {
  LEAVE: dmv.ruledLeave,
  TAKE_PART: dmv.ruledTakePart,
  STAY_NO_VOTE: dmv.ruledStayNoVote,
} satisfies Record<NonNullable<DeclarationResponse['ruling']>['outcome'], unknown>

const when = (intl: IntlShape, at: string, timeZone: string) =>
  intl.formatDate(at, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone })

/** How the declaration came to be: by the member in the app, recorded for them, or carried over. */
function origin(intl: IntlShape, d: DeclarationResponse, timeZone: string): string {
  const date = when(intl, d.declaredAt, timeZone)
  switch (d.source) {
    case 'ON_BEHALF':
      return intl.formatMessage(dmv.recordedFor, { name: d.recordedBy?.name ?? '', date, how: d.how })
    case 'MEMO':
      return intl.formatMessage(dm.carriedMemo)
    case 'EARLIER_MEETING':
      return intl.formatMessage(dm.carriedMeeting)
    default:
      return intl.formatMessage(dmv.declaredSelf, { date })
  }
}

/**
 * "Your declaration — item 6, Market risk limits" (flow S4): when and how it was made, the interest in the member's own
 * words, what they chose and what the chair decided; "Ask the chair to decide instead" (or "I will leave the room
 * instead") and "Withdraw this declaration…" with a reason. Changes carry the declaration's version as If-Match. Once
 * the meeting is held the sheet only reads.
 */
export function MyDeclarationSheet({
  declaration: d,
  name,
  open,
  timeZone,
  refresh,
  onClose,
}: {
  declaration: DeclarationResponse
  name: string
  open: boolean
  timeZone: string
  refresh: () => Promise<void>
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()
  const [withdrawing, setWithdrawing] = useState(false)
  const withdrawButton = useRef<HTMLButtonElement>(null)
  const ifMatch = { 'If-Match': `"${String(d.version)}"` }
  const live = open && isOpen(d)
  // From a pending ruling or after a ruling to take part, the member may still choose to leave; from leaving, they may
  // ask the chair (E04 §1.2). Taking part, they may also narrow it to staying without voting, at once (E05 board B7).
  const nexts: Intent[] =
    d.state === 'RECUSED' ? ['ASK_CHAIR'] : d.state === 'TAKING_PART' ? ['STAY_NO_VOTE', 'LEAVE'] : ['LEAVE']

  const failed = async (refused: unknown) => {
    if (isProblem(refused) && (refused.status === 409 || refused.status === 412 || refused.status === 404)) {
      await refresh()
    }
    setProblem(refusal(intl, refused))
  }

  const changeIntent = async (next: Intent) => {
    setBusy(true)
    setProblem(undefined)
    try {
      await changeDeclarationIntent({
        path: { meetingId: d.meetingId, declarationId: d.id },
        headers: ifMatch,
        body: { intent: next },
        throwOnError: true,
      })
      toast.show(
        intl.formatMessage(next === 'ASK_CHAIR' ? dm.askedChair : next === 'STAY_NO_VOTE' ? dm.staying : dm.leaving),
        'success',
      )
      await refresh()
      onClose()
    } catch (refused) {
      await failed(refused)
    } finally {
      setBusy(false)
    }
  }

  const ruling = d.ruling
  return (
    <>
      <Dialog
        open
        onOpenChange={(o) => {
          if (!o) onClose()
        }}
        title={intl.formatMessage(dmv.mineTitle, { item: name })}
        side="end"
        footer={
          // Close first, then the actions: on phones the footer stacks with the last button on top (redesign E02 T2).
          <>
            <Button variant="outline" onClick={onClose}>
              {intl.formatMessage(dm.close)}
            </Button>
            {live ? (
              <>
                <Button
                  ref={withdrawButton}
                  variant="outline"
                  className="h-auto whitespace-normal text-destructive"
                  disabled={busy}
                  onClick={() => {
                    setProblem(undefined)
                    setWithdrawing(true)
                  }}
                >
                  {intl.formatMessage(dm.withdrawOpen)}
                </Button>
                {nexts.map((next) => (
                  <Button
                    key={next}
                    variant="outline"
                    className="h-auto whitespace-normal"
                    disabled={busy}
                    onClick={() => void changeIntent(next)}
                  >
                    {intl.formatMessage(INSTEAD[next])}
                  </Button>
                ))}
              </>
            ) : null}
          </>
        }
      >
        <div className="flex flex-col gap-4 text-sm">
          <p>{origin(intl, d, timeZone)}</p>
          {d.source === 'ON_BEHALF' && d.howNote ? (
            <p className="text-muted-foreground">{intl.formatMessage(dmv.howNote, { note: d.howNote })}</p>
          ) : null}
          <blockquote dir="auto" className="whitespace-pre-line border-s-4 ps-3 text-sm">
            {intl.formatMessage(dmv.nature, { nature: d.nature })}
          </blockquote>
          <p className="font-medium">{intl.formatMessage(chosen[d.intent])}</p>
          {d.state === 'AWAITING_RULING' ? <p>{intl.formatMessage(dm.awaiting)}</p> : null}
          {ruling && d.state !== 'AWAITING_RULING' ? (
            <p>
              {intl.formatMessage(ruled[ruling.outcome], {
                date: when(intl, ruling.at, timeZone),
              })}
              {ruling.note ? <> {intl.formatMessage(dmv.rulingNote, { note: ruling.note })}</> : null}
            </p>
          ) : null}
          {live && d.state === 'TAKING_PART' ? (
            <p className="text-meta text-muted-foreground">{intl.formatMessage(dm.stayInsteadNote)}</p>
          ) : null}
          {!live ? <p className="text-muted-foreground">{intl.formatMessage(dm.closed)}</p> : null}
          {/* A refused change of intent in the kit's "Not done" alert (owner feedback 2026-12-19). */}
          <FormRefusal sentences={problem ? [problem] : []} />
        </div>
      </Dialog>
      {withdrawing ? (
        <WithdrawDialog
          declaration={d}
          name={name}
          refresh={refresh}
          onDone={onClose}
          onClose={() => {
            setWithdrawing(false)
            withdrawButton.current?.focus()
          }}
        />
      ) : null}
    </>
  )
}

/** "Withdraw your declaration?" with a reason (flow S4): the secretary and the chair are told; it is in the minutes. */
function WithdrawDialog({
  declaration: d,
  name,
  refresh,
  onDone,
  onClose,
}: {
  declaration: DeclarationResponse
  name: string
  refresh: () => Promise<void>
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const form = useAppForm({ defaultValues: { reason: '' } })

  return (
    <FormDialog
      destructive
      form={form}
      title={intl.formatMessage(dmv.withdrawTitle, { item: name })}
      description={intl.formatMessage(dm.withdrawExplain)}
      submitLabel={intl.formatMessage(dm.withdrawSubmit)}
      cancelLabel={intl.formatMessage(dm.cancel)}
      onSubmit={async (value) => {
        try {
          await withdrawDeclaration({
            path: { meetingId: d.meetingId, declarationId: d.id },
            headers: { 'If-Match': `"${String(d.version)}"` },
            body: { reason: value.reason.trim() },
            throwOnError: true,
          })
          toast.show(intl.formatMessage(dm.withdrawn), 'success')
          await refresh()
          onDone()
          return undefined
        } catch (refused) {
          const code = fieldCode(refused, 'reason')
          if (code) {
            return { fields: { reason: fieldWords(intl, code, MAX_REASON) } }
          }
          if (isProblem(refused) && (refused.status === 409 || refused.status === 412 || refused.status === 404)) {
            await refresh()
          }
          return refusal(intl, refused)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(MAX_REASON)) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(dm.reasonLabel)}
            required
            rows={3}
            dir="auto"
            controlClassName={noteControl(3)}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
