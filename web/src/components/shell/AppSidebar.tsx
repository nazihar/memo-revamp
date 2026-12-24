import { Link, useRouterState } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useIntl } from 'react-intl'
import { useTenantBranding } from '@/app/branding'
import { currentEntry, groupLabels, menuLabel, navigationGroups, type Viewer } from '@/app/navigation'
import { Button } from '@/components/ui/button'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuDot,
  SidebarMenuItem,
  SidebarMenuLabel,
  useSidebar,
} from '@/components/ui/sidebar'
import { useTerms } from '@/features/terms/terms'
import { shellMessages, SIDEBAR_ID } from './shell-messages'

/** The organisation's logo or first letter, its name, and the product under it (a label, not a switcher). */
function TenantIdentity() {
  const intl = useIntl()
  const branding = useTenantBranding()
  const product = intl.formatMessage(shellMessages.appName)
  const name = branding.name ?? product
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 p-2 group-data-[collapsible=icon]/sidebar:justify-center group-data-[collapsible=icon]/sidebar:px-0">
      {branding.logoUrl ? (
        <img src={branding.logoUrl} alt="" className="size-8 shrink-0 rounded-lg object-contain" />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col group-data-[collapsible=icon]/sidebar:sr-only">
        <span className="truncate text-sm leading-[1.125rem] font-semibold">{name}</span>
        {branding.name ? <span className="text-xs text-muted-foreground">{product}</span> : null}
      </span>
    </div>
  )
}

/**
 * A count at the end of a menu entry (Memos' and Actions', redesign E04 design §5): [text] is what shows ("8", "99+"), hidden
 * from screen readers; [name] gives the entry's name with the count in words ("Memos, 8 waiting for you") from its label,
 * read by screen readers and repeated by the collapsed entry's tooltip. Collapsed, the icon has a dot instead.
 */
export interface MenuBadge {
  text: string
  name: (label: string) => string
}

/**
 * The application's sidebar (E03 design §3.2): the organisation, then the menu's groups for [viewer], one entry marked
 * as the current page, [badges] at the end of their entries (by entry id: the Memos count, E04; Actions', feature updates). In the drawer a link
 * closes it.
 */
export function AppSidebar({ viewer, badges }: { viewer: Viewer; badges?: Partial<Record<string, MenuBadge>> }) {
  const intl = useIntl()
  const terms = useTerms()
  const { isMobile, setOpenMobile } = useSidebar()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const groups = navigationGroups(viewer)
  const current = currentEntry(
    groups.flatMap((g) => g.items),
    pathname,
  )
  const close = isMobile
    ? () => {
        setOpenMobile(false)
      }
    : undefined
  return (
    <Sidebar id={SIDEBAR_ID} label={intl.formatMessage(shellMessages.navigation)}>
      <SidebarHeader className="flex-row items-center">
        <TenantIdentity />
        {isMobile ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={intl.formatMessage(shellMessages.closeNavigation)}
            onClick={close}
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </SidebarHeader>
      <SidebarContent className="pb-4">
        {groups.map(({ group, items }) => (
          <SidebarGroup key={group}>
            <SidebarGroupLabel render={<h2 />}>{intl.formatMessage(groupLabels[group])}</SidebarGroupLabel>
            <SidebarMenu>
              {items.map((item) => {
                const label = intl.formatMessage(menuLabel(item), terms)
                const isCurrent = item === current
                const badge = badges?.[item.id]
                // With a badge, the entry's name has the count in words; the label's words stay what shows.
                const name = badge ? badge.name(label) : label
                return (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton
                      isActive={isCurrent}
                      tooltip={name}
                      className={badge ? 'relative' : undefined}
                      render={
                        <Link
                          to={item.to}
                          activeOptions={{ exact: true }}
                          aria-current={isCurrent ? 'page' : undefined}
                          onClick={close}
                        />
                      }
                    >
                      <item.icon aria-hidden="true" />
                      {badge ? (
                        <>
                          <SidebarMenuDot />
                          <SidebarMenuLabel>
                            <span aria-hidden="true">{label}</span>
                            <span className="sr-only">{name}</span>
                          </SidebarMenuLabel>
                          <SidebarMenuBadge className="ms-auto">{badge.text}</SidebarMenuBadge>
                        </>
                      ) : (
                        <SidebarMenuLabel>{label}</SidebarMenuLabel>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  )
}
