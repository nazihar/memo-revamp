import { useQuery } from '@tanstack/react-query'
import { Link, useMatches, useNavigate, useRouterState } from '@tanstack/react-router'
import { Bell, BookOpen, House, ListTodo, LogOut, PanelLeft, User, Vote, type LucideIcon } from 'lucide-react'
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import { getMyUnreadCountOptions } from '@/api/generated/@tanstack/react-query.gen'
import { useTenantBranding } from '@/app/branding'
import { usePageTitle } from '@/components/shell/page-title'
import { shellMessages } from '@/components/shell/shell-messages'
import { Button } from '@/components/ui/button'
import { ToastProvider } from '@/components/ui/toast'
import { useToast } from '@/components/ui/toast-context'
import { useSignOut } from '@/features/auth/sign-out'
import { UNREAD_POLL_MS } from '@/features/notifications/NotificationBell'
import { useLiveInterval } from '@/lib/live/live'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { dfm } from './frame-messages'
import { DirectorFrameContext, focusMainHeading, useChooseDirectorMode } from './mode'

/** The five places of the frame (design §6 D1), in the boards' order. */
const PLACES: readonly { to: string; label: MessageDescriptor; icon: LucideIcon }[] = [
  { to: '/', label: dfm.home, icon: House },
  { to: '/director/books', label: dfm.books, icon: BookOpen },
  { to: '/director/votes', label: dfm.votes, icon: Vote },
  { to: '/director/actions', label: dfm.actions, icon: ListTodo },
  { to: '/director/account', label: dfm.account, icon: User },
]

/**
 * Marks the page as in director mode while the frame shows: `html[data-mode="director"]` is the 18 px root from 640 px
 * wide and the kit's touch sizes (index.css), so dialogs and menus, which render outside the frame, grow with it.
 */
function useDirectorScale() {
  useLayoutEffect(() => {
    const html = document.documentElement
    html.dataset.mode = 'director'
    return () => {
      delete html.dataset.mode
    }
  }, [])
}

/** The organisation's logo or first letter, with its name from 640 px (boards D1). */
function Organisation() {
  const intl = useIntl()
  const branding = useTenantBranding()
  const name = branding.name ?? intl.formatMessage(shellMessages.appName)
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      {branding.logoUrl ? (
        <img src={branding.logoUrl} alt="" className="size-8 shrink-0 rounded-lg object-contain" />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary font-semibold text-primary-foreground"
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="truncate text-base font-semibold max-sm:sr-only">{name}</span>
    </span>
  )
}

/** Notifications with its word and count, a link to the Notifications page in the frame (boards D1, question 6). */
function NotificationsLink() {
  const intl = useIntl()
  const interval = useLiveInterval(UNREAD_POLL_MS)
  const unread = useQuery({
    ...getMyUnreadCountOptions(),
    refetchInterval: interval,
    refetchIntervalInBackground: false,
  })
  const count = unread.data?.count ?? 0
  return (
    <Button
      variant="ghost"
      className="aria-[current=page]:bg-accent"
      aria-label={intl.formatMessage(dfm.notificationsName, { count })}
      render={<Link to="/notifications" activeOptions={{ includeSearch: false }} />}
    >
      <Bell aria-hidden="true" />
      {intl.formatMessage(dfm.notifications, { count })}
    </Button>
  )
}

/**
 * Use the full app: saves the choice (`OFF`), and the frame switches without a reload. From a place of the frame, which
 * the full app does not have, it goes to Home.
 */
function useLeaveDirectorMode() {
  const intl = useIntl()
  const toast = useToast()
  const navigate = useNavigate()
  const choose = useChooseDirectorMode()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return {
    pending: choose.isPending,
    leave: () => {
      if (choose.isPending) return
      // Not mutate's own callbacks: they do not run once the switch has unmounted this frame and its button.
      choose.mutateAsync({ body: { choice: 'OFF' } }).then(
        async () => {
          if (pathname.startsWith('/director')) await navigate({ to: '/' })
          focusMainHeading()
        },
        () => {
          toast.show(intl.formatMessage(dfm.switchFailed), 'error')
        },
      )
    },
  }
}

function FullAppButton({ className }: { className?: string }) {
  const intl = useIntl()
  const { leave, pending } = useLeaveDirectorMode()
  return (
    // aria-disabled, not disabled, while it saves: a disabled button would drop the focus before the frame switches.
    <Button variant="outline" className={className} aria-disabled={pending} onClick={leave}>
      <PanelLeft aria-hidden="true" className="rtl:rotate-180" />
      {intl.formatMessage(dfm.fullApp)}
    </Button>
  )
}

function SignOutButton() {
  const intl = useIntl()
  const signOut = useSignOut()
  const [busy, setBusy] = useState(false)
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={() => {
        setBusy(true)
        void signOut().finally(() => {
          setBusy(false)
        })
      }}
    >
      <LogOut aria-hidden="true" className="rtl:rotate-180 max-sm:hidden" />
      {intl.formatMessage(dfm.signOut)}
    </Button>
  )
}

/** The places as labelled links under the top bar; the current one underlined, with `aria-current`. */
function PlacesNav() {
  const intl = useIntl()
  return (
    <nav aria-label={intl.formatMessage(dfm.places)} className="-mb-px flex flex-wrap gap-1">
      {PLACES.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact: to === '/', includeSearch: false }}
          className={cn(
            'inline-flex min-h-11 items-center gap-2 border-b-[3px] border-transparent px-3.5 text-base font-medium whitespace-nowrap text-text-2',
            'hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground',
            'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
          )}
        >
          <Icon aria-hidden="true" className="size-5 shrink-0" />
          {intl.formatMessage(label)}
        </Link>
      ))}
    </nav>
  )
}

/** Phones: the places as a bottom bar of five labelled buttons, full names on two lines where needed (question 5). */
function PlacesBar() {
  const intl = useIntl()
  return (
    <nav
      aria-label={intl.formatMessage(dfm.places)}
      className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t bg-card px-0.5 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
    >
      {PLACES.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact: to === '/', includeSearch: false }}
          className={cn(
            'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-[10px] px-0.5 py-1 text-center text-xs leading-3.5 font-medium text-muted-foreground',
            'aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-foreground',
            'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
          )}
        >
          <Icon aria-hidden="true" className="size-5 shrink-0" />
          <span className="max-w-full">{intl.formatMessage(label)}</span>
        </Link>
      ))}
    </nav>
  )
}

/** Phones: the top bar has no room for Use the full app, so every page ends with it (question 4). */
function FullAppFoot() {
  const intl = useIntl()
  return (
    <div className="mt-8 flex flex-col gap-1.5 border-t pt-3">
      <FullAppButton className="w-full" />
      <p className="text-meta text-muted-foreground">{intl.formatMessage(dfm.fullAppNote)}</p>
    </div>
  )
}

/**
 * The director frame (Phase 5 E08 T3, boards D1): a top bar with the organisation, Notifications with its count, Use
 * the full app and Sign out, all with their words; under it the five places as labelled links. On phones the places
 * are a bottom bar and Use the full app ends the page. One column of reading (760 px at the director scale; wider for
 * the pages that ask, the meeting and its book). No sidebar, no menus, no hidden gestures.
 */
export default function DirectorFrame({ children, notices }: { children: ReactNode; notices?: ReactNode }) {
  const intl = useIntl()
  const phone = usePhone()
  const wide = useMatches({ select: (matches) => matches.at(-1)?.staticData.director === 'wide' })
  useDirectorScale()
  usePageTitle()
  return (
    <ToastProvider>
      <DirectorFrameContext.Provider value={true}>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
        >
          {intl.formatMessage(shellMessages.skipToContent)}
        </a>
        <div data-slot="director-frame" className="flex min-h-dvh flex-col bg-background">
          <header className="sticky top-0 z-10 border-b bg-card">
            <div className="mx-auto max-w-[70rem] px-6 max-sm:px-2">
              <div className="flex items-center gap-x-2 gap-y-2 py-2 sm:flex-wrap sm:gap-x-3">
                <Organisation />
                <NotificationsLink />
                {phone ? null : <FullAppButton />}
                <SignOutButton />
              </div>
              {phone ? null : <PlacesNav />}
            </div>
          </header>
          <main
            id="main"
            tabIndex={-1}
            {...(wide ? {} : { 'data-columns': 'one' })}
            className={cn(
              'mx-auto w-full min-w-0 flex-1 px-6 pt-6 pb-12 focus:outline-none max-sm:px-4 max-sm:pt-4 max-sm:pb-28',
              wide ? 'max-w-[65rem]' : 'max-w-[47.5rem]',
            )}
          >
            {notices}
            {children}
            {phone ? <FullAppFoot /> : null}
          </main>
          {phone ? <PlacesBar /> : null}
        </div>
      </DirectorFrameContext.Provider>
    </ToastProvider>
  )
}

/**
 * A full-app page while director mode is on (boards D1, `DirectorBand`): "This page is part of the full app." with Back
 * to director mode, over the full app's own page at its own size. A page that opts in but was opened in the full app
 * (`?frame=full`, the chair's Open in the full app) goes back to itself in the frame; any other page to Home.
 */
export function DirectorBand() {
  const intl = useIntl()
  const navigate = useNavigate()
  const optsIn = useMatches({ select: (matches) => Boolean(matches.at(-1)?.staticData.director) })
  const location = useRouterState({ select: (s) => s.location })
  const back = () => {
    if (optsIn) {
      const search = new URLSearchParams(location.searchStr)
      search.delete('frame')
      const rest = search.toString()
      void navigate({ href: location.pathname + (rest ? `?${rest}` : '') })
    } else {
      void navigate({ to: '/' })
    }
  }
  return (
    <div
      role="region"
      aria-label={intl.formatMessage(dfm.band)}
      className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-info-border bg-info-bg px-4 py-2.5 text-sm"
    >
      <span className="min-w-0 flex-1">{intl.formatMessage(dfm.band)}</span>
      <Button variant="outline" size="sm" onClick={back}>
        {intl.formatMessage(dfm.backToDirector)}
      </Button>
    </div>
  )
}
