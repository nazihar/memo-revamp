// The form page (E01 design §3; redesign E02 T4): `FormPage` is a page's `<form>` on TanStack Form (ui/form) with the
// kit's rhythm: `noValidate`, errors under the fields, focus to the first one, the "Not done" alert above the buttons,
// Discard and the unsaved-changes guard. `FormGrid`, `FormActions`, `UnsavedBanner` and `UnsavedChangesGuard` are its
// parts, also used on their own by pages not yet on it.
import { useSelector } from '@tanstack/react-form'
import { useBlocker } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import {
  FormRefusal,
  formMessages,
  useFormSubmit,
  type AppForm,
  type Refusal,
  type SubmitAction,
} from '@/components/ui/form'
import { cn } from '@/lib/utils'

const messages = defineMessages({
  unsaved: { id: 'form.unsaved', defaultMessage: 'You have unsaved changes.' },
  leaveTitle: { id: 'form.leave.title', defaultMessage: 'Leave without saving?' },
  leaveDescription: { id: 'form.leave.description', defaultMessage: 'Your changes on this page will be lost.' },
  leave: { id: 'form.leave.confirm', defaultMessage: 'Leave' },
  stay: { id: 'form.leave.cancel', defaultMessage: 'Stay on this page' },
})

/**
 * Asks before leaving a page with unsaved changes (router navigation and browser unload). Every page with a form has
 * one: `FormPage`, `SaveBarForm` and `VersionedEditor` bring it, any other page puts it beside its form.
 */
export function UnsavedChangesGuard({ when }: { when: boolean }) {
  const intl = useIntl()
  const blocker = useBlocker({
    // A change of the hash alone stays on the page (the skip link's #main, redesign E07 T12): nothing is lost.
    shouldBlockFn: ({ current, next }) =>
      when && (current.pathname !== next.pathname || JSON.stringify(current.search) !== JSON.stringify(next.search)),
    enableBeforeUnload: () => when,
    withResolver: true,
  })
  // Leave closes the question first and goes once it has closed, so a close is "stay" only when Leave did not make it
  // (feature updates, item 4: taking every close for "stay" left Leave doing nothing).
  const [leaving, setLeaving] = useState(false)
  if (leaving && blocker.status !== 'blocked') setLeaving(false)
  return (
    <AlertDialog
      open={blocker.status === 'blocked' && !leaving}
      onOpenChange={(open, reason) => {
        if (open || blocker.status !== 'blocked') return
        if (reason === 'confirm') setLeaving(true)
        else blocker.reset()
      }}
      title={intl.formatMessage(messages.leaveTitle)}
      description={intl.formatMessage(messages.leaveDescription)}
      confirmLabel={intl.formatMessage(messages.leave)}
      cancelLabel={intl.formatMessage(messages.stay)}
      destructive
      onConfirm={() => blocker.proceed?.()}
    />
  )
}

export function UnsavedBanner({ visible }: { visible: boolean }) {
  const intl = useIntl()
  if (!visible) return null
  return (
    <Badge tone="warn" unmarked>
      {intl.formatMessage(messages.unsaved)}
    </Badge>
  )
}

/** Two-column field grid (one column on narrow screens) and the actions bar of a form page. */
export function FormGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid gap-4 rounded-lg border bg-card p-5 md:grid-cols-2', className)}>{children}</div>
}

export function FormActions({ children }: { children: ReactNode }) {
  return <div className="mt-4 flex flex-wrap justify-end gap-2">{children}</div>
}

/**
 * A page's form on TanStack Form: give it the `useAppForm` form, its fields as children (usually in a `FormGrid`), and
 * `onSubmit`, which runs once every field is valid and returns nothing when it worked or a refusal (a sentence for the
 * "Not done" alert, or `{ fields, message }`). A thrown error goes through `problemMessage`. After a save the form
 * takes the saved values as its new starting point, so it is no longer "unsaved".
 *
 * The buttons are `actions` (other buttons, first), Discard (puts back the starting values; `discard={false}` hides
 * it), `secondary` (a second way to submit, outline, such as "Save as draft": it checks the fields as the submit does)
 * and the submit button, which is never disabled for a mistake. While the form has unsaved changes, leaving the
 * page asks first (`guard={false}` turns that off).
 */
export function FormPage<TValues>({
  form,
  onSubmit,
  submitLabel,
  discard = true,
  actions,
  secondary,
  tone,
  problemMessage,
  guard = true,
  className,
  children,
}: {
  form: AppForm<TValues>
  onSubmit: SubmitAction<TValues>
  submitLabel: string
  discard?: boolean
  actions?: ReactNode
  secondary?: { label: string; onSubmit: SubmitAction<TValues> }
  /** The submit button in the colour of the state it leads to: Approve green, Submit blue, Return amber. */
  tone?: 'approve' | 'submit' | 'return'
  problemMessage?: (error: unknown) => Refusal
  guard?: boolean
  className?: string
  children: ReactNode
}) {
  const intl = useIntl()
  const { ref, submit, busy, notDone } = useFormSubmit(form, problemMessage)
  const dirty = useSelector(form.store, (s) => s.isDirty)
  const run = (action: SubmitAction<TValues>) => {
    void submit(action).then((done) => {
      if (done) form.reset(form.state.values)
    })
  }
  return (
    <form
      ref={ref}
      noValidate
      className={className}
      onSubmit={(e) => {
        e.preventDefault()
        run(onSubmit)
      }}
    >
      {children}
      {notDone.length ? (
        <div className="mt-4">
          <FormRefusal sentences={notDone} />
        </div>
      ) : null}
      {guard ? <UnsavedChangesGuard when={dirty && !busy} /> : null}
      <FormActions>
        {actions}
        {discard ? (
          <Button
            type="button"
            variant="outline"
            disabled={!dirty || busy}
            onClick={() => {
              form.reset()
            }}
          >
            {intl.formatMessage(formMessages.discard)}
          </Button>
        ) : null}
        {secondary ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              run(secondary.onSubmit)
            }}
          >
            {secondary.label}
          </Button>
        ) : null}
        <Button type="submit" variant={tone ?? 'default'} disabled={busy}>
          {submitLabel}
        </Button>
      </FormActions>
    </form>
  )
}
