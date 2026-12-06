import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { setMemoCoauthors } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { required, useAppForm, type FormError, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { am, amv } from './aside/access-messages'
import { AsideCard, PersonLine } from './aside/PersonLine'

/** The most co-authors a draft takes (ADR-0047). */
const MAX = 10

/**
 * Co-authors (design §12, ADR-0047), in the right column while the memo is a draft or has any. The initiator adds them
 * one at a time in "Add a co-author" and removes them while it is a draft; everyone else sees who they are, and a
 * co-author is told what they may do. Each line names the position the co-author holds, when they hold one (E11 T6).
 */
export function MemoCoauthors({
  memo,
  me,
  onChanged,
  onProblem,
}: {
  memo: MemoView
  me: string | undefined
  onChanged: (memo: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const editable = memo.status === 'DRAFT' && memo.initiator?.id === me
  if (!editable && memo.coauthors.length === 0) return null
  const ids = memo.coauthors.map((c) => c.id)

  const remove = async (id: string) => {
    setBusy(true)
    try {
      const saved = await setMemoCoauthors({
        path: { id: memo.id },
        body: { userIds: ids.filter((other) => other !== id) },
        throwOnError: true,
      })
      onChanged(saved.data)
    } catch (problem) {
      onProblem(isProblem(problem) ? problem : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AsideCard
      id="memo-coauthors"
      title={intl.formatMessage(am.coauthors)}
      lead={intl.formatMessage(editable ? am.coauthorsLead : am.coauthorsLeadOthers)}
    >
      {me && ids.includes(me) ? (
        <p role="note" className="rounded-md border bg-muted px-3 py-2 text-sm">
          {intl.formatMessage(am.coauthorYou)}
        </p>
      ) : null}
      {memo.coauthors.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.coauthorsNone)}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-hover">
          {memo.coauthors.map((c) => (
            <PersonLine
              key={c.id}
              name={c.id === me ? intl.formatMessage(amv.you, { name: c.name }) : c.name}
              initialsFrom={c.name}
              detail={c.position ?? undefined}
              end={
                editable ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy}
                    aria-label={intl.formatMessage(amv.remove, { name: c.name })}
                    onClick={() => void remove(c.id)}
                  >
                    <X aria-hidden="true" />
                  </Button>
                ) : null
              }
            />
          ))}
        </ul>
      )}
      {editable && ids.length < MAX ? (
        <div>
          <Button
            variant="outline"
            onClick={() => {
              setAdding(true)
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(am.addCoauthor)}
          </Button>
        </div>
      ) : null}
      {adding ? (
        <AddCoauthorDialog
          memo={memo}
          onClose={() => {
            setAdding(false)
          }}
          onDone={(saved) => {
            setAdding(false)
            onChanged(saved)
          }}
          onProblem={onProblem}
        />
      ) : null}
    </AsideCard>
  )
}

/** "Add a co-author" (the `MemoParts` board): one person from the directory, checked before it is sent. */
export function AddCoauthorDialog({
  memo,
  onClose,
  onDone,
  onProblem,
}: {
  memo: MemoView
  onClose: () => void
  onDone: (memo: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const ids = memo.coauthors.map((c) => c.id)
  const form = useAppForm({ defaultValues: { person: undefined as Picked | undefined } })
  const check = ({ value }: { value: Picked | undefined }): FormError | undefined => {
    if (!value) return required({ value })
    if (value.id === memo.initiator?.id) return intl.formatMessage(am.isInitiator)
    if (ids.includes(value.id)) return intl.formatMessage(am.alreadyCoauthor)
    return undefined
  }
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(am.addCoauthor)}
      description={intl.formatMessage(am.addCoauthorLead)}
      submitLabel={intl.formatMessage(am.add)}
      cancelLabel={intl.formatMessage(am.cancel)}
      problemMessage={(error): Refusal => {
        const problem = isProblem(error) ? error : undefined
        // The server names the list (`userIds`); here that is the one person being added.
        if (problem?.errors?.length) return { fields: { person: problem.errors.map((e) => e.message).join(' ') } }
        onProblem(problem)
        return {}
      }}
      onSubmit={async ({ person }) => {
        if (!person) return
        const saved = await setMemoCoauthors({
          path: { id: memo.id },
          body: { userIds: [...ids, person.id] },
          throwOnError: true,
        })
        onDone(saved.data)
      }}
      onClose={onClose}
    >
      <form.AppField name="person" validators={{ onDynamic: check }}>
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
    </FormDialog>
  )
}
