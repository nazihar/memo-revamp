import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { declareMemoInterest, removeMemoInterest } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { all, atMost, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { am, amv } from './aside/access-messages'
import { AsideCard, PersonLine } from './aside/PersonLine'
import { useMemoRefusal } from './page/use-memo-view'
import { stepTime } from './aside/steps'
import { useConfirm } from '@/components/ui/confirm'

const REASON_MAX = 2000

/**
 * Declared interests (design §12, D9; Phase 3 E04 design §4.4), in the right column while the memo is the initiator's
 * to edit or when it has any: who has an interest in the memo, so cannot approve it. The initiator adds them in
 * "Declare interest" (a person and a reason) and removes them while editable; everyone else who can see the memo reads
 * the list. Each line has the name, when it was declared, "Stood aside" for an approver who declared it on their own
 * task, and the reason, which the server gives to a full reader only (redesign E11 T6, `interestDetails`).
 */
export function MemoInterests({
  memo,
  editable,
  onChanged,
  onProblem,
}: {
  memo: MemoView
  editable: boolean
  onChanged: (memo: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const [confirm, confirmDialog] = useConfirm()
  const [declaring, setDeclaring] = useState(false)
  const [busy, setBusy] = useState(false)
  const lines = memo.interestDetails
  if (!editable && lines.length === 0) return null

  const remove = async (userId: string) => {
    setBusy(true)
    try {
      onChanged((await removeMemoInterest({ path: { id: memo.id, userId }, throwOnError: true })).data)
    } catch (problem) {
      onProblem(isProblem(problem) ? problem : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AsideCard id="memo-interests" title={intl.formatMessage(am.interests)} lead={intl.formatMessage(am.interestsLead)}>
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.interestsNone)}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-hover">
          {lines.map(({ person, at, stoodAside, reason }) => (
            <PersonLine
              key={person.id}
              name={person.name}
              detail={
                stoodAside
                  ? intl.formatMessage(amv.interestStoodAside, { time: stepTime(intl, at) })
                  : stepTime(intl, at)
              }
              note={reason ? <span className="text-sm text-text-1">{reason}</span> : null}
              end={
                editable ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy}
                    aria-label={intl.formatMessage(amv.remove, { name: person.name })}
                    onClick={() => {
                      confirm({
                        title: intl.formatMessage(amv.removeInterestTitle, { name: person.name }),
                        description: intl.formatMessage(am.removeInterestText),
                        confirmLabel: intl.formatMessage(am.remove),
                        destructive: true,
                        onConfirm: () => void remove(person.id),
                      })
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                ) : null
              }
            />
          ))}
        </ul>
      )}
      {editable ? (
        <div>
          <Button
            variant="outline"
            onClick={() => {
              setDeclaring(true)
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(am.declare)}
          </Button>
        </div>
      ) : null}
      {confirmDialog}
      {declaring ? (
        <DeclareInterestDialog
          memoId={memo.id}
          onClose={() => {
            setDeclaring(false)
          }}
          onDone={(saved) => {
            setDeclaring(false)
            onChanged(saved)
          }}
        />
      ) : null}
    </AsideCard>
  )
}

/** "Declare interest" (the `MemoParts` board): the person and the reason, both required. */
export function DeclareInterestDialog({
  memoId,
  onClose,
  onDone,
}: {
  memoId: string
  onClose: () => void
  onDone: (memo: MemoView) => void
}) {
  const intl = useIntl()
  const refuse = useMemoRefusal(memoId)
  // Named as the API names them, so its field errors land under them.
  const form = useAppForm({ defaultValues: { userId: undefined as Picked | undefined, reason: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.declare)}
      description={intl.formatMessage(am.interestsLead)}
      submitLabel={intl.formatMessage(am.declare)}
      cancelLabel={intl.formatMessage(am.cancel)}
      problemMessage={(error): Refusal => {
        const problem = isProblem(error) ? error : undefined
        if (problem?.errors?.length)
          return { fields: Object.fromEntries(problem.errors.map((e) => [e.field, e.message])) }
        return refuse(problem)
      }}
      onSubmit={async ({ userId, reason }) => {
        if (!userId) return
        const saved = await declareMemoInterest({
          path: { id: memoId },
          body: { userId: userId.id, reason: reason.trim() },
          throwOnError: true,
        })
        onDone(saved.data)
      }}
      onClose={onClose}
    >
      <form.AppField name="userId" validators={{ onDynamic: required }}>
        {(field) => (
          <field.CustomField label={intl.formatMessage(am.person)} required>
            {(p) => (
              <PeoplePicker
                id={p.id}
                describedBy={p['aria-describedby']}
                invalid={p['aria-invalid']}
                kind="user"
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                  field.handleBlur()
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(REASON_MAX)) }}>
        {(field) => <field.TextareaField label={intl.formatMessage(am.reason)} required rows={3} />}
      </form.AppField>
    </FormDialog>
  )
}
