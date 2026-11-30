import type { ComponentProps } from 'react'
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu'
import { useLocale } from '@/i18n/LocaleProvider'
import { availableLocales, directionOf, formattingLocale, isAppLocale } from '@/i18n/locales'
import { ENDONYMS } from './locale-menu'

/**
 * The languages as a choice of one, each in its own language, the current one ticked: in the language menu
 * ([LocaleMenu], the sign-in frame and the operator bar) and in the account menu's Language submenu (redesign E03 T4).
 * A pseudo-locale's name is marked English: `xx-LS` is no language tag axe accepts (`valid-lang`).
 */
export function LocaleMenuRadioItems(props: Omit<ComponentProps<typeof DropdownMenuRadioGroup>, 'value'>) {
  const { locale, setLocale } = useLocale()
  return (
    <DropdownMenuRadioGroup
      {...props}
      value={locale}
      onValueChange={(value) => {
        if (isAppLocale(value)) setLocale(value)
      }}
    >
      {availableLocales().map((l) => (
        <DropdownMenuRadioItem key={l} value={l} lang={formattingLocale(l)} dir={directionOf(l)}>
          {ENDONYMS[l]}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  )
}
