// The kit's Sidebar (shadcn@4.23.1 add sidebar, style base-nova, Base UI; redesign E03 T1), adapted (E03 research Q1):
// the open state in localStorage, not a cookie; no Ctrl/⌘ B shortcut (bold in the editors); 240 px, 56 px collapsed,
// and below 860 px a drawer through the kit's Sheet; logical sides only; the shell passes every string; the collapsed
// tooltips load only once collapsed. Parts no board uses (rail, input, sub-menus, actions, skeleton, footer,
// separator) are left out: add them from the CLI when a board needs one.
import { mergeProps } from '@base-ui/react/merge-props'
import { useRender } from '@base-ui/react/use-render'
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react'
import { PREFERENCE_KEYS, readPreference, removePreference, writePreference } from '@/lib/preferences'
import { useMediaQuery, SHELL_DRAWER_QUERY } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'

const SidebarTooltip = lazy(() => import('./sidebar-tooltip'))

/** Where the person's choice is kept (E03 research Q5): `collapsed`, or nothing for the full sidebar (lib/preferences). */
export const SIDEBAR_STORAGE_KEY = PREFERENCE_KEYS.sidebar

function readExpanded(): boolean {
  return readPreference(SIDEBAR_STORAGE_KEY) !== 'collapsed'
}

function storeExpanded(expanded: boolean) {
  if (expanded) removePreference(SIDEBAR_STORAGE_KEY)
  else writePreference(SIDEBAR_STORAGE_KEY, 'collapsed')
}

interface SidebarContextProps {
  /** `collapsed` only on wide screens with the sidebar at 56 px; the drawer is always expanded. */
  state: 'expanded' | 'collapsed'
  open: boolean
  setOpen: (open: boolean) => void
  openMobile: boolean
  setOpenMobile: (open: boolean) => void
  /** Below 860 px: the sidebar is a drawer (Rules §5). */
  isMobile: boolean
  toggleSidebar: () => void
}

const SidebarContext = createContext<SidebarContextProps | null>(null)

function useSidebar(): SidebarContextProps {
  const context = useContext(SidebarContext)
  if (!context) throw new Error('useSidebar must be used within a SidebarProvider.')
  return context
}

function SidebarProvider({ className, children, ...props }: ComponentProps<'div'>) {
  const isMobile = useMediaQuery(SHELL_DRAWER_QUERY)
  const [openMobile, setOpenMobile] = useState(false)
  const [open, setOpenState] = useState(readExpanded)
  const setOpen = useCallback((value: boolean) => {
    setOpenState(value)
    storeExpanded(value)
  }, [])
  const toggleSidebar = useCallback(() => {
    if (isMobile) setOpenMobile((current) => !current)
    else setOpen(!open)
  }, [isMobile, open, setOpen])
  const state = open || isMobile ? 'expanded' : 'collapsed'
  const value = useMemo<SidebarContextProps>(
    () => ({ state, open, setOpen, isMobile, openMobile, setOpenMobile, toggleSidebar }),
    [state, open, setOpen, isMobile, openMobile, toggleSidebar],
  )
  return (
    <SidebarContext.Provider value={value}>
      <div data-slot="sidebar-wrapper" className={cn('flex min-h-dvh w-full', className)} {...props}>
        {children}
      </div>
    </SidebarContext.Provider>
  )
}

/**
 * The drawer's Sheet (Base UI's Dialog) loads only where the sidebar is a drawer, below 860 px: wide screens never need
 * it, so it is not in the first page's script (NFR P5). The drawer opens closed, so it is there before it is first used.
 */
const Sheet = lazy(async () => ({ default: (await import('./dialog')).Sheet }))

/**
 * The sidebar: a `nav` landmark named [label]. Wide screens: 240 px on the start side, 56 px when collapsed. Below
 * 860 px: a drawer (the kit's Sheet from the start side) while open, nothing otherwise.
 */
function Sidebar({
  label,
  id,
  className,
  children,
}: {
  label: string
  id?: string
  className?: string
  children: ReactNode
}) {
  const { isMobile, state, openMobile, setOpenMobile } = useSidebar()
  if (isMobile) {
    return (
      <Suspense fallback={null}>
        <Sheet open={openMobile} onOpenChange={setOpenMobile} label={label}>
          <nav
            id={id}
            aria-label={label}
            data-slot="sidebar"
            data-mobile="true"
            className={cn('flex min-h-full flex-col bg-sidebar text-sidebar-foreground', className)}
          >
            {children}
          </nav>
        </Sheet>
      </Suspense>
    )
  }
  return (
    <nav
      id={id}
      aria-label={label}
      data-slot="sidebar"
      data-state={state}
      data-collapsible={state === 'collapsed' ? 'icon' : ''}
      className={cn(
        'group/sidebar sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-hidden border-e bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-linear motion-reduce:transition-none data-[collapsible=icon]:w-14 shell:flex',
        className,
      )}
    >
      {children}
    </nav>
  )
}

function SidebarHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="sidebar-header" className={cn('flex flex-col gap-2 p-2', className)} {...props} />
}

/**
 * The entries' scrolling list. An entry taking focus is scrolled fully into view: Firefox leaves one that is already
 * partly shown where it is, cut off at the bottom of a short drawer (400 % zoom).
 */
function SidebarContent({ className, onFocus, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-content"
      className={cn(
        'flex min-h-0 flex-1 flex-col overflow-auto group-data-[collapsible=icon]/sidebar:overflow-x-hidden',
        className,
      )}
      onFocus={(event) => {
        onFocus?.(event)
        // jsdom has no scrollIntoView.
        if (event.target !== event.currentTarget && 'scrollIntoView' in event.target) {
          event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
      }}
      {...props}
    />
  )
}

function SidebarGroup({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-group"
      className={cn('relative flex w-full min-w-0 flex-col px-2 pt-2', className)}
      {...props}
    />
  )
}

/** A group's label; collapsed, it keeps a little height (so items do not jump) and is read by screen readers only. */
function SidebarGroupLabel({ className, render, children, ...props }: useRender.ComponentProps<'div'>) {
  return useRender({
    defaultTagName: 'div',
    render,
    props: mergeProps<'div'>(
      {
        className: cn(
          'flex h-8 shrink-0 items-center px-2 text-xs font-medium whitespace-nowrap text-muted-foreground transition-[height] duration-200 group-data-[collapsible=icon]/sidebar:h-3 motion-reduce:transition-none',
          className,
        ),
        children: <span className="group-data-[collapsible=icon]/sidebar:sr-only">{children}</span>,
      },
      props,
    ),
  })
}

function SidebarMenu({ className, ...props }: ComponentProps<'ul'>) {
  return <ul data-slot="sidebar-menu" className={cn('flex w-full min-w-0 flex-col gap-0.5', className)} {...props} />
}

function SidebarMenuItem({ className, ...props }: ComponentProps<'li'>) {
  return <li data-slot="sidebar-menu-item" className={cn('group/menu-item relative', className)} {...props} />
}

const menuButtonClasses = cn(
  'flex h-8 w-full min-w-0 items-center gap-2 overflow-hidden rounded-md px-2 text-start text-sm text-sidebar-foreground transition-[width,padding] touch:min-h-11',
  'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-offset-[-2px]',
  'data-active:bg-active data-active:font-medium',
  'group-data-[collapsible=icon]/sidebar:justify-center group-data-[collapsible=icon]/sidebar:px-0',
  '[&>svg]:size-4 [&>svg]:shrink-0',
)

/**
 * An entry: a link (pass `render={<Link … />}`) with an icon and its label. [isActive] marks the current page's entry
 * (`data-active`; the link sets `aria-current` itself). Collapsed, the label is read by screen readers only and
 * [tooltip], the same words, shows on hover and focus.
 */
function SidebarMenuButton({
  render,
  isActive = false,
  tooltip,
  className,
  ...props
}: useRender.ComponentProps<'button'> & { isActive?: boolean; tooltip?: string }) {
  const { state } = useSidebar()
  const button = useRender({
    defaultTagName: 'button',
    render,
    props: mergeProps<'button'>({ className: cn(menuButtonClasses, className) }, props),
    state: { slot: 'sidebar-menu-button', active: isActive },
  }) as ReactElement
  if (!tooltip || state !== 'collapsed') return button
  return (
    <Suspense fallback={button}>
      <SidebarTooltip label={tooltip}>{button}</SidebarTooltip>
    </Suspense>
  )
}

/** The label inside an entry: hidden visually, not from screen readers, when the sidebar is collapsed. */
function SidebarMenuLabel({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="sidebar-menu-label"
      className={cn('min-w-0 flex-1 truncate group-data-[collapsible=icon]/sidebar:sr-only', className)}
      {...props}
    />
  )
}

/**
 * A count on the entry's end (the Inbox, E04), in the kit's Count look (count.tsx); not shown when collapsed. Hidden from screen readers: put the count in
 * words in the entry's label ("Inbox, 8 waiting for you"), which stays when the sidebar collapses.
 */
function SidebarMenuBadge({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="sidebar-menu-badge"
      aria-hidden="true"
      className={cn(
        'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-chip px-1.5 text-xs font-medium text-text-2 tabular-nums group-data-[collapsible=icon]/sidebar:hidden',
        className,
      )}
      {...props}
    />
  )
}

/**
 * The badge's stand-in when the sidebar is collapsed: a 6 px dot on the icon's top end corner, as the bell has (redesign
 * E04 design §5). Hidden from screen readers, like the badge; put it in an entry whose button is `relative`.
 */
function SidebarMenuDot({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="sidebar-menu-dot"
      aria-hidden="true"
      className={cn(
        'absolute start-[calc(50%+0.25rem)] top-1.5 hidden size-1.5 rounded-full bg-destructive touch:top-3 group-data-[collapsible=icon]/sidebar:block',
        className,
      )}
      {...props}
    />
  )
}

/** The column beside the sidebar: the top bar and the page. */
function SidebarInset({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="sidebar-inset" className={cn('flex min-w-0 flex-1 flex-col', className)} {...props} />
}

export {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuDot,
  SidebarMenuItem,
  SidebarMenuLabel,
  SidebarProvider,
  useSidebar,
}
