import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { Check, LogOut } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import { platformLogout } from '@/api/generated/sdk.gen'
import type { PlatformOperator } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { LocaleMenu } from '@/components/shell/LocaleMenu'
import { ENDONYMS, localeMessages } from '@/components/shell/locale-menu'
import { OfflineBar } from '@/components/shell/OfflineBar'
import { shellMessages } from '@/components/shell/shell-messages'
import { SignedOutDialog } from '@/components/shell/SignedOutDialog'
import { ThemeMenu } from '@/components/shell/ThemeMenu'
import { themeIcons, themeMessages } from '@/components/shell/theme-menu'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { ToastProvider } from '@/components/ui/toast'
import { AuthBrand, AuthFrame } from '@/features/auth/AuthLayout'
import { StepUpProvider } from '@/features/auth/StepUpProvider'
import { useLocale } from '@/i18n/LocaleProvider'
import { availableLocales, directionOf } from '@/i18n/locales'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { THEMES, useTheme } from '@/theme/ThemeProvider'
import { pm, pmv } from './platform-messages'
import { refreshPlatformSession, usePlatformSession } from './platform-session'
import { sm, smv } from './signin-messages'
import { EXAMPLE_SLUG, hostFor } from './tenants-messages'

type Section = 'tenants' | 'audit' | 'status'

const SECTIONS: {
  section: Section
  to: '/platform' | '/platform/audit' | '/platform/status'
  label: MessageDescriptor
}[] = [
  { section: 'tenants', to: '/platform', label: pm.navTenants },
  { section: 'audit', to: '/platform/audit', label: pm.navAudit },
  { section: 'status', to: '/platform/status', label: pm.navStatus },
]

/** The console's page for [pathname]: Platform audit and Status under their addresses, Organisations for the rest. */
function sectionOf(pathname: string): Section {
  const under = (address: string) => pathname === address || pathname.startsWith(`${address}/`)
  if (under('/platform/audit')) return 'audit'
  if (under('/platform/status')) return 'status'
  return 'tenants'
}

/** The product tile and "Memo & Meetings · Platform administration"; on phones in two lines. */
function BarTitle({ phone }: { phone: boolean }) {
  const intl = useIntl()
  const app = intl.formatMessage(shellMessages.appName)
  const consoleName = intl.formatMessage(pm.console)
  return (
    <span className={cn('flex min-w-0 items-center gap-2.5', phone && 'flex-1')}>
      <span
        aria-hidden="true"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-(--bar-fg) text-sm font-bold text-(--bar-bg)"
      >
        {app.charAt(0)}
      </span>
      {phone ? (
        <span className="flex min-w-0 flex-col">
          <span className="text-xs text-(--bar-muted)">{app}</span>
          <span className="leading-[1.125rem] font-semibold">{consoleName}</span>
        </span>
      ) : (
        <>
          <span className="font-semibold whitespace-nowrap">{app}</span>
          <span aria-hidden="true" className="h-4 w-px shrink-0 bg-(--bar-line)" />
          <span className="font-medium whitespace-nowrap text-(--bar-muted)">{consoleName}</span>
        </>
      )}
    </span>
  )
}

/**
 * Organisations, Platform audit and Status as the bar's links: 56 px within the bar, in a 44 px row of their own below
 * 1024 px.
 */
function BarLinks({ current }: { current: Section }) {
  const intl = useIntl()
  return (
    <nav
      aria-label={intl.formatMessage(pm.console)}
      className="order-last flex basis-full gap-5 border-t border-(--bar-line) max-lg:-mx-6 max-lg:px-5 lg:order-none lg:basis-auto lg:self-stretch lg:border-t-0"
    >
      {SECTIONS.map(({ section, to, label }) => (
        <Link
          key={section}
          to={to}
          // The section decides (sectionOf); left fuzzy, the router marked Organisations ('/platform') on every page.
          activeOptions={{ exact: true, includeSearch: false }}
          aria-current={current === section ? 'page' : undefined}
          className={cn(
            'inline-flex h-11 items-center border-b-2 px-1 text-sm font-medium whitespace-nowrap lg:h-14',
            'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--bar-ring)',
            current === section
              ? 'border-(--bar-fg) text-(--bar-fg)'
              : 'border-transparent text-(--bar-muted) hover:text-(--bar-fg)',
          )}
        >
          {intl.formatMessage(label)}
        </Link>
      ))}
    </nav>
  )
}

/** Phones: the pages, then language and theme, in the "⋯" sheet (ResponsiveMenu); the current choice is ticked. */
function PhoneMenu({ current }: { current: Section }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const { locale, setLocale } = useLocale()
  const { theme, setTheme } = useTheme()
  const ticked = (on: boolean) =>
    on ? (
      <>
        <Check aria-hidden="true" className="ms-auto" />
        <span className="sr-only">{intl.formatMessage(pm.menuCurrent)}</span>
      </>
    ) : null
  const heading = (text: string) => <p className="px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground">{text}</p>
  return (
    <ResponsiveMenu label={intl.formatMessage(pm.menu)} size="icon">
      {SECTIONS.map(({ section, to, label }) => (
        <ResponsiveMenuItem
          key={section}
          onSelect={() => {
            void navigate({ to })
          }}
        >
          {intl.formatMessage(label)}
          {ticked(current === section)}
        </ResponsiveMenuItem>
      ))}
      <ResponsiveMenuSeparator />
      {heading(intl.formatMessage(localeMessages.label))}
      {availableLocales().map((l) => (
        <ResponsiveMenuItem
          key={l}
          onSelect={() => {
            setLocale(l)
          }}
        >
          {/* The long pseudo-locale (xx-LS, development builds) is English stretched, not a language tag. */}
          <span lang={l.startsWith('xx-') ? 'en' : l} dir={directionOf(l)}>
            {ENDONYMS[l]}
          </span>
          {ticked(locale === l)}
        </ResponsiveMenuItem>
      ))}
      <ResponsiveMenuSeparator />
      {heading(intl.formatMessage(themeMessages.label))}
      {THEMES.map((t) => {
        const Icon = themeIcons[t]
        return (
          <ResponsiveMenuItem
            key={t}
            onSelect={() => {
              setTheme(t)
            }}
          >
            <Icon aria-hidden="true" />
            {intl.formatMessage(themeMessages[t])}
            {ticked(theme === t)}
          </ResponsiveMenuItem>
        )
      })}
    </ResponsiveMenu>
  )
}

/** The operator's name and email beside Sign out, from 1024 px (from the platform session). */
function OperatorName({ operator }: { operator: PlatformOperator }) {
  const intl = useIntl()
  return (
    <span className="hidden min-w-0 flex-col items-end lg:flex">
      <span className="max-w-56 truncate text-[0.8125rem] font-medium">{operator.displayName}</span>
      <span className="max-w-56 truncate text-[0.6875rem] text-(--bar-muted)">
        {intl.formatMessage(pmv.operatorLine, { email: operator.email })}
      </span>
    </span>
  )
}

/**
 * The operator console's own frame (Rules §10, redesign E03 T7): a bar that stays dark in both themes (`--bar-*`,
 * tokens.css) and always says "Memo & Meetings · Platform administration", its three pages, the operator's name and
 * email, Sign out, language and theme. On phones the pages, language and theme go in the "⋯" sheet. Pages are full
 * width. No tenant navigation and no tenant session: everything here talks to the platform API on the console's host.
 */
export function PlatformFrame({ children }: { children: ReactNode }) {
  const intl = useIntl()
  const session = usePlatformSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const phone = usePhone()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const signedIn = session.data?.state === 'AUTHENTICATED'
  const operator = signedIn ? (session.data?.operator ?? undefined) : undefined
  const notServed = isProblem(session.error) && session.error.status === 404
  const current = sectionOf(pathname)
  const signOut = async () => {
    await platformLogout({ throwOnError: true })
    await refreshPlatformSession(queryClient)
    await navigate({ to: '/platform/login' })
  }
  return (
    <ToastProvider>
      <StepUpProvider platform>
        <div className="flex min-h-dvh flex-col bg-background">
          {/* As the app shell's (E10 T2): past the bar's six stops to the page. */}
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
          >
            {intl.formatMessage(shellMessages.skipToContent)}
          </a>
          <header className="platform-bar shrink-0 border-b border-(--bar-line) bg-(--bar-bg) text-(--bar-fg)">
            <div
              className={cn(
                'flex flex-wrap items-center',
                phone ? 'min-h-13 gap-x-2.5 ps-4 pe-1' : 'min-h-14 gap-x-7 px-6',
              )}
            >
              <BarTitle phone={phone} />
              {signedIn && !phone ? <BarLinks current={current} /> : null}
              <span className={cn('ms-auto flex items-center', !phone && 'gap-3 max-lg:py-2.5')}>
                {operator ? <OperatorName operator={operator} /> : null}
                {signedIn && phone ? (
                  <PhoneMenu current={current} />
                ) : (
                  <span className="flex items-center gap-1">
                    <LocaleMenu />
                    <ThemeMenu />
                  </span>
                )}
                {signedIn && phone ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={intl.formatMessage(pmv.signOutNamed, { name: operator?.displayName ?? '' })}
                    onClick={() => void signOut()}
                  >
                    <LogOut aria-hidden="true" className="rtl:rotate-180" />
                  </Button>
                ) : null}
                {signedIn && !phone ? (
                  <Button variant="outline" onClick={() => void signOut()}>
                    <LogOut aria-hidden="true" className="rtl:rotate-180" />
                    {intl.formatMessage(pm.signOut)}
                  </Button>
                ) : null}
              </span>
            </div>
          </header>
          <main id="main" tabIndex={-1} className="w-full flex-1 px-4 pt-5 pb-8 focus:outline-none sm:px-6">
            <OfflineBar />
            {notServed ? <p>{intl.formatMessage(pm.notServed)}</p> : children}
          </main>
          <SignedOutDialog />
        </div>
      </StepUpProvider>
    </ToastProvider>
  )
}

/**
 * The console's sign-in and link pages (redesign E08 T1, design §3.1): the organisation's sign-in frame (E06's
 * [AuthFrame], which reads nothing) with the console's brand ("M", "Memo & Meetings", "Platform administration") and
 * its footer, whose example is the configured address with `your-organisation` in it, never a real organisation's
 * (E08-D1). It asks only the platform API, for the session; on a host that does not serve the console it says so.
 */
export function PlatformAuthFrame({ children }: { children: ReactNode }) {
  const intl = useIntl()
  const session = usePlatformSession()
  const notServed = isProblem(session.error) && session.error.status === 404
  const template = session.data?.tenantAddress
  const app = intl.formatMessage(shellMessages.appName)
  return (
    <AuthFrame
      brand={<AuthBrand initial={app.charAt(0)} name={app} line={intl.formatMessage(pm.console)} />}
      footer={
        <p data-testid="platform-signin-footer">
          {intl.formatMessage(sm.footer)}
          {template ? (
            <>
              {' '}
              {intl.formatMessage(smv.footerExample, {
                example: hostFor(template, EXAMPLE_SLUG),
              })}
            </>
          ) : null}
        </p>
      }
    >
      {notServed ? <p>{intl.formatMessage(pm.notServed)}</p> : children}
    </AuthFrame>
  )
}
