// The Save bar (redesign E07 T10, Rules §9 "Settings", design §3.6): a settings page's form, saved as a whole from a bar
// that sticks to the bottom of the section it saves (full width on phones). The bar shows while the form has unsaved
// changes, or while it has something to say:
// - the note: "Unsaved changes." and the page's sentence ("Changes apply to the next sign-in."), or the page's warning
//   about what saving will do ("Everyone without two-step sign-in sets it up at their next sign-in.");
// - Discard changes and Save. Save checks the fields first (errors under them, focus to the first), then runs the
//   page's `onSave`, through step-up when the setting needs it (`stepUp`). A cancelled step-up leaves the form as it
//   was and says nothing;
// - a refusal: field errors under their fields, the rest as "Not done" in the bar;
// - a concurrent change (412, or a conflict problem): the form stays as typed, the bar says the settings changed, and
//   Reload shows the saved version (the page refetches; its form remounts from the new version).
// The unsaved-changes guard is the bar's unless the page has two bars (Language and terms), which then keeps one guard
// for both (`guard={false}` and `onDirtyChange`).
import { useSelector } from '@tanstack/react-form'
import { useEffect, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { UnsavedChangesGuard } from '@/components/page/FormPage'
import { Button } from '@/components/ui/button'
import {
  defaultRefusal,
  FormRefusal,
  formMessages,
  useFormSubmit,
  type AppForm,
  type Refusal,
} from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { cn } from '@/lib/utils'
import { adminKitMessages as m } from './admin-kit-messages'

export interface SaveBarFormProps<TValues> {
  form: AppForm<TValues>
  /** Names the bar for assistive technology ("Save the security settings"); two bars on a page differ by it. */
  label: string
  /** Sends the values. Throw the API's problem: the bar turns it into words. */
  onSave: (values: TValues) => Promise<unknown>
  /** After a save worked and "Saved." was said: read the settings again. */
  onSaved?: () => unknown
  /** The setting is sensitive: the save goes through step-up (security, the mail server). */
  stepUp?: boolean
  /** What saving does, after "Unsaved changes." ("Changes apply to the next sign-in."). */
  note?: ReactNode
  /** What saving will do to people, in amber instead of the note ("Everyone … at their next sign-in."). */
  warning?: ReactNode
  /** The Save button's words when "Save" is not enough ("Save terms"). */
  saveLabel?: string
  /** The page's own words for a refusal; the default puts field errors under their fields, else "That did not work…". */
  problemMessage?: (error: unknown) => Refusal
  /** Reload after a concurrent change: refetch the settings (the form remounts from the new version). */
  onReload: () => unknown
  /** Keep the unsaved-changes guard here (the default); a page with two bars keeps one guard of its own. */
  guard?: boolean
  /** Told when the form gains or loses unsaved changes (the page's own guard, a tab that asks before leaving). */
  onDirtyChange?: (dirty: boolean) => void
  className?: string
  children: ReactNode
}

/** Between "Unsaved changes." and the page's sentence. */
const SPACE = ' '

/** A concurrent change: the version sent with If-Match is not the stored one any more. */
function isConflict(error: unknown): boolean {
  return isProblem(error) && (error.status === 412 || error.type === PROBLEM.conflict)
}

/** A settings form whose Save and Discard are in a sticky bar at the bottom of its section (design §3.6). */
export function SaveBarForm<TValues>({
  form,
  label,
  onSave,
  onSaved,
  stepUp = false,
  note,
  warning,
  saveLabel,
  problemMessage,
  onReload,
  guard = true,
  onDirtyChange,
  className,
  children,
}: SaveBarFormProps<TValues>) {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const { ref, submit, busy, notDone } = useFormSubmit(form)
  const dirty = useSelector(form.store, (s) => s.isDirty)
  const [conflict, setConflict] = useState(false)

  // A form that goes away (saved and reloaded, or another language's terms) has nothing unsaved any more.
  useEffect(() => {
    onDirtyChange?.(dirty)
    return () => onDirtyChange?.(false)
  }, [dirty, onDirtyChange])

  const save = async (values: TValues): Promise<Refusal | undefined> => {
    setConflict(false)
    try {
      await (stepUp ? withStepUp(() => onSave(values)) : onSave(values))
    } catch (error) {
      // An empty refusal: not saved, and nothing to say (a cancelled step-up), or said by the conflict alert.
      if (problemType(error) === PROBLEM.stepUpRequired) return {}
      if (isConflict(error)) {
        setConflict(true)
        return {}
      }
      return problemMessage ? problemMessage(error) : defaultRefusal(intl, error)
    }
    toast.show(intl.formatMessage(m.saved))
    await onSaved?.()
    return undefined
  }

  // A refusal keeps the form unsaved, so its alert shows with the bar; Discard hides both.
  const shown = dirty || busy || conflict
  return (
    <form
      ref={ref}
      noValidate
      className={cn('flex flex-col gap-4', className)}
      onSubmit={(e) => {
        e.preventDefault()
        void submit(save).then((done) => {
          if (done) form.reset(form.state.values)
        })
      }}
    >
      {children}
      {shown ? (
        <div
          role="region"
          aria-label={label}
          data-slot="save-bar"
          className="sticky bottom-0 z-10 -mx-1 flex [@media(max-height:30rem)]:static flex-col gap-2.5 rounded-lg border bg-card px-4 py-3 shadow-[0_-4px_16px_rgb(0_0_0/0.06)] max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0"
        >
          {conflict ? (
            <FormRefusal sentences={[intl.formatMessage(m.saveBarConflict)]} />
          ) : (
            <FormRefusal sentences={notDone} />
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p
              className={cn('min-w-0 flex-1 text-sm', dirty ? 'text-status-warn-fg' : 'text-muted-foreground')}
              data-slot="save-bar-note"
            >
              {dirty ? intl.formatMessage(m.saveBarUnsaved) + SPACE : null}
              {warning ?? note}
            </p>
            <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:flex-col-reverse max-sm:[&>*]:w-full">
              {conflict ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setConflict(false)
                    void onReload()
                  }}
                >
                  {intl.formatMessage(m.saveBarReload)}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                disabled={!dirty || busy}
                onClick={() => {
                  setConflict(false)
                  form.reset()
                }}
              >
                {intl.formatMessage(formMessages.discard)}
              </Button>
              <Button type="submit" disabled={busy}>
                {saveLabel ?? intl.formatMessage(m.save)}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      {guard ? <UnsavedChangesGuard when={dirty && !busy} /> : null}
    </form>
  )
}
