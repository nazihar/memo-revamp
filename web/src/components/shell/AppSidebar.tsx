import { Link, useRouterState } from '@tanstack/react-router'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { useTenantBranding } from '@/app/branding'
import { currentEntry, groupLabels, navigationGroups, type Viewer } from '@/app/navigation'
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
 * The application's sidebar (E03 design §3.2): the organisation, then the menu's groups for [viewer], one entry marked
 * as the current page, [badges] at the end of their entries (by entry id: the Inbox's count, E04). In the drawer a link
 * closes it.
 */
export function AppSidebar({ viewer, badges }: { viewer: Viewer; badges?: Partial<Record<string, ReactNode>> }) {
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
                const label = intl.formatMessage(item.label, terms)
                const isCurrent = item === current
                const badge = badges?.[item.id]
                return (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton
                      isActive={isCurrent}
                      tooltip={label}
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
                      <SidebarMenuLabel>{label}</SidebarMenuLabel>
                      {badge != null ? <SidebarMenuBadge className="ms-auto">{badge}</SidebarMenuBadge> : null}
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
