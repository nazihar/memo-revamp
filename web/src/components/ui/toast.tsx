// From the shadcn CLI (shadcn@4.23.1 add toast, style base-nova, Base UI); ours to edit (ADR-0071, redesign E02 T2).
// Base UI's Toast behind the `useToast()` our pages call (toast-context.ts), so they did not change. The toasts sit in
// one polite live region (`aria-live="polite"`, named "Messages" from our catalogue) that Base UI keeps readable while a
// modal hides the rest of the page, so a confirmation shown as a dialog closes is still heard. Two roles differ from
// Base UI's: the region is a `status` (as our toasts' region always was) rather than a landmark `region`, and each toast
// is a labelled `group` rather than a non-modal `dialog`, so "no dialog is open" stays true once a dialog has closed
// with a toast. F6 still moves focus to the toasts (Base UI's own key).
import { Toast as ToastPrimitive } from '@base-ui/react/toast'
import { CircleCheck, CircleX, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { ToastContext, type ToastApi } from './toast-context'

const DISPLAY_MS = 6_000

type Tone = 'success' | 'error'

function ToastList() {
  const intl = useIntl()
  const { toasts } = ToastPrimitive.useToastManager()
  return toasts.map((toast) => {
    const error = toast.type === 'error'
    const Icon = error ? CircleX : CircleCheck
    return (
      <ToastPrimitive.Root
        key={toast.id}
        toast={toast}
        role="group"
        data-slot="toast"
        data-tone={error ? 'error' : 'success'}
        className={cn(
          'group/toast pointer-events-auto absolute end-0 bottom-0 z-[calc(1000-var(--toast-index))] w-full origin-bottom rounded-md border bg-card text-card-foreground shadow-lg will-change-transform select-none',
          '[--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--toast-offset-y)*-1+calc(var(--toast-index)*var(--gap)*-1)+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]',
          'h-(--height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--peek))-(var(--shrink)*var(--height))))_scale(var(--scale))] [transition:transform_500ms_cubic-bezier(0.22,1,0.36,1),opacity_500ms,height_150ms]',
          "after:absolute after:top-full after:start-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
          'data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]',
          'data-limited:opacity-0 data-starting-style:[transform:translateY(150%)]',
          '[&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:[transform:translateY(150%)]',
          'data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]',
          'data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]',
          'data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]',
          'data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]',
        )}
      >
        <ToastPrimitive.Content className="flex h-full items-center gap-2 overflow-hidden py-3 ps-4 pe-2 transition-opacity duration-250 data-behind:opacity-0 data-expanded:opacity-100">
          <Icon
            aria-hidden="true"
            className={cn('size-4 shrink-0', error ? 'text-status-danger-fg' : 'text-status-ok-fg')}
          />
          <ToastPrimitive.Title className="min-w-0 flex-1 text-sm text-foreground" />
          {/* Base UI hides it from assistive technology until the toasts are reached (F6) or it has focus. */}
          <ToastPrimitive.Close
            aria-label={intl.formatMessage({ id: 'toast.close', defaultMessage: 'Close the message' })}
            render={<Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground" />}
          >
            <X aria-hidden="true" />
          </ToastPrimitive.Close>
        </ToastPrimitive.Content>
      </ToastPrimitive.Root>
    )
  })
}

/**
 * Short confirmations ("Saved."), six seconds each, never the only place an error is reported (forms show errors on
 * their fields and refusals inside the dialog, Rules §6).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const intl = useIntl()
  const [manager] = useState(() => ToastPrimitive.createToastManager())
  const api = useMemo<ToastApi>(
    () => ({
      show: (message: string, tone: Tone = 'success') => {
        manager.add({ title: message, type: tone })
      },
    }),
    [manager],
  )
  return (
    <ToastPrimitive.Provider toastManager={manager} timeout={DISPLAY_MS} limit={3}>
      <ToastContext.Provider value={api}>{children}</ToastContext.Provider>
      <ToastPrimitive.Portal>
        {/* Base UI names the live region "Notifications" in English; ours comes from the catalogue. */}
        <ToastPrimitive.Viewport
          role="status"
          data-slot="toast-viewport"
          aria-label={intl.formatMessage({ id: 'toast.region', defaultMessage: 'Messages' })}
          className="pointer-events-none fixed inset-x-4 bottom-4 z-50 mx-auto w-auto max-w-sm outline-none sm:start-auto sm:end-4 sm:mx-0 sm:w-full"
        >
          <ToastList />
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Portal>
    </ToastPrimitive.Provider>
  )
}
