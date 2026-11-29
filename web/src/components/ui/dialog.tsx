// Modal surfaces on the native <dialog> element (ADR-0021): the browser makes the page inert, traps focus and handles
// Escape; no injected <style>, no aria-hidden on the app root, so the strict CSP stays unchanged.
import { X } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { ButtonSizeContext } from './button-size'
import { ModalLayer } from './modal-layer'

const MODAL_OPEN_CLASS = 'modal-open'

// Safari (WebKit) does not focus a button when it is clicked (focus goes to the nearest focusable ancestor, such as
// <main tabindex="-1">, or stays on the body), so there the control that opened a dialog is not document.activeElement.
// The last pressed control stands in for it, so focus still returns to the opener on close.
let lastPressed: HTMLElement | null = null
if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    (event) => {
      lastPressed =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('button, a[href], input, select, textarea, summary, [tabindex]')
          : null
    },
    true,
  )
}

function opener(): HTMLElement | null {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const pressed = lastPressed?.isConnected ? lastPressed : null
  if (pressed && pressed !== active && (!active || active === document.body || active.contains(pressed))) return pressed
  return active === document.body ? null : active
}

/** Opens and closes a <dialog> with showModal(), restores focus, and reports closing (Escape, close button, backdrop). */
function useModal(open: boolean, onOpenChange: (open: boolean) => void) {
  const ref = useRef<HTMLDialogElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      returnFocus.current = opener()
      dialog.showModal()
      document.documentElement.classList.add(MODAL_OPEN_CLASS)
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const onClose = () => {
      if (!document.querySelector('dialog[open]')) document.documentElement.classList.remove(MODAL_OPEN_CLASS)
      returnFocus.current?.focus()
      returnFocus.current = null
      onOpenChange(false)
    }
    dialog.addEventListener('close', onClose)
    return () => {
      dialog.removeEventListener('close', onClose)
    }
  }, [onOpenChange])

  // Unmounting while open (route change) must not leave the page scroll-locked.
  useEffect(
    () => () => {
      if (!document.querySelector('dialog[open]')) document.documentElement.classList.remove(MODAL_OPEN_CLASS)
    },
    [],
  )

  // The open dialog's element, for the menus opened inside it (ModalLayer); kept as state so they render into it.
  const [layer, setLayer] = useState<HTMLDialogElement | null>(null)
  const attach = useCallback((node: HTMLDialogElement | null) => {
    ref.current = node
    setLayer(node)
  }, [])

  return { ref, attach, layer }
}

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  className?: string
}

export function Dialog({ open, onOpenChange, title, description, children, footer, className }: DialogProps) {
  const intl = useIntl()
  const { ref, attach, layer } = useModal(open, onOpenChange)
  const titleId = useId()
  const descriptionId = useId()
  return (
    <dialog
      ref={attach}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cn(
        'm-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border bg-card p-0 text-card-foreground shadow-xl backdrop:bg-black/50',
        className,
      )}
    >
      <ModalLayer.Provider value={layer}>
        <div className="flex items-start gap-4 border-b px-5 py-4">
          <div className="flex-1">
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-sm text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage({ id: 'dialog.close', defaultMessage: 'Close' })}
            onClick={() => ref.current?.close()}
            className="-me-2 -mt-1"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        {children ? <div className="px-5 py-4">{children}</div> : null}
        {/* Dialog buttons are 36 px (Rules §4); a footer button that sets its own size keeps it. */}
        {footer ? (
          <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">
            <ButtonSizeContext.Provider value="lg">{footer}</ButtonSizeContext.Provider>
          </div>
        ) : null}
      </ModalLayer.Provider>
    </dialog>
  )
}

/**
 * Confirmation for consequential actions. Cancel has the initial focus, so Enter never confirms a destructive action by
 * accident.
 */
export function AlertDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description: ReactNode
  confirmLabel: ReactNode
  cancelLabel: ReactNode
  destructive?: boolean
  onConfirm: () => void
}) {
  const { ref, attach } = useModal(open, onOpenChange)
  const titleId = useId()
  const descriptionId = useId()
  return (
    <dialog
      ref={attach}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border bg-card p-5 text-card-foreground shadow-xl backdrop:bg-black/50"
    >
      <h2 id={titleId} className="text-lg font-semibold">
        {title}
      </h2>
      <p id={descriptionId} className="mt-2 text-sm text-muted-foreground">
        {description}
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="lg" autoFocus onClick={() => ref.current?.close()}>
          {cancelLabel}
        </Button>
        <Button
          variant={destructive ? 'destructive' : 'default'}
          size="lg"
          onClick={() => {
            onConfirm()
            ref.current?.close()
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  )
}

/** Off-canvas panel on the inline-start side (navigation on small screens). Clicking the backdrop closes it. */
export function Sheet({
  open,
  onOpenChange,
  label,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  label: string
  children: ReactNode
}) {
  const { ref, attach, layer } = useModal(open, onOpenChange)
  return (
    <dialog
      ref={attach}
      aria-label={label}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close()
      }}
      className="fixed inset-y-0 start-0 m-0 h-dvh max-h-none w-72 max-w-[85vw] border-e bg-card p-0 text-card-foreground shadow-xl backdrop:bg-black/50"
    >
      <ModalLayer.Provider value={layer}>{children}</ModalLayer.Provider>
    </dialog>
  )
}
