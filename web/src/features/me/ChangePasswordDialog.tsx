import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type SyntheticEvent } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { listMySessionsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { changeMyPassword } from '@/api/generated/sdk.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import {
  passwordHint,
  passwordMissing,
  passwordProblemMessage,
  usePasswordRules,
} from '@/features/auth/password-messages'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { FormAlert } from '@/features/auth/AuthLayout'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast-context'

const m = defineMessages({
  title: { id: 'security.password.change', defaultMessage: 'Change password' },
  lead: { id: 'security.password.lead', defaultMessage: 'Changing it signs you out on every other device.' },
  current: { id: 'security.password.current', defaultMessage: 'Current password' },
  currentMissing: { id: 'security.password.current.missing', defaultMessage: 'Enter your current password.' },
  new: { id: 'security.password.new', defaultMessage: 'New password' },
  cancel: { id: 'security.cancel', defaultMessage: 'Cancel' },
  changed: { id: 'security.password.changed', defaultMessage: 'Password changed. Other devices were signed out.' },
  tooMany: { id: 'security.tooMany', defaultMessage: 'Too many attempts. Wait a few minutes and try again.' },
  failed: { id: 'security.failed', defaultMessage: 'That did not work. Try again.' },
})

type FieldName = 'currentPassword' | 'newPassword'

/**
 * Change password (redesign E06 T7, design §4.5): the current and the new password, the hint with the organisation's
 * minimum, refusals under their fields, step-up as every sensitive call. The server ends the other sessions, so the
 * devices list is refetched (research Q8).
 */
export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const withStepUp = useWithStepUp()
  const rules = usePasswordRules()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})
  const [alert, setAlert] = useState<string>()
  const [busy, setBusy] = useState(false)
  const currentField = useRef<HTMLInputElement>(null)
  const newField = useRef<HTMLInputElement>(null)
  const fields = { currentPassword: currentField, newPassword: newField }

  const reset = () => {
    setCurrent('')
    setNext('')
    setErrors({})
    setAlert(undefined)
  }
  const close = () => {
    reset()
    onOpenChange(false)
  }
  const show = (found: Partial<Record<FieldName, string>>) => {
    setErrors(found)
    const first = (['currentPassword', 'newPassword'] as const).find((f) => found[f])
    if (first) fields[first].current?.focus()
  }

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault()
    if (busy) return
    setAlert(undefined)
    const missing: Partial<Record<FieldName, string>> = {}
    if (current.length === 0) missing.currentPassword = intl.formatMessage(m.currentMissing)
    if (next.length === 0) missing.newPassword = passwordMissing(intl)
    show(missing)
    if (Object.keys(missing).length > 0) return
    setBusy(true)
    try {
      await withStepUp(() =>
        changeMyPassword({ body: { currentPassword: current, newPassword: next }, throwOnError: true }),
      )
      close()
      toast.show(intl.formatMessage(m.changed))
      await queryClient.invalidateQueries({ queryKey: listMySessionsQueryKey() })
    } catch (err) {
      const problems = isProblem(err) ? (err.errors ?? []) : []
      const found = Object.fromEntries(
        problems
          .filter(
            (f): f is typeof f & { field: FieldName } => f.field === 'currentPassword' || f.field === 'newPassword',
          )
          .map((f) => [f.field, passwordProblemMessage(intl, f, rules)]),
      ) as Partial<Record<FieldName, string>>
      if (Object.keys(found).length > 0) show(found)
      // Step-up cancelled: the dialog stays as it was.
      else if (problemType(err) === PROBLEM.stepUpRequired) return
      else if (problemType(err) === PROBLEM.rateLimited) setAlert(intl.formatMessage(m.tooMany))
      else setAlert(intl.formatMessage(m.failed))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (value) onOpenChange(true)
        else close()
      }}
      title={intl.formatMessage(m.title)}
      description={intl.formatMessage(m.lead)}
      form={{ onSubmit: (e) => void submit(e) }}
      footer={
        <>
          <Button type="button" variant="outline" onClick={close}>
            {intl.formatMessage(m.cancel)}
          </Button>
          <Button type="submit" aria-busy={busy || undefined}>
            {intl.formatMessage(m.title)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FormAlert>{alert}</FormAlert>
        <Field label={intl.formatMessage(m.current)} required error={errors.currentPassword}>
          {(p) => (
            <Input
              {...p}
              ref={currentField}
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => {
                setCurrent(e.target.value)
              }}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(m.new)} hint={passwordHint(intl, rules)} required error={errors.newPassword}>
          {(p) => (
            <Input
              {...p}
              ref={newField}
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => {
                setNext(e.target.value)
              }}
            />
          )}
        </Field>
      </div>
    </Dialog>
  )
}
