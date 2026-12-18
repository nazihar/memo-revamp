import type { ComponentProps } from 'react'
import { useIntl } from 'react-intl'
import { Moon } from 'lucide-react'
import { DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuRadioSegment } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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

/**
 * The account menu's theme (the `Main` board, 2026-12-15): one row, "Theme" with System, Light and Dark as a small
 * segmented switch of icons, each named, its name also in a tooltip.
 */
export function ThemeMenuSegments({ labelId, themes = THEMES }: { labelId: string; themes?: readonly Theme[] }) {
  const intl = useIntl()
  const { theme, setTheme } = useTheme()
  return (
    <div className="flex h-9 items-center justify-between gap-2 ps-2 pe-1 text-sm">
      <span id={labelId} className="flex items-center gap-2">
        <Moon aria-hidden="true" className="size-4 text-muted-foreground" />
        {intl.formatMessage(themeMessages.label)}
      </span>
      <DropdownMenuRadioGroup
        aria-labelledby={labelId}
        value={theme}
        onValueChange={(value) => {
          setTheme(value as Theme)
        }}
        className="inline-flex gap-0.5 rounded-lg bg-muted p-0.5"
      >
        {themes.map((t) => {
          const Icon = themeIcons[t]
          const name = intl.formatMessage(themeMessages[t])
          return (
            <Tooltip key={t}>
              <TooltipTrigger
                render={
                  <DropdownMenuRadioSegment value={t} aria-label={name}>
                    <Icon aria-hidden="true" />
                  </DropdownMenuRadioSegment>
                }
              />
              <TooltipContent>{name}</TooltipContent>
            </Tooltip>
          )
        })}
      </DropdownMenuRadioGroup>
    </div>
  )
}
