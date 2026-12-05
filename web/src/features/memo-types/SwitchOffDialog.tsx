import { TriangleAlert } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { MemoType } from '@/api/generated/types.gen'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { formMessages } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { tm, tmv } from './messages'
import { switchRefusal, useSetActive } from './switching'

/**
 * "Switch off {name}?" (the Memo types board, redesign E07 T5): what happens to new and existing memos, Keep or Switch
 * off; the last type in use is refused inside the dialog (`LAST_ACTIVE`), which stays open.
 */
export function SwitchOffDialog({ type, onClose }: { type: MemoType; onClose: () => void }) {
  const intl = useIntl()
  const setActive = useSetActive()
  return (
    <FormDialog
      title={intl.formatMessage(tmv.switchOffTitle, { name: type.name })}
      description={intl.formatMessage(tm.switchOffLead)}
      submitLabel={intl.formatMessage(tm.switchOff)}
      cancelLabel={intl.formatMessage(tm.keep)}
      destructive
      saved={intl.formatMessage(tm.done)}
      problemMessage={(error) => intl.formatMessage(switchRefusal(error))}
      onSubmit={() => setActive(type, false)}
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
