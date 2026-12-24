import { ArrowLeft, Lock } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { usePhone } from '@/lib/use-media-query'
import { ag } from './messages'
import { SignaturePad } from './SignaturePad'
import { useSaveSignature, whyNotSaved, type Ink } from './saved'

/** "Your signature": draw it or upload a picture; a page of its own on phones, with more room to sign in. */
export function SignatureDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const toast = useToast()
  const phone = usePhone()
  const saveSignature = useSaveSignature()
  const [ink, setInk] = useState<Ink>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (busy) return
    if (!ink) {
      setError(intl.formatMessage(ag.missing))
      return
    }
    setBusy(true)
    try {
      await saveSignature(ink)
      toast.show(intl.formatMessage(ag.saved), 'success')
      onClose()
    } catch (problem) {
      const why = whyNotSaved(problem) ?? ag.failed
      setError(typeof why === 'string' ? why : intl.formatMessage(why))
    } finally {
      setBusy(false)
    }
  }
  const body = (
    <>
      <SignaturePad
        large={phone}
        error={error}
        onInk={(next) => {
          setError(undefined)
          setInk(() => next)
        }}
      />
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {intl.formatMessage(ag.onlyYou)}
      </p>
    </>
  )

  if (phone) {
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
        size="full"
        title={intl.formatMessage(ag.title)}
        bar={{
          start: (
            <Button variant="ghost" size="icon" aria-label={intl.formatMessage(ag.back)} onClick={onClose}>
              <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          ),
        }}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">{body}</div>
        <div className="shrink-0 border-t p-4">
          <Button className="h-11 w-full" disabled={busy} onClick={() => void save()}>
            {intl.formatMessage(ag.save)}
          </Button>
        </div>
      </Dialog>
    )
  }
  return (
    <FormDialog
      title={intl.formatMessage(ag.title)}
      size="list"
      submitLabel={intl.formatMessage(ag.save)}
      onSubmit={save}
      onClose={onClose}
    >
      {body}
    </FormDialog>
  )
}
