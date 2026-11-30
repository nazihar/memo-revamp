import type { ComponentProps } from 'react'
import { useIntl } from 'react-intl'
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu'
import { THEMES, useTheme, type Theme } from '@/theme/ThemeProvider'
import { themeIcons, themeMessages } from './theme-menu'

/**
 * System, Light and Dark as a choice of one: in the theme menu ([ThemeMenu], the sign-in frame and the operator bar) and
 * in the account menu (redesign E03 T4), where each shows its icon.
 */
export function ThemeMenuRadioItems({
  icons = false,
  themes = THEMES,
  ...props
}: Omit<ComponentProps<typeof DropdownMenuRadioGroup>, 'value'> & {
  /** Each theme's icon before its name. */
  icons?: boolean
  /** The themes in the order shown (the account menu's: System, Light, Dark). */
  themes?: readonly Theme[]
}) {
  const intl = useIntl()
  const { theme, setTheme } = useTheme()
  return (
    <DropdownMenuRadioGroup
      {...props}
      value={theme}
      onValueChange={(value) => {
        setTheme(value as Theme)
      }}
    >
      {themes.map((t) => {
        const Icon = themeIcons[t]
        return (
          <DropdownMenuRadioItem key={t} value={t}>
            {icons ? <Icon aria-hidden="true" /> : null}
            {intl.formatMessage(themeMessages[t])}
          </DropdownMenuRadioItem>
        )
      })}
    </DropdownMenuRadioGroup>
  )
}
