import type { ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { useQuery } from '@tanstack/react-query'
import { getBrandingOptions } from '@/api/generated/@tanstack/react-query.gen'
import { BrandingApplier } from '@/features/admin/BrandingApplier'
import { logoUrl } from '@/features/admin/branding'
import { useSession } from './session'
import { LocaleMenu } from '@/components/shell/LocaleMenu'
import { ThemeMenu } from '@/components/shell/ThemeMenu'
import { ToastProvider } from '@/components/ui/toast'
import { PageTitle } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import {
  FormRefusal,
  useFormSubmit,
  type SubmittableForm,
  type Refusal,
  type SubmitAction,
} from '@/components/ui/form-core'

const messages = defineMessages({
  product: { id: 'app.name', defaultMessage: 'Memo & Meetings' },
})

/**
 * The sign-in frame's look (redesign E06 T6, the SignIn boards), with no request of its own: language and theme at the
 * top; on desktop a centred card with [brand] above it, on phones no card (the page on the background, 44 px targets
 * and 16 px fields from the kit's `touch:` sizes); an optional [footer] below. The organisation's pages get it through
 * [AuthLayout]; the operator console passes its own brand and footer (E08 design §3.1).
 */
export function AuthFrame({ brand, footer, children }: { brand: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col bg-background">
        <header className="flex justify-end gap-1 px-4 py-2">
          <LocaleMenu />
          <ThemeMenu />
        </header>
        <main id="main" className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 sm:pt-16">
          <div className="w-full max-w-md">
            <div className="mb-6">{brand}</div>
            <div
              data-slot="auth-card"
              className="text-card-foreground sm:rounded-lg sm:border sm:bg-card sm:p-6 sm:shadow-sm"
            >
              {children}
            </div>
            {footer ? <div className="mt-6 text-sm text-muted-foreground">{footer}</div> : null}
          </div>
        </main>
      </div>
    </ToastProvider>
  )
}

/** A brand block for [AuthFrame]: a logo or a letter tile, a name and a line under it. */
export function AuthBrand({
  logo,
  initial,
  name,
  line,
}: {
  logo?: string
  initial: string
  name: string
  line: string
}) {
  return (
    <div className="flex items-center gap-2.5">
      {logo ? (
        <img src={logo} alt="" className="max-h-10 max-w-40 object-contain" />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-base font-semibold text-accent-foreground"
        >
          {initial}
        </span>
      )}
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-semibold">{name}</span>
        <span className="text-xs text-muted-foreground">{line}</span>
      </div>
    </div>
  )
}

/** The organisation's sign-in frame (E03 design §11): [AuthFrame] with its name and logo (session and branding). */
export function AuthLayout({ children }: { children: ReactNode }) {
  const intl = useIntl()
  const session = useSession()
  const organisation = session.data?.organisation
  const branding = useQuery({ ...getBrandingOptions(), staleTime: 5 * 60_000 })
  const logoVersion = branding.data?.logoVersion
  const product = intl.formatMessage(messages.product)
  return (
    <AuthFrame
      brand={
        <>
          <BrandingApplier />
          <AuthBrand
            {...(logoVersion ? { logo: logoUrl(logoVersion) } : {})}
            initial={(organisation ?? 'M').slice(0, 1)}
            name={organisation ?? product}
            line={product}
          />
        </>
      }
    >
      {children}
    </AuthFrame>
  )
}

/** Heading and lead text of an auth card. */
export function AuthHeading({ title, lead }: { title: ReactNode; lead?: ReactNode }) {
  return (
    <div className="mb-5">
      <PageTitle>{title}</PageTitle>
      {lead ? <p className="mt-1 text-sm text-muted-foreground">{lead}</p> : null}
    </div>
  )
}

/**
 * The sign-in pages' form (owner feedback 2026-12-19: one timing and one place for refusals): the kit's form
 * (`useLightForm` and `useFormSubmit`), so it checks on submit, re-checks as the person types once they have submitted,
 * moves the focus to the first field with an error, and shows a refusal in the kit's "Not done" alert above the
 * button, which is never disabled for a mistake. [after] goes under the button ("Back to sign in", other ways).
 */
export function AuthForm<TValues>({
  form,
  onSubmit,
  submitLabel,
  problemMessage,
  after,
  children,
}: {
  form: SubmittableForm<TValues>
  onSubmit: SubmitAction<TValues>
  submitLabel: string
  problemMessage?: (error: unknown) => Refusal
  after?: ReactNode
  children: ReactNode
}) {
  const { ref, submit, busy, notDone } = useFormSubmit(form, problemMessage)
  return (
    <form
      ref={ref}
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void submit(onSubmit)
      }}
      className="flex flex-col gap-4"
    >
      {children}
      <FormRefusal sentences={notDone} />
      <Button type="submit" size="lg" aria-busy={busy || undefined}>
        {submitLabel}
      </Button>
      {after}
    </form>
  )
}

/**
 * A notice about the page, not a form's refusal (a setup that could not start, an expired link): announced to screen
 * readers. A form's refusal is [AuthForm]'s "Not done" alert.
 */
export function FormAlert({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="mb-4 rounded-md bg-status-danger-bg px-3 py-2 text-sm text-status-danger-fg">
      {children}
    </p>
  )
}
