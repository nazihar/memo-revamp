// Modal surfaces on Base UI (ADR-0071, redesign E02 T2): the shadcn CLI's Base UI dialog, alert dialog and sheet
// (shadcn@4.23.1 add dialog alert-dialog sheet, style base-nova) behind the props our pages have always passed, so the
// pages did not change when the native <dialog> (ADR-0021) went. Base UI traps focus, closes on Escape, hides the page
// behind from assistive technology and locks scrolling through the element's style object, which the CSP allows.
// Below 640 px a Dialog or an AlertDialog is a bottom sheet (ui/drawer, Rules §5–§6) with its primary button first.
import { AlertDialog as AlertDialogPrimitive } from '@base-ui/react/alert-dialog'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { useDirection } from '@base-ui/react/direction-provider'
import { X } from 'lucide-react'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { ButtonSizeContext } from './button-size'
import { DialogFormFrame, type DialogForm } from './dialog-form'
import { ModalLayer } from './modal-layer'
import { usePhone } from '@/lib/use-media-query'

// The phone bottom sheets load on phones only (the Drawer is about 10 KB gzip); a Dialog on a phone starts loading
// them as it mounts, which is before it opens on every page that keeps its dialogs mounted.
const loadPhone = () => import('./dialog-phone')
const PhoneDialog = lazy(() => loadPhone().then((m) => ({ default: m.PhoneDialog })))
const PhoneAlertDialog = lazy(() => loadPhone().then((m) => ({ default: m.PhoneAlertDialog })))

function usePhoneSheets(): boolean {
  const phone = usePhone()
  useEffect(() => {
    if (phone) void loadPhone()
  }, [phone])
  return phone
}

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

/**
 * A dialog opened from a menu item (a row's ⋯ menu, its phone sheet) returns focus to the menu's button: the item is
 * gone by the time the dialog closes. Base UI's menu and sheet triggers name their popup in `aria-controls`.
 */
function triggerOf(element: HTMLElement): HTMLElement {
  const popup = element.closest<HTMLElement>('[role="menu"], [data-slot="responsive-menu"]')
  if (!popup?.id) return element
  return document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(popup.id)}"]`) ?? element
}

function opener(): HTMLElement | null {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const pressed = lastPressed?.isConnected ? lastPressed : null
  if (pressed && pressed !== active && (!active || active === document.body || active.contains(pressed))) {
    return triggerOf(pressed)
  }
  return !active || active === document.body ? null : triggerOf(active)
}

/** Focus somewhere other than the closing popup: the page moved it on purpose (to what it says happened). */
function movedAway(popup: HTMLElement | null): boolean {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || active === document.body) return false
  return !popup?.contains(active) && !active.hasAttribute('data-base-ui-focus-guard')
}

/**
 * Plays the closing animation of a surface the page took away while it was open (most pages unmount a dialog to close
 * it, which leaves Base UI nothing to animate): a copy of the surface's layer as it was, inert and hidden from assistive
 * technology, takes the closing style and goes once it has faded. Canvases (a document viewer's pages) keep their pixels.
 */
function fadeOut(popup: HTMLElement) {
  // Only when there is something to play: no transition under reduced motion (index.css) or without the stylesheet.
  const seconds = Math.max(
    ...getComputedStyle(popup)
      .transitionDuration.split(',')
      .map((d) => parseFloat(d) || 0),
  )
  if (seconds < 0.05) return
  let layer: HTMLElement = popup
  while (layer.parentElement && layer.parentElement !== document.body) layer = layer.parentElement
  if (layer.parentElement !== document.body) return
  const copy = layer.cloneNode(true) as HTMLElement
  const canvases = layer.querySelectorAll('canvas')
  copy.querySelectorAll('canvas').forEach((canvas, i) => {
    const from = canvases[i]
    if (from && from.width > 0 && from.height > 0) canvas.getContext('2d')?.drawImage(from, 0, 0)
  })
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('[id]')]) el.removeAttribute('id')
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
  copy.style.pointerEvents = 'none'
  copy.setAttribute('data-closing-copy', '')
  document.body.append(copy)
  // Laid out as open first, so the change to the closing style is a transition.
  copy.getBoundingClientRect()
  for (const el of copy.querySelectorAll<HTMLElement>('[data-open]')) {
    el.removeAttribute('data-open')
    el.setAttribute('data-closed', '')
    el.setAttribute('data-ending-style', '')
  }
  window.setTimeout(
    () => {
      copy.remove()
    },
    seconds * 1000 + 100,
  )
}

/**
 * The state a modal surface keeps around Base UI's own:
 * - `shown`: what Base UI is told. It opens a frame after the surface mounts, so one mounted already open (most pages
 *   mount a dialog to open it) still plays the opening animation, which Base UI skips for a popup open from the start.
 *   A surface the page unmounts while open fades out as a copy (`fadeOut`).
 * - `finalFocus`: where focus goes back on close, the opener recorded as the surface opens (the Safari rule above).
 *   Base UI's default is the element focused at that moment, which in Safari is `<main>` or the body.
 * - `change`: Base UI's `onOpenChange`, which, like the `<dialog>` surfaces before it, also tells the page about a close
 *   it made itself (setting `open` to false), so a page that cleans up on close sees every close once.
 * - `layer` and `attach`: the open popup, for the menus opened inside it (ModalLayer).
 */
function useModal(open: boolean, onOpenChange: (open: boolean, reason?: 'confirm') => void) {
  const [recorded, setRecorded] = useState(() => ({ open, opener: open ? opener() : null }))
  if (recorded.open !== open) setRecorded({ open, opener: open ? opener() : recorded.opener })
  const returnTo = recorded.opener

  const [ready, setReady] = useState(false)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the second render is the point: closed, then open
    setReady(true)
  }, [])
  const shown = ready && open

  const told = useRef(false)
  const wasOpen = useRef(open)
  useEffect(() => {
    if (wasOpen.current && !open && !told.current) onOpenChange(false)
    if (open) told.current = false
    wasOpen.current = open
  }, [open, onOpenChange])

  const [layer, attach] = useState<HTMLElement | null>(null)
  // The page took the surface away while it was open: it is still in the document while this runs.
  const showing = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    showing.current = shown ? layer : null
  }, [shown, layer])
  useLayoutEffect(
    () => () => {
      const popup = showing.current
      if (popup?.isConnected && popup.hasAttribute('data-open')) fadeOut(popup)
    },
    [],
  )

  return {
    shown,
    // Base UI asks as the popup goes and moves focus a moment later, after the page's own effects; a page that then
    // moves focus to a message ("Your update was posted.") would lose it. So focus goes back here, at once, as the
    // <dialog> surfaces did, and Base UI is told to leave it.
    finalFocus: (closeType: string) => {
      if (movedAway(layer)) return false
      // The opener went (a row removed by the action): the page says where focus goes, as with the <dialog> surfaces.
      if (!returnTo?.isConnected) return false
      returnTo.focus({ preventScroll: true, ...(closeType === 'keyboard' ? { focusVisible: true } : {}) })
      return false
    },
    change: (next: boolean) => {
      if (!next) told.current = true
      onOpenChange(next)
    },
    /** A close made by the confirming button (AlertDialog). */
    confirmed: () => {
      told.current = true
      onOpenChange(false, 'confirm')
    },
    layer,
    attach,
  }
}

/**
 * shadcn's backdrop (base-nova): a light dim and a 4 px blur, so the page behind reads as out of focus and its words do
 * not compete with the dialog's. Where a browser cannot blur, a deeper dim does the work instead.
 */
const backdrop =
  'fixed inset-0 z-50 bg-black/30 supports-[backdrop-filter]:bg-black/10 supports-[backdrop-filter]:backdrop-blur-xs transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0'
const centred = 'fixed inset-0 z-50 flex items-center justify-center p-4'
const popupLook =
  'relative flex flex-col rounded-lg border bg-card text-card-foreground shadow-xl outline-none transition-[opacity,scale] duration-150 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0'

/** Rules §6: 460 px for a short form, 560 px for a list or an editor, 900 px for previews and comparisons. */
export type DialogSize = 'form' | 'list' | 'preview' | 'full'
const widths: Record<Exclude<DialogSize, 'full'>, string> = {
  form: 'max-w-[460px]',
  list: 'max-w-[560px]',
  preview: 'max-w-[900px]',
}

/** A sheet's side: `start` and `end` follow the reading direction; the physical sides stay as they are. */
export type SheetSide = 'start' | 'end' | 'left' | 'right' | 'top' | 'bottom'

function physical(side: SheetSide, direction: 'ltr' | 'rtl'): 'left' | 'right' | 'top' | 'bottom' {
  if (side === 'start') return direction === 'rtl' ? 'right' : 'left'
  if (side === 'end') return direction === 'rtl' ? 'left' : 'right'
  return side
}

/** Where a sheet sits and how it slides in and out (shadcn's Base UI sheet, its side physical). */
const sheetSides = {
  left: 'inset-y-0 left-0 h-dvh border-e data-starting-style:-translate-x-full data-ending-style:-translate-x-full',
  right: 'inset-y-0 right-0 h-dvh border-s data-starting-style:translate-x-full data-ending-style:translate-x-full',
  top: 'inset-x-0 top-0 border-b data-starting-style:-translate-y-full data-ending-style:-translate-y-full',
  bottom: 'inset-x-0 bottom-0 border-t data-starting-style:translate-y-full data-ending-style:translate-y-full',
} as const
const sheetLook =
  'fixed z-50 flex flex-col bg-card text-card-foreground shadow-xl outline-none transition-transform duration-200 ease-out'

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  /** The buttons: Cancel, then the action, on the end side; on phones stacked with the action first. */
  footer?: ReactNode
  /** The width (Rules §6). `full` is the whole window at every size, for a document viewer. */
  size?: DialogSize
  /**
   * A long form (Rules §11): a side sheet on that side on desktop (560 px; 900 with `size="preview"`) and a tall bottom
   * sheet on phones.
   */
  side?: 'start' | 'end'
  /**
   * Makes the body and the footer one `<form>` (always `noValidate`), so a submit button in `footer` submits it and
   * Enter in a field does too (ui/form-dialog).
   */
  form?: DialogForm
  /**
   * A document viewer's own bar (`size="full"` only): `start` before the title (its way out, such as Back), `end` after
   * it in place of the close button, which is left out. The body is then neither padded nor scrolled: the viewer scrolls
   * its pages itself. No description, footer or form with it. `after` follows the title (the book viewer's versions;
   * E03 T5); `stacked` puts the title and `after` on a second row, under `start` and `end` (the book viewer on phones).
   */
  bar?: { start: ReactNode; end?: ReactNode; after?: ReactNode; stacked?: boolean }
  /** What takes the focus as it opens (Base UI's default: the first control in it). */
  initialFocus?: RefObject<HTMLElement | null>
  className?: string
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = 'form',
  side,
  form,
  bar,
  initialFocus,
  className,
}: DialogProps) {
  const closeLabel = useIntl().formatMessage({ id: 'dialog.close', defaultMessage: 'Close' })
  const phone = usePhoneSheets()
  const direction = useDirection()
  const { shown, finalFocus, change, layer, attach } = useModal(open, onOpenChange)

  if (phone && size !== 'full') {
    return (
      <Suspense fallback={null}>
        <PhoneDialog
          open={shown}
          change={change}
          finalFocus={finalFocus}
          attach={attach}
          layer={layer}
          title={title}
          description={description}
          footer={footer}
          form={form}
          tall={side !== undefined}
          closeLabel={closeLabel}
          className={className}
        >
          {children}
        </PhoneDialog>
      </Suspense>
    )
  }

  const sheet = side && size !== 'full' ? physical(side, direction) : undefined
  const viewer = bar && size === 'full'
  const barTitle = viewer ? (
    bar.after === undefined ? (
      <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-base font-semibold">{title}</DialogPrimitive.Title>
    ) : (
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <DialogPrimitive.Title
          // On a desktop the title keeps a readable start (7 rem) and ends in an ellipsis; it never shrinks to nothing.
          className={cn('truncate font-semibold', bar.stacked ? 'min-w-0 flex-1 text-sm' : 'min-w-28 text-base')}
        >
          {title}
        </DialogPrimitive.Title>
        {bar.after}
      </div>
    )
  ) : null
  const content = viewer ? (
    <ModalLayer.Provider value={layer}>
      {bar.stacked ? (
        <div className="flex shrink-0 flex-col gap-0.5 border-b px-3 pt-1 pb-2">
          <div className="flex items-center gap-1">
            {bar.start}
            <span className="flex-1" />
            {bar.end}
          </div>
          {barTitle}
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-3 border-b px-3 py-2 sm:px-4">
          {bar.start}
          {barTitle}
          {bar.end}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </ModalLayer.Provider>
  ) : (
    <ModalLayer.Provider value={layer}>
      <div className="flex shrink-0 items-start gap-4 border-b px-5 py-4">
        <div className="min-w-0 flex-1">
          <DialogPrimitive.Title className="text-lg font-semibold">{title}</DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">
              {description}
            </DialogPrimitive.Description>
          ) : null}
        </div>
        <DialogPrimitive.Close
          render={<Button variant="ghost" size="icon" aria-label={closeLabel} className="-me-2 -mt-1" />}
        >
          <X aria-hidden="true" />
        </DialogPrimitive.Close>
      </div>
      <DialogFormFrame form={form}>
        {children ? <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div> : null}
        {/* Dialog buttons are 36 px (Rules §4); a footer button that sets its own size keeps it. */}
        {footer ? (
          <div data-slot="dialog-footer" className="flex shrink-0 flex-wrap justify-end gap-2 border-t px-5 py-3">
            <ButtonSizeContext.Provider value="lg">{footer}</ButtonSizeContext.Provider>
          </div>
        ) : null}
      </DialogFormFrame>
    </ModalLayer.Provider>
  )

  return (
    <DialogPrimitive.Root open={shown} onOpenChange={change}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className={backdrop} />
        {sheet ? (
          <DialogPrimitive.Popup
            ref={attach}
            finalFocus={finalFocus}
            data-slot="dialog"
            data-side={sheet}
            className={cn(
              sheetLook,
              sheetSides[sheet],
              'w-full',
              size === 'preview' ? 'sm:w-[min(900px,100vw)]' : 'sm:w-[560px]',
              className,
            )}
          >
            {content}
          </DialogPrimitive.Popup>
        ) : (
          <DialogPrimitive.Viewport className={cn(centred, size === 'full' && 'p-0')}>
            <DialogPrimitive.Popup
              ref={attach}
              {...(initialFocus ? { initialFocus } : {})}
              finalFocus={finalFocus}
              data-slot="dialog"
              data-size={size}
              className={cn(
                popupLook,
                size === 'full'
                  ? 'h-dvh w-screen max-w-none rounded-none border-0'
                  : cn('max-h-[calc(100dvh-2rem)] w-full', widths[size]),
                className,
              )}
            >
              {content}
            </DialogPrimitive.Popup>
          </DialogPrimitive.Viewport>
        )}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

/**
 * Runs a confirmed [action] once the confirmation has gone (at most half a second, its closing animation). An action
 * that answers fast and then moves focus (to a notice, or to the line that replaces a removed row) would otherwise do so
 * while the closing dialog still held the focus, which then went with it (owner feedback 2026-12-19: the animation).
 */
function afterClose(popup: HTMLElement | null, action: () => void) {
  if (!popup) {
    action()
    return
  }
  const until = performance.now() + 500
  const wait = () => {
    if (!popup.isConnected || performance.now() > until) action()
    else requestAnimationFrame(wait)
  }
  requestAnimationFrame(wait)
}

/**
 * Confirmation for consequential actions. Cancel has the initial focus, so Enter never confirms a destructive action by
 * accident; on phones the action is still drawn first, above Cancel. Without [cancelLabel] it is a notice with one way
 * forward ("You were signed out", redesign E03 T6): the action alone, with the focus; the page decides whether Escape
 * closes it (its onOpenChange).
 */
export function AlertDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive,
  tone,
  onConfirm,
}: {
  open: boolean
  /**
   * Told of every close. Confirming closes the dialog first (`reason` is `confirm`) and runs [onConfirm] once it has
   * gone, so a page that does something on a close (goes back, stays) tells the two apart by the reason.
   */
  onOpenChange: (open: boolean, reason?: 'confirm') => void
  title: ReactNode
  description: ReactNode
  confirmLabel: ReactNode
  /** Leave it out for a notice with one way forward: the action alone, focused. */
  cancelLabel?: ReactNode
  destructive?: boolean
  /** The action in the colour of the status it leads to (Approve green, Submit blue, Return amber). */
  tone?: 'approve' | 'submit' | 'return'
  onConfirm: () => void
}) {
  const phone = usePhoneSheets()
  const { shown, finalFocus, change, confirmed, attach, layer } = useModal(open, onOpenChange)
  // The initial focus: Cancel, or the action when there is no Cancel.
  const cancel = useRef<HTMLButtonElement>(null)
  const buttons = (
    <>
      {cancelLabel === undefined ? null : (
        <Button
          ref={cancel}
          variant="outline"
          size="lg"
          onClick={() => {
            change(false)
          }}
        >
          {cancelLabel}
        </Button>
      )}
      <Button
        {...(cancelLabel === undefined ? { ref: cancel } : {})}
        variant={destructive ? 'destructive' : (tone ?? 'default')}
        size="lg"
        onClick={() => {
          confirmed()
          afterClose(layer, onConfirm)
        }}
      >
        {confirmLabel}
      </Button>
    </>
  )

  if (phone) {
    return (
      <Suspense fallback={null}>
        <PhoneAlertDialog
          open={shown}
          change={change}
          finalFocus={finalFocus}
          attach={attach}
          title={title}
          description={description}
          cancel={cancel}
          buttons={buttons}
        />
      </Suspense>
    )
  }

  return (
    <AlertDialogPrimitive.Root open={shown} onOpenChange={change}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Backdrop className={backdrop} />
        <AlertDialogPrimitive.Viewport className={centred}>
          <AlertDialogPrimitive.Popup
            ref={attach}
            initialFocus={cancel}
            finalFocus={finalFocus}
            data-slot="alert-dialog"
            className={cn(popupLook, 'w-full max-w-[460px] p-5')}
          >
            <AlertDialogPrimitive.Title className="text-lg font-semibold">{title}</AlertDialogPrimitive.Title>
            <AlertDialogPrimitive.Description className="mt-2 text-sm text-muted-foreground">
              {description}
            </AlertDialogPrimitive.Description>
            <div className="mt-5 flex flex-wrap justify-end gap-2">{buttons}</div>
          </AlertDialogPrimitive.Popup>
        </AlertDialogPrimitive.Viewport>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  )
}

/**
 * An off-canvas panel (navigation and filters on small screens), on the inline-start side unless [side] says otherwise.
 * Clicking the backdrop closes it.
 */
export function Sheet({
  open,
  onOpenChange,
  label,
  side = 'start',
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  label: string
  side?: SheetSide
  children: ReactNode
}) {
  const direction = useDirection()
  const { shown, finalFocus, change, layer, attach } = useModal(open, onOpenChange)
  const at = physical(side, direction)
  return (
    <DialogPrimitive.Root open={shown} onOpenChange={change}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className={backdrop} />
        <DialogPrimitive.Popup
          ref={attach}
          finalFocus={finalFocus}
          aria-label={label}
          data-slot="sheet"
          data-side={at}
          className={cn(
            sheetLook,
            sheetSides[at],
            'overflow-y-auto',
            at === 'left' || at === 'right' ? 'w-72 max-w-[85vw]' : 'max-h-[85dvh]',
          )}
        >
          <ModalLayer.Provider value={layer}>{children}</ModalLayer.Provider>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
