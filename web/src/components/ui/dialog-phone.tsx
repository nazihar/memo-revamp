// The phone bottom sheets of ui/dialog (redesign E02 T2, Rules §5–§6): a Dialog or an AlertDialog below 640 px, on
// Base UI's Drawer (ui/drawer). Loaded only on phones, so the Drawer stays out of the first route on desktop.
import { X } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { ButtonSizeContext } from './button-size'
import { DialogFormFrame, type DialogForm } from './dialog-form'
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from './drawer'
import { ModalLayer } from './modal-layer'

/** What ui/dialog's `useModal` hands its surfaces. */
export interface PhoneSurface {
  open: boolean
  change: (open: boolean) => void
  finalFocus: (closeType: string) => boolean
  attach: (popup: HTMLElement | null) => void
  title: ReactNode
  description?: ReactNode
}

export function PhoneDialog({
  open,
  change,
  finalFocus,
  attach,
  layer,
  title,
  description,
  footer,
  form,
  tall,
  closeLabel,
  className,
  children,
}: PhoneSurface & {
  layer: HTMLElement | null
  footer?: ReactNode
  form?: DialogForm
  /** A long form: a tall sheet (Rules §11). */
  tall: boolean
  closeLabel: string
  className?: string
  children?: ReactNode
}) {
  return (
    <Drawer open={open} onOpenChange={change} showSwipeHandle>
      <DrawerContent
        ref={attach}
        finalFocus={finalFocus}
        data-slot="dialog"
        className={cn(
          tall && 'h-[calc(100dvh-1.5rem)] data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-1.5rem)]',
          className,
        )}
      >
        <ModalLayer.Provider value={layer}>
          <div className="flex shrink-0 items-start gap-3 border-b px-4 pt-1 pb-3">
            <div className="min-w-0 flex-1">
              <DrawerTitle className="text-lg font-semibold">{title}</DrawerTitle>
              {description ? <DrawerDescription className="mt-1">{description}</DrawerDescription> : null}
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={closeLabel}
              onClick={() => {
                change(false)
              }}
              className="-me-2"
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <DialogFormFrame form={form}>
            {children ? <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div> : null}
            {footer ? (
              // The action first (Rules §6): pages pass Cancel, then the action.
              <div
                data-slot="dialog-footer"
                className="flex shrink-0 flex-col-reverse gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              >
                <ButtonSizeContext.Provider value="lg">{footer}</ButtonSizeContext.Provider>
              </div>
            ) : null}
          </DialogFormFrame>
        </ModalLayer.Provider>
      </DrawerContent>
    </Drawer>
  )
}

export function PhoneAlertDialog({
  open,
  change,
  finalFocus,
  attach,
  title,
  description,
  cancel,
  buttons,
}: PhoneSurface & { cancel: RefObject<HTMLButtonElement | null>; buttons: ReactNode }) {
  return (
    // Like Base UI's AlertDialog, a press outside does not dismiss it.
    <Drawer open={open} onOpenChange={change} disablePointerDismissal showSwipeHandle>
      <DrawerContent
        ref={attach}
        role="alertdialog"
        initialFocus={cancel}
        finalFocus={finalFocus}
        data-slot="alert-dialog"
      >
        <div className="px-4 pt-1">
          <DrawerTitle className="text-lg font-semibold">{title}</DrawerTitle>
          <DrawerDescription className="mt-2">{description}</DrawerDescription>
        </div>
        {/* The action first, above Cancel (Rules §6); Cancel still has the focus. */}
        <div className="flex flex-col-reverse gap-2 px-4 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {buttons}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
