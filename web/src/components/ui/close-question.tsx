// "Close without saving?" (feature updates, item 16): a dialog with a form asks before Escape, the cross or a press
// outside loses what was entered. `FormDialog` has it; a form in a plain `Dialog` calls this and renders the question
// inside the dialog.
import { useState, type ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { AlertDialog } from './dialog'

const messages = defineMessages({
  title: { id: 'form.close.title', defaultMessage: 'Close without saving?' },
  text: { id: 'form.close.description', defaultMessage: 'What you entered here will be lost.' },
  close: { id: 'form.close.confirm', defaultMessage: 'Close' },
  keep: { id: 'form.close.cancel', defaultMessage: 'Keep editing' },
})

/** What a form has to say about itself; a TanStack form is one. */
interface Entered {
  state: { isDirty: boolean; isDefaultValue: boolean }
}

/** Whether something was entered that is not what the form started with. */
export const hasEntries = (form: Entered) => form.state.isDirty && !form.state.isDefaultValue

/**
 * `close` for the dialog's own ways out, and the question to render in it. `loses` is read when the person closes: true
 * when closing would lose something.
 */
export function useCloseQuestion(
  loses: () => boolean,
  onClose: () => void,
): { close: () => void; question: ReactNode } {
  const intl = useIntl()
  // Undefined until it first asks: a dialog nobody typed in brings no question with it.
  const [asking, setAsking] = useState<boolean>()
  return {
    close: () => {
      if (loses()) setAsking(true)
      else onClose()
    },
    question:
      asking === undefined ? null : (
        <AlertDialog
          open={asking}
          onOpenChange={setAsking}
          title={intl.formatMessage(messages.title)}
          description={intl.formatMessage(messages.text)}
          confirmLabel={intl.formatMessage(messages.close)}
          cancelLabel={intl.formatMessage(messages.keep)}
          destructive
          onConfirm={onClose}
        />
      ),
  }
}
