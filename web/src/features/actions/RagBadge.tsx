import { CircleX } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { ActionRagResponse } from '@/api/generated/types.gen'
import { pillLooks, StatusPill, type PillTone } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { am } from './messages'
import { ragWord, type RagColour } from './words'

const TONES: Record<RagColour, PillTone> = {
  RED: 'red',
  AMBER: 'amber',
  GREEN: 'green',
  BLUE: 'blue',
  GREY: 'grey',
  NONE: 'draft',
}

/**
 * Red, amber or green in words with its icon (design §1.5, WCAG 1.4.1), on the kit's action status pill (Rules §11):
 * ▲ overdue or off track, ● due soon, at risk or no recent update, ✓ on track, ◐ done to be verified; a cancelled action
 * has ⨯. The colour never stands alone.
 */
export function RagBadge({
  rag,
  size = 'sm',
  className,
}: {
  rag: ActionRagResponse
  size?: 'sm' | 'lg'
  className?: string
}) {
  const intl = useIntl()
  return (
    <StatusPill
      tone={TONES[rag.colour]}
      size={size}
      data-rag={rag.colour}
      {...(rag.word === 'CANCELLED' ? { icon: CircleX } : {})}
      {...(className ? { className } : {})}
    >
      {ragWord(intl, rag.word)}
    </StatusPill>
  )
}

/** The key under every list (principle 2): each colour's icon and what it means, with this committee type's numbers. */
export function RagKey({ amberWorkingDays }: { amberWorkingDays?: number }) {
  const intl = useIntl()
  const rows: { colour: RagColour; text: string }[] = [
    { colour: 'RED', text: intl.formatMessage(am.keyRed) },
    {
      colour: 'AMBER',
      text:
        amberWorkingDays === undefined
          ? intl.formatMessage(am.keyAmberPlain)
          : intl.formatMessage(am.keyAmber, { days: amberWorkingDays }),
    },
    { colour: 'GREEN', text: intl.formatMessage(am.keyGreen) },
    { colour: 'BLUE', text: intl.formatMessage(am.keyBlue) },
  ]
  return (
    <section className="mt-4 text-sm text-muted-foreground">
      <h2 className="mb-1 font-medium text-foreground">{intl.formatMessage(am.keyTitle)}</h2>
      <ul className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-6">
        {rows.map((r) => {
          const { icon: Icon, className } = pillLooks[TONES[r.colour]]
          return (
            <li key={r.colour} className="flex items-center gap-1.5">
              <Icon aria-hidden="true" className={cn('size-4 shrink-0 rounded-full', className)} />
              {r.text}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
