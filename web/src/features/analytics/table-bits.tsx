import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { am } from './messages'

/** A figure's value as a link: underlined, the numbers lined up. */
export const FIGURE =
  'whitespace-nowrap text-foreground tabular-nums underline decoration-border-strong underline-offset-4 hover:decoration-foreground'

/** The kit table's link to an item (a meeting, a member): its row's title. */
export const ROW_LINK =
  'font-medium text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground'

/** Nothing to count: a dash on screen, "None" for screen readers. */
export function NoValue() {
  const intl = useIntl()
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true" className="before:content-['—']" />
      <span className="sr-only">{intl.formatMessage(am.none)}</span>
    </span>
  )
}

/** A number column's header or cell, at the inline end. */
export function End({ children }: { children: ReactNode }) {
  return <span className="block text-end whitespace-nowrap tabular-nums">{children}</span>
}
