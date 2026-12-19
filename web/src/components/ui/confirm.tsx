// Asking before an action that cannot be taken back (owner feedback 2026-12-19: "check all actions have a confirmation
// where needed"). `useConfirm` gives a page one AlertDialog it can open from any button or menu item: Cancel has the
// focus, the action is red when it removes something, and the action runs only once confirmed.
import { useState, type ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { AlertDialog } from './dialog'

const messages = defineMessages<{ cancel: NoMessageValues }>({
  cancel: { id: 'kit.confirm.cancel', defaultMessage: 'Cancel' },
})

export interface Confirmation {
  /** A question: "Remove the attachment?" */
  title: ReactNode
  /** What happens, and what cannot be undone. */
  description: ReactNode
  /** The action's own words, as on the button that asked: "Remove". */
  confirmLabel: ReactNode
  /** Red: it removes or takes away something. */
  destructive?: boolean
  /** In the colour of the status it leads to: Approve green, Submit blue, Return amber (owner feedback 2026-12-19). */
  tone?: 'approve' | 'submit' | 'return'
  onConfirm: () => void
}

/**
 * `const [confirm, confirmDialog] = useConfirm()`; put `confirmDialog` in the page and call
 * `confirm({ title, description, confirmLabel, onConfirm })` from the button that asks.
 */
export function useConfirm(): [(ask: Confirmation) => void, ReactNode] {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  // Kept after closing, so the dialog keeps its words while it fades out.
  const [ask, setAsk] = useState<Confirmation | null>(null)
  const confirm = (next: Confirmation) => {
    setAsk(next)
    setOpen(true)
  }
  const dialog = ask ? (
    <AlertDialog
      open={open}
      onOpenChange={setOpen}
      title={ask.title}
      description={ask.description}
      confirmLabel={ask.confirmLabel}
      cancelLabel={intl.formatMessage(messages.cancel)}
      destructive={ask.destructive ?? false}
      {...(ask.tone ? { tone: ask.tone } : {})}
      onConfirm={ask.onConfirm}
    />
  ) : null
  return [confirm, dialog]
}
