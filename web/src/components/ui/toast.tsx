// From the shadcn CLI (shadcn@4.23.1 add toast, style base-nova, Base UI); ours to edit (ADR-0071, redesign E02 T2).
// Base UI's Toast behind the `useToast()` our pages call (toast-context.ts), so they did not change. The toasts sit in
// one polite live region (`aria-live="polite"`, named "Messages" from our catalogue) that Base UI keeps readable while a
// modal hides the rest of the page, so a confirmation shown as a dialog closes is still heard. Two roles differ from
// Base UI's: the region is a `status` (as our toasts' region always was) rather than a landmark `region`, and each toast
// is a labelled `group` rather than a non-modal `dialog`, so "no dialog is open" stays true once a dialog has closed
// with a toast (Base UI's `aria-modal`, which a group may not carry, is left off). F6 still moves focus to the toasts
// (Base UI's own key). There is no close button, as before: Base UI hides it from assistive technology while leaving it
// in the tab order (axe: aria-hidden-focus), and a confirmation goes by itself after six seconds. A toast may offer
// buttons for a next step (redesign E05 T13: "Open next task", "Back to Inbox"); it then stays twelve seconds, Base UI
// holds it while it is pointed at or focused (F6), and each button closes it. Nothing is reachable only from a toast.
import { Toast as ToastPrimitive } from '@base-ui/react/toast'
import { CircleCheck, CircleX } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { Button } from './button'
import { ToastContext, type ToastAction, type ToastApi } from './toast-context'

const DISPLAY_MS = 6_000
/** A toast with buttons stays longer, so there is time to reach them. */
const ACTION_MS = 12_000

type Tone = 'success' | 'error'

interface ToastData {
  actions?: readonly ToastAction[]
}

function ToastList() {
  const { toasts, close } = ToastPrimitive.useToastManager<ToastData>()
  return toasts.map((toast) => {
    const error = toast.type === 'error'
    const Icon = error ? CircleX : CircleCheck
    const actions = toast.data?.actions ?? []
    return (
      <ToastPrimitive.Root
        key={toast.id}
        toast={toast}
        role="group"
        render={(props) => {
          const own: Record<string, unknown> = { ...props }
          delete own['aria-modal']
          return <div {...own} />
        }}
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
        <ToastPrimitive.Content className="flex h-full flex-wrap items-center gap-2 overflow-hidden px-4 py-3 transition-opacity duration-250 data-behind:opacity-0 data-expanded:opacity-100">
          <Icon
            aria-hidden="true"
            className={cn('size-4 shrink-0', error ? 'text-status-danger-fg' : 'text-status-ok-fg')}
          />
          {/* A line of text, not a heading (Base UI renders an h2): a toast must not add to the page outline. */}
          <ToastPrimitive.Title render={<p />} className="min-w-0 flex-1 text-sm text-foreground" />
          {actions.length > 0 ? (
            <div className="flex w-full flex-wrap justify-end gap-2">
              {actions.map((action) => (
                <Button
                  key={action.label}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    close(toast.id)
                    action.onClick()
                  }}
                >
                  {action.label}
                </Button>
              ))}
            </div>
          ) : null}
        </ToastPrimitive.Content>
      </ToastPrimitive.Root>
    )
  })
}

/**
 * Short confirmations ("Saved."), six seconds each (twelve with buttons), never the only place an error is reported
 * (forms show errors on their fields and refusals inside the dialog, Rules §6).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const intl = useIntl()
  const [manager] = useState(() => ToastPrimitive.createToastManager<ToastData>())
  const api = useMemo<ToastApi>(
    () => ({
      show: (message: string, tone: Tone = 'success', actions?: readonly ToastAction[]) => {
        manager.add(
          actions?.length
            ? { title: message, type: tone, data: { actions }, timeout: ACTION_MS }
            : { title: message, type: tone },
        )
      },
    }),
    [manager],
  )
  return (
    <ToastPrimitive.Provider toastManager={manager} timeout={DISPLAY_MS} limit={3}>
      <ToastContext.Provider value={api}>{children}</ToastContext.Provider>
      <ToastPrimitive.Portal>
        {/* Base UI names the live region "Notifications" in English; ours comes from the catalogue. It is as tall as the
            front toast (the toasts are stacked absolutely inside it), so the region is visible while one shows. It sits
            above a sticky action bar (`--toast-lift`, set by the versioned editor's bar) so it never covers its buttons. */}
        <ToastPrimitive.Viewport
          role="status"
          data-slot="toast-viewport"
          aria-label={intl.formatMessage({ id: 'toast.region', defaultMessage: 'Messages' })}
          className="pointer-events-none fixed inset-x-4 bottom-[calc(1rem+var(--toast-lift,0px))] z-50 mx-auto h-(--toast-frontmost-height,0px) w-auto max-w-sm outline-none sm:start-auto sm:end-4 sm:mx-0 sm:w-full"
        >
          <ToastList />
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Portal>
    </ToastPrimitive.Provider>
  )
}
