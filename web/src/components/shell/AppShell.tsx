import { useMatches } from '@tanstack/react-router'
import { Menu, PanelLeft } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import { ANONYMOUS, type Viewer } from '@/app/navigation'
import { BackLink } from '@/components/page/BackLink'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider, useSidebar } from '@/components/ui/sidebar'
import { ToastProvider } from '@/components/ui/toast'
import { useTerms } from '@/features/terms/terms'
import { AppSidebar, type MenuBadge } from './AppSidebar'
import { shellMessages, SIDEBAR_ID } from './shell-messages'

const messages = shellMessages

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** The page's name: the tab's title ("{page} · Memo & Meetings"), with the organisation's terms (E03 design §3.4). */
    crumb?: MessageDescriptor
    /** A deeper page's way back, shown above its title as "Back to {label}" (Rules §5); leave it out when the page has its own. */
    back?: { to: string; label: MessageDescriptor }
    /**
     * The page takes the whole window: no sidebar and no top bar, the page brings its own bar (the document and minutes
     * editors, the `Document` and `MinutesEdit` boards). The skip link, the notices and `main` stay.
     */
    fullWindow?: boolean
  }
}

/** The tab's title from the deepest route that names its page. */
function usePageTitle() {
  const intl = useIntl()
  const terms = useTerms()
  const crumb = useMatches({
    select: (matches) => matches.findLast((m) => m.staticData.crumb !== undefined)?.staticData.crumb,
  })
  const app = intl.formatMessage(shellMessages.appName)
  const title = crumb ? intl.formatMessage(messages.title, { page: intl.formatMessage(crumb, terms), app }) : app
  useEffect(() => {
    document.title = title
  }, [title])
}

/** "Back to …" for the deepest route that declares one. */
function RouteBackLink() {
  const intl = useIntl()
  const terms = useTerms()
  const back = useMatches({
    select: (matches) => matches.findLast((m) => m.staticData.back !== undefined)?.staticData.back,
  })
  if (!back) return null
  return (
    <BackLink to={back.to}>
      {intl.formatMessage(messages.back, { page: intl.formatMessage(back.label, terms) })}
    </BackLink>
  )
}

/**
 * The first button of the top bar: on wide screens it collapses or expands the sidebar (the choice is remembered); below
 * 860 px it opens the drawer.
 */
function NavigationToggle() {
  const intl = useIntl()
  const { isMobile, state, openMobile, toggleSidebar } = useSidebar()
  if (isMobile) {
    return (
      <Button
        variant="ghost"
        size="icon"
        aria-label={intl.formatMessage(messages.openNavigation)}
        aria-haspopup="dialog"
        aria-expanded={openMobile}
        onClick={toggleSidebar}
      >
        <Menu aria-hidden="true" />
      </Button>
    )
  }
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={intl.formatMessage(messages.toggleNavigation)}
      aria-expanded={state === 'expanded'}
      aria-controls={SIDEBAR_ID}
      onClick={toggleSidebar}
    >
      <PanelLeft aria-hidden="true" className="rtl:rotate-180" />
    </Button>
  )
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-chip" />
}

/**
 * The application frame (E03 design §3): the sidebar on the start side (240 px, 56 collapsed, a drawer below 860 px),
 * the 48 px top bar, and the page in `main`. The top bar's parts come from the route (`routes/_shell.tsx`), so each
 * changes on its own. Logical properties only, so it mirrors in right-to-left languages.
 */
export function AppShell({
  children,
  viewer = ANONYMOUS,
  search,
  menus,
  notifications,
  account,
  notices,
  badges,
}: {
  children: ReactNode
  /** Which menu entries to show (the server enforces access regardless). */
  viewer?: Viewer
  /** The search button (signed in): 280 px, filling the bar below 860 px. */
  search?: ReactNode
  /** Menus before the bell: language and theme, until the account menu takes them (E03 T4), and for anonymous visitors. */
  menus?: ReactNode
  /** The bell (signed in). */
  notifications?: ReactNode
  /** The account menu, or "Sign in" for anonymous visitors. */
  account?: ReactNode
  /** Bars above the page, such as the offline notice (E03 T6). */
  notices?: ReactNode
  /** Counts at the end of menu entries, by entry id: the Inbox's (E04, NOTES 1), in words in the link's name. */
  badges?: Partial<Record<string, MenuBadge>>
}) {
  const intl = useIntl()
  usePageTitle()
  const fullWindow = useMatches({ select: (matches) => matches.some((m) => m.staticData.fullWindow === true) })
  const skip = (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
    >
      {intl.formatMessage(messages.skipToContent)}
    </a>
  )
  if (fullWindow) {
    // Scrolls up and down only when the window is too short for the page's own minimum (400 % zoom).
    return (
      <ToastProvider>
        {skip}
        <main id="main" tabIndex={-1} className="flex h-dvh flex-col overflow-y-auto bg-background focus:outline-none">
          {notices}
          {children}
        </main>
      </ToastProvider>
    )
  }
  return (
    <ToastProvider>
      <SidebarProvider className="bg-background">
        {skip}
        <AppSidebar viewer={viewer} badges={badges} />
        <SidebarInset>
          <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4 max-sm:px-2">
            <NavigationToggle />
            <Divider />
            {search ? <div className="min-w-0 flex-1 shell:max-w-70">{search}</div> : null}
            <div className="ms-auto flex shrink-0 items-center gap-1">
              {menus}
              {notifications}
              {account ? (
                <>
                  {notifications ? <Divider /> : null}
                  {account}
                </>
              ) : null}
            </div>
          </header>
          <main id="main" tabIndex={-1} className="flex-1 px-4 pt-5 pb-8 focus:outline-none sm:px-6">
            {notices}
            <RouteBackLink />
            {children}
          </main>
        </SidebarInset>
      </SidebarProvider>
    </ToastProvider>
  )
}
