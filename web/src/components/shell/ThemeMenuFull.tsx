import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTheme } from '@/theme/ThemeProvider'
import type { DeferredMenuProps } from './DeferredMenu'
import { themeIcons, themeMessages as messages } from './theme-menu'
import { ThemeMenuRadioItems } from './ThemeMenuItems'

/** The theme menu itself, loaded by [ThemeMenu] when first wanted. */
export default function ThemeMenuFull({ defaultOpen }: DeferredMenuProps) {
  const intl = useIntl()
  const { theme } = useTheme()
  const Icon = themeIcons[theme]
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(messages.trigger, { current: intl.formatMessage(messages[theme]) })}
          />
        }
      >
        <Icon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{intl.formatMessage(messages.label)}</DropdownMenuLabel>
        <ThemeMenuRadioItems />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
