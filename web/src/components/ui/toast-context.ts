import { createContext, useContext } from 'react'

/** A button in a toast: a next step the message offers ("Open next task"), never the only way to it. */
export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastApi {
  show: (message: string, tone?: 'success' | 'error', actions?: readonly ToastAction[]) => void
}

export const ToastContext = createContext<ToastApi | null>(null)

export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast must be used inside <ToastProvider>')
  return api
}
