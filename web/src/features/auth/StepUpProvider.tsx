import { lazy, Suspense, useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { useMe } from './session'
import { StepUpContext, type StepUpApi } from './step-up-context'

// The provider wraps every page, so the dialog (the kit's FormDialog on TanStack Form, and the code boxes) loads when a
// step-up is first asked for, not with the first page (redesign E02 T3 and T6a, design §6).
const StepUpDialog = lazy(() => import('./StepUpDialog'))

/**
 * Provides [useWithStepUp] and renders the confirmation dialog (ADR-0024) while one is asked for. On the operator
 * console ([platform]) the operator always confirms with a TOTP code (ADR-0031).
 */
export function StepUpProvider({ children, platform = false }: { children: ReactNode; platform?: boolean }) {
  const [open, setOpen] = useState(false)
  const resolver = useRef<((ok: boolean) => void) | null>(null)
  const me = useMe(open && !platform)
  const withCode = platform || (me.data?.mfaEnrolled ?? true)

  const finish = useCallback((ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setOpen(false)
  }, [])

  const api = useMemo<StepUpApi>(
    () => ({
      request: () =>
        new Promise<boolean>((resolve) => {
          resolver.current = resolve
          setOpen(true)
        }),
    }),
    [],
  )

  return (
    <StepUpContext.Provider value={api}>
      {children}
      {open ? (
        <Suspense fallback={null}>
          {/* Keyed by the way to confirm: the person's two-step state can arrive after the dialog opened. */}
          <StepUpDialog key={withCode ? 'code' : 'password'} platform={platform} withCode={withCode} onDone={finish} />
        </Suspense>
      ) : null}
    </StepUpContext.Provider>
  )
}
