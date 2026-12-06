import { TriangleAlert } from 'lucide-react'
import { useIntl } from 'react-intl'
import { adminKitMessages } from '@/components/admin/admin-kit-messages'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { formMessages } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useTerms } from '@/features/terms/terms'
import { ft, ftl, ftw, ftwv } from './messages'
import { useSetActive } from './switching'

/**
 * "Switch off {name}?" (redesign E09 T12, decision 6; IMPROVEMENTS 57), as memo types ask: new committees cannot use
 * the type, those that do keep working; Keep or Switch off. A refusal stays inside the dialog, which stays open.
 */
export function SwitchOffDialog({ type, onClose }: { type: { id: string; name: string }; onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const setActive = useSetActive()
  return (
    <FormDialog
      title={intl.formatMessage(ftwv.switchOffTitle, { name: type.name })}
      description={intl.formatMessage(ftl.switchOffLead, terms)}
      submitLabel={intl.formatMessage(ft.switchOff)}
      cancelLabel={intl.formatMessage(ftw.keep)}
      destructive
      saved={intl.formatMessage(adminKitMessages.done)}
      problemMessage={() => intl.formatMessage(ft.failed)}
      onSubmit={() => setActive(type.id, false)}
      onClose={onClose}
    />
  )
}

/** A refused Switch on, above the page's content. */
export function SwitchRefusal({ text }: { text: string | undefined }) {
  const intl = useIntl()
  if (!text) return null
  return (
    <Alert variant="destructive">
      <TriangleAlert aria-hidden="true" />
      <AlertTitle>{intl.formatMessage(formMessages.notDone)}</AlertTitle>
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  )
}
