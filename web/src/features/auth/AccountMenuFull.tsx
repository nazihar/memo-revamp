import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { BellRing, CalendarDays, ChevronRight, Languages, LogOut, ShieldCheck, UsersRound } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { logout } from '@/api/generated/sdk.gen'
import type { DeferredMenuProps } from '@/components/shell/DeferredMenu'
import { ENDONYMS, localeMessages } from '@/components/shell/locale-menu'
import { LocaleMenuRadioItems } from '@/components/shell/LocaleMenuItems'
import { themeMessages } from '@/components/shell/theme-menu'
import { ThemeMenuRadioItems } from '@/components/shell/ThemeMenuItems'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTerms } from '@/features/terms/terms'
import { useLocale } from '@/i18n/LocaleProvider'
import { formattingLocale } from '@/i18n/locales'
import { ACCOUNT_TRIGGER_CLASS, accountMessages as messages } from './account-menu'
import { AccountInitial } from './AccountInitial'
import { AccountMenuFace } from './AccountMenuFace'
import { useSession } from './session'

/** The theme choices in the account menu's order (E03 design §5). */
const THEME_ORDER = ['system', 'light', 'dark'] as const

/** The account menu itself, loaded by [AccountMenu] when first wanted, for a signed-in person. */
export default function AccountMenuFull({ defaultOpen }: DeferredMenuProps) {
  const intl = useIntl()
  const terms = useTerms()
  const session = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { locale } = useLocale()
  const themeLabel = useId()
  const user = session.data?.state === 'AUTHENTICATED' ? session.data.user : undefined
  if (!user) return null

  const signOut = async () => {
    await logout({ throwOnError: false })
    queryClient.clear()
    await navigate({ to: '/login' })
  }

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            className={ACCOUNT_TRIGGER_CLASS}
            aria-label={intl.formatMessage(messages.trigger, { name: user.displayName })}
          />
        }
      >
        <AccountMenuFace name={user.displayName} email={user.email} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex items-center gap-2 font-normal">
          <AccountInitial name={user.displayName} size="md" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{user.displayName}</span>
            <span className="truncate text-xs text-muted-foreground">{user.email}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void navigate({ to: '/me/security' })}>
          <ShieldCheck aria-hidden="true" />
          {intl.formatMessage(messages.security)}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate({ to: '/me/committees' })}>
          <UsersRound aria-hidden="true" />
          {intl.formatMessage(messages.forums, terms)}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate({ to: '/me/meetings' })}>
          <CalendarDays aria-hidden="true" />
          {intl.formatMessage(messages.meetings)}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate({ to: '/me/notifications' })}>
          <BellRing aria-hidden="true" />
          {intl.formatMessage(messages.notifications)}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Languages aria-hidden="true" />
            <span className="flex-1">{intl.formatMessage(localeMessages.label)}</span>
            <span lang={formattingLocale(locale)} className="text-xs text-muted-foreground">
              {ENDONYMS[locale]}
            </span>
            <ChevronRight aria-hidden="true" className="text-muted-foreground rtl:rotate-180" />
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <LocaleMenuRadioItems aria-label={intl.formatMessage(localeMessages.label)} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuGroup>
          <DropdownMenuLabel id={themeLabel} className="text-xs font-medium text-muted-foreground">
            {intl.formatMessage(themeMessages.label)}
          </DropdownMenuLabel>
          <ThemeMenuRadioItems aria-labelledby={themeLabel} icons themes={THEME_ORDER} />
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut aria-hidden="true" />
          {intl.formatMessage(messages.signOut)}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
