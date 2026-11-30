import { Languages } from 'lucide-react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useLocale } from '@/i18n/LocaleProvider'
import type { DeferredMenuProps } from './DeferredMenu'
import { ENDONYMS, localeMessages as messages } from './locale-menu'
import { LocaleMenuRadioItems } from './LocaleMenuItems'

/** The language menu itself, loaded by [LocaleMenu] when first wanted. */
export default function LocaleMenuFull({ defaultOpen }: DeferredMenuProps) {
  const intl = useIntl()
  const { locale } = useLocale()
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(messages.trigger, { current: ENDONYMS[locale] })}
          />
        }
      >
        <Languages aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{intl.formatMessage(messages.label)}</DropdownMenuLabel>
        <LocaleMenuRadioItems />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
