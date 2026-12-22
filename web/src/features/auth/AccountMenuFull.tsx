import { useNavigate } from '@tanstack/react-router'
import { BellRing, ChevronRight, Languages, LogOut, Maximize2, ShieldCheck } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import type { DeferredMenuProps } from '@/components/shell/DeferredMenu'
import { ENDONYMS, localeMessages } from '@/components/shell/locale-menu'
import { LocaleMenuRadioItems } from '@/components/shell/LocaleMenuItems'
import { ThemeMenuSegments } from '@/components/shell/ThemeMenuItems'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useLocale } from '@/i18n/LocaleProvider'
import { formattingLocale } from '@/i18n/locales'
import { ACCOUNT_TRIGGER_CLASS, accountMessages as messages } from './account-menu'
import { Initials } from '@/components/ui/initials'
import { AccountMenuFace } from './AccountMenuFace'
import { useSession } from './session'
import { useSignOut } from './sign-out'
import { dfm } from '@/features/director/frame-messages'
import { focusMainHeading, useChooseDirectorMode, useDirectorMode, useRouteOptsIn } from '@/features/director/mode'
import { useToast } from '@/components/ui/toast-context'

/** The theme choices in the account menu's order (E03 design §5). */
const THEME_ORDER = ['system', 'light', 'dark'] as const

/** The account menu itself, loaded by [AccountMenu] when first wanted, for a signed-in person. */
export default function AccountMenuFull({ defaultOpen }: DeferredMenuProps) {
  const intl = useIntl()
  const session = useSession()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const toast = useToast()
  const director = useDirectorMode()
  const choose = useChooseDirectorMode()
  const optsIn = useRouteOptsIn()
  const { locale } = useLocale()
  const themeLabel = useId()
  const user = session.data?.state === 'AUTHENTICATED' ? session.data.user : undefined
  if (!user) return null

  // Director mode (Phase 5 E08 T3): offered to someone with a seat who is not in it now; the frame switches at once, on
  // Home when this page has no place in it.
  const switchToDirector = () => {
    // Not mutate's own callbacks: they do not run once the switch has unmounted the full frame and this menu.
    choose.mutateAsync({ body: { choice: 'ON' } }).then(
      async () => {
        if (!optsIn) await navigate({ to: '/' })
        focusMainHeading()
      },
      () => {
        toast.show(intl.formatMessage(dfm.switchFailed), 'error')
      },
    )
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
          <Initials name={user.displayName} size="md" />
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
        <DropdownMenuItem onSelect={() => void navigate({ to: '/me/notifications' })}>
          <BellRing aria-hidden="true" />
          {intl.formatMessage(messages.notifications)}
        </DropdownMenuItem>
        {director.data?.available && !director.data.on ? (
          <DropdownMenuItem onSelect={switchToDirector}>
            <Maximize2 aria-hidden="true" />
            {intl.formatMessage(dfm.useDirector)}
          </DropdownMenuItem>
        ) : null}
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
        <ThemeMenuSegments labelId={themeLabel} themes={THEME_ORDER} />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut aria-hidden="true" />
          {intl.formatMessage(messages.signOut)}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
