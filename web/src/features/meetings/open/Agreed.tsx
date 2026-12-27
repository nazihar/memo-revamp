import { CircleCheck } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import type { AgreedItemResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog } from '@/components/ui/dialog'
import { atMost, FormRefusal, useAppForm, useFormSubmit } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { SavedField } from '../agenda/SavedField'
import { im } from '../memo/messages'
import { om, omv } from './messages'
import { shortDay } from './words'

/** The longest text of what was agreed on an item (the server's limit). */
export const MAX_AGREED = 2000

/** The organiser's text while only they read it: it saves by itself (boards 5 and 6). */
export function AgreedField({
  agreed,
  hint,
  onSave,
}: {
  agreed: AgreedItemResponse | undefined
  hint: string
  onSave: (text: string) => Promise<string | undefined>
}) {
  const intl = useIntl()
  return (
    <SavedField
      label={intl.formatMessage(om.agreed)}
      hint={hint}
      value={agreed?.text ?? ''}
      max={MAX_AGREED}
      rows={5}
      onSave={onSave}
    />
  )
}

/**
 * "Show this on the memo" (memo board 6), under what was agreed on an item that is a memo: off until the organiser ticks
 * it, and saved at once. The memo's readers see the text only once it is shared with the people of the meeting.
 */
export function ShowOnMemo({
  agreed,
  onSave,
}: {
  agreed: AgreedItemResponse | undefined
  onSave: (show: boolean) => Promise<string | undefined>
}) {
  const intl = useIntl()
  const id = useId()
  const [refusal, setRefusal] = useState<string>()
  const [busy, setBusy] = useState(false)
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex min-h-6 w-fit items-center gap-2.5 text-sm touch:min-h-11">
        <Checkbox
          checked={agreed?.showOnMemo ?? false}
          disabled={busy}
          aria-describedby={`${id}-hint`}
          onCheckedChange={(show) => {
            setBusy(true)
            void onSave(show).then((refused) => {
              setBusy(false)
              setRefusal(refused)
            })
          }}
        />
        {intl.formatMessage(im.show)}
      </label>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {intl.formatMessage(im.showHint)}
      </p>
      <FormRefusal sentences={refusal ? [refusal] : []} />
    </div>
  )
}

/** Once shared, a change is a correction everyone sees: saved with its own button, the earlier wording kept. */
export function AgreedCorrection({
  agreed,
  onSave,
}: {
  agreed: AgreedItemResponse | undefined
  onSave: (text: string) => Promise<string | undefined>
}) {
  const intl = useIntl()
  const toast = useToast()
  const form = useAppForm({ defaultValues: { text: agreed?.text ?? '' } })
  const { ref, submit, busy, notDone } = useFormSubmit(form)
  const save = async ({ text }: { text: string }) => {
    const refused = await onSave(text)
    if (refused === undefined) toast.show(intl.formatMessage(om.saved), 'success')
    return refused
  }
  return (
    <form
      ref={ref}
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(save).then((done) => {
          if (done) form.reset(form.state.values)
        })
      }}
    >
      <form.AppField name="text" validators={{ onDynamic: atMost(MAX_AGREED) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(om.agreed)}
            hint={intl.formatMessage(om.correctHint)}
            rows={4}
            dir="auto"
          />
        )}
      </form.AppField>
      <FormRefusal sentences={notDone} />
      <Button type="submit" className="self-start max-sm:w-full" disabled={busy}>
        {intl.formatMessage(om.correct)}
      </Button>
    </form>
  )
}

/** What was agreed on an item, in its green box; a corrected one says by whom, with the earlier wording a press away. */
export function AgreedText({ agreed }: { agreed: AgreedItemResponse | undefined }) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  if (!agreed || (!agreed.text && !agreed.earlier.length)) {
    return <p className="text-sm text-muted-foreground">{intl.formatMessage(om.nothingRecorded)}</p>
  }
  return (
    <div className="flex gap-2.5 rounded-md border border-status-ok-border bg-status-ok-bg px-3 py-2.5 text-sm">
      <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-ok-fg" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-semibold text-status-ok-fg">{intl.formatMessage(om.agreed)}</p>
        <p dir="auto" className="whitespace-pre-line">
          {agreed.text ?? intl.formatMessage(om.earlierNothing)}
        </p>
        {agreed.earlier.length ? (
          <p className="flex flex-wrap items-center gap-x-2 text-text-2">
            {intl.formatMessage(omv.corrected, {
              name: agreed.author.name,
              date: shortDay(intl, agreed.writtenAt),
            })}
            <button
              type="button"
              className="inline-flex min-h-6 cursor-pointer items-center underline underline-offset-4 max-sm:min-h-11 print:hidden"
              onClick={() => {
                setOpen(true)
              }}
            >
              {intl.formatMessage(om.seeEarlier)}
            </button>
          </p>
        ) : null}
      </div>
      {open ? (
        <Dialog
          open
          onOpenChange={(next) => {
            setOpen(next)
          }}
          title={intl.formatMessage(om.earlierTitle)}
          footer={
            <Button
              variant="outline"
              onClick={() => {
                setOpen(false)
              }}
            >
              {intl.formatMessage(om.close)}
            </Button>
          }
        >
          <ul className="flex flex-col divide-y">
            {[...agreed.earlier].reverse().map((e) => (
              <li key={e.writtenAt} className="flex flex-col gap-1 py-3 text-sm first:pt-0 last:pb-0">
                <span className="text-meta text-muted-foreground">
                  {intl.formatMessage(omv.wordingBy, { name: e.author.name, date: shortDay(intl, e.writtenAt) })}
                </span>
                <span dir="auto" className="whitespace-pre-line">
                  {e.text ?? intl.formatMessage(om.earlierNothing)}
                </span>
              </li>
            ))}
          </ul>
        </Dialog>
      ) : null}
    </div>
  )
}
