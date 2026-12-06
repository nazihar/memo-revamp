// The kit's copy button (redesign E06 T1, design §3.2): recovery codes (sign-in and My security), the enrolment key,
// and the operator console's (E08). It reads nothing of the organisation and carries no words of its own: the page
// passes them from its own catalogue part, so the core catalogue does not grow.
import { Check, Copy } from 'lucide-react'
import { useContext, useEffect, useRef, useState } from 'react'
import { Button, type ButtonProps } from './button'
import { ToastContext } from './toast-context'

/** How long the tick shows on the button after a copy. */
const SHOWN_MS = 2_000

export interface CopyButtonProps extends Omit<ButtonProps, 'onClick' | 'children' | 'value'> {
  /** What goes on the clipboard (a function is read when pressed). */
  value: string | (() => string)
  /** The button's words ("Copy", "Copy all"); its accessible name, also when [iconOnly]. */
  label: string
  /** Said once the value is on the clipboard ("Copied."). */
  copied: string
  /** Said when the browser refused ("Could not copy. Select the text and copy it."). */
  failed: string
  /** Only the icon shows; [label] still names the button. */
  iconOnly?: boolean
  /** Says [copied] in a toast as well, on a page that already confirms with toasts (it needs a `ToastProvider`). */
  toast?: boolean
}

/**
 * A button that writes [value] to the clipboard (`navigator.clipboard`, no CSP change) and says [copied] in a polite
 * live region beside it; the icon turns to a tick for two seconds. Its name does not change, and it keeps the focus.
 */
export function CopyButton({
  value,
  label,
  copied,
  failed,
  iconOnly = false,
  toast = false,
  variant = 'outline',
  size = 'sm',
  ...props
}: CopyButtonProps) {
  const toasts = useContext(ToastContext)
  const [said, setSaid] = useState<{ text: string; ok: boolean }>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )

  const say = (text: string, ok: boolean) => {
    clearTimeout(timer.current)
    setSaid({ text, ok })
    timer.current = setTimeout(() => {
      setSaid(undefined)
    }, SHOWN_MS)
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(typeof value === 'function' ? value() : value)
    } catch {
      say(failed, false)
      if (toast) toasts?.show(failed, 'error')
      return
    }
    say(copied, true)
    if (toast) toasts?.show(copied, 'success')
  }

  // With a toast, the toast's own live region says it; the region here stays empty so it is heard once.
  const spoken = said && !(toast && toasts) ? said.text : ''
  return (
    <>
      <Button
        {...props}
        variant={variant}
        size={iconOnly ? (size === 'sm' ? 'icon-sm' : 'icon') : size}
        aria-label={iconOnly ? label : undefined}
        data-copied={said?.ok ? '' : undefined}
        onClick={() => {
          void copy()
        }}
      >
        {said?.ok ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {iconOnly ? null : label}
      </Button>
      <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {spoken}
      </span>
    </>
  )
}
