// The kit's FormDialog (redesign E02 T4; design §2 and §4, Rules §6): a form in a Dialog, on TanStack Form (ui/form).
// It replaced the two copies in features/forums and features/org and keeps the forums copy's props, so a caller that
// keeps its fields in its own state only changed its import; a form built with `useAppForm` passes `form`.
//
// - The buttons are the Dialog's footer: Cancel, an optional second action, then the primary one; on phones they stack
//   with the primary first. `large` makes them 44 px with 16 px text (`size="room"`, the committee pages), and the
//   kit's fields inside take the room size too (`FieldSizeContext`): 16 px text, 44 px controls.
// - The submit button is never disabled for a mistake, only while the submit is on its way.
// - A refusal shows in the "Not done" alert above the buttons, or under its field; the dialog stays open with what was
//   typed. Closing it by Escape, the cross or a press outside asks first once something was entered (feature updates,
//   item 16); Cancel says what it does and closes. Success is the caller's to finish (close, say "Saved."), or `saved` does both.
import { useContext, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Button } from './button'
import { hasEntries, useCloseQuestion } from './close-question'
import { Dialog } from './dialog'
import { FieldSizeContext } from './field-size'
import {
  FormRefusal,
  formMessages,
  useAppForm,
  useFormSubmit,
  type AppForm,
  type Refusal,
  type SubmitAction,
} from './form'
import { ToastContext } from './toast-context'

export interface FormDialogProps<TValues> {
  title: string
  description?: ReactNode
  submitLabel: string
  /** Renames Cancel where that word is the action itself ("Keep the draft"). */
  cancelLabel?: string
  /** A second way to submit the same form ("Save as draft" beside "Schedule"): validated the same way. */
  secondary?: { label: string; onSubmit: SubmitAction<TValues> }
  /** A long form (Rules §11): a side sheet on the inline-end side on desktop, a tall bottom sheet on phones. */
  side?: boolean
  /** The primary button in red, for an action that removes or ends something. */
  destructive?: boolean
  /** The primary button in the colour of the status it leads to (Approve green, Submit blue, Return amber). */
  tone?: 'approve' | 'submit' | 'return'
  /** 44 px buttons and 16 px text, for the screens directors use (E03 principle 5). */
  large?: boolean
  /** The Dialog's width (Rules §6): `form` 460 px (the default) or `list` 560 px. */
  size?: 'form' | 'list'
  /**
   * The form's fields and values (`useAppForm`). Without one, the dialog's children keep their own state and
   * `onSubmit` gets an empty object.
   */
  form?: AppForm<TValues>
  /**
   * Runs once every field is valid. Returns nothing when it worked, or a refusal: a sentence for the "Not done" alert,
   * or `{ fields, message }` with errors for the fields by name. A thrown error goes through `problemMessage`.
   */
  onSubmit: SubmitAction<TValues>
  /** Turns a thrown error (an API problem) into a refusal. By default its field errors, or "That did not work…". */
  problemMessage?: (error: unknown) => Refusal
  /** On success, shows this toast ("Saved.") and closes the dialog. */
  saved?: string
  /**
   * What the submit depends on is still being read (who is pending, before Remind them): submit waits, disabled as
   * while it is on its way. Never for a mistake (the first rule above).
   */
  waiting?: boolean
  /** Off where closing loses nothing, because the page keeps what was typed. */
  asksBeforeClosing?: boolean
  onClose: () => void
  children?: ReactNode
}

export function FormDialog<TValues = Record<string, never>>({
  title,
  description,
  submitLabel,
  cancelLabel,
  secondary,
  side = false,
  destructive = false,
  tone,
  large = false,
  size,
  form: given,
  onSubmit,
  problemMessage,
  saved,
  waiting = false,
  asksBeforeClosing = true,
  onClose,
  children,
}: FormDialogProps<TValues>) {
  const intl = useIntl()
  // Only `saved` needs the toasts, so a dialog rendered without a ToastProvider (some tests) still works.
  const toast = useContext(ToastContext)
  const own = useAppForm({ defaultValues: {} as TValues })
  const form = given ?? own
  const { ref, submit, busy, notDone } = useFormSubmit(form, problemMessage)

  const run = async (action: SubmitAction<TValues>) => {
    if (busy || waiting) return
    if ((await submit(action)) && saved !== undefined) {
      toast?.show(saved)
      onClose()
    }
  }

  // Closing while it is on its way loses nothing that was not sent.
  const { close, question } = useCloseQuestion(() => asksBeforeClosing && !busy && hasEntries(form), onClose)

  const look = large ? ({ size: 'room', className: 'h-auto whitespace-normal' } as const) : {}
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
      title={title}
      description={description}
      side={side ? 'end' : undefined}
      size={size}
      form={{
        ref,
        onSubmit: (e) => {
          e.preventDefault()
          void run(onSubmit)
        },
      }}
      footer={
        <>
          <Button type="button" variant="outline" {...look} onClick={onClose}>
            {cancelLabel ?? intl.formatMessage(formMessages.cancel)}
          </Button>
          {secondary ? (
            <Button
              type="button"
              variant="outline"
              {...look}
              disabled={busy}
              onClick={() => void run(secondary.onSubmit)}
            >
              {secondary.label}
            </Button>
          ) : null}
          <Button
            type="submit"
            variant={destructive ? 'destructive' : (tone ?? 'default')}
            {...look}
            disabled={busy || waiting}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <FieldSizeContext.Provider value={large ? 'room' : 'default'}>
        <div className="flex flex-col gap-5">
          {children}
          <FormRefusal sentences={notDone} large={large} />
        </div>
      </FieldSizeContext.Provider>
      {question}
    </Dialog>
  )
}
