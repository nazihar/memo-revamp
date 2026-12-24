import { useIntl } from 'react-intl'
import type { MemberAgendaResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ITEM_BUTTON, useDeclarations } from './context'
import { dm, dmv } from './messages'
import { declarable, isOpen, standingLines } from './words'

/** The reader's open declaration on [item], if any. */
function mineOn(item: MemberItemResponse) {
  return isOpen(item.myDeclaration) ? item.myDeclaration : undefined
}

/**
 * Under an item the reader declared on (flow S1), why: "You will be asked to leave the room for this item. Its papers are
 * not shown to you.", or that the chair decides or has decided.
 */
export function ItemDeclarationNote({ item }: { item: MemberItemResponse }) {
  const intl = useIntl()
  const mine = mineOn(item)
  if (!mine) return null
  const note =
    mine.state === 'AWAITING_RULING'
      ? mine.intent === 'STAY_NO_VOTE'
        ? dm.lineAwaitingStay
        : dm.lineAwaiting
      : mine.state === 'TAKING_PART'
        ? dm.lineTakingPart
        : mine.state === 'NOT_VOTING'
          ? dm.lineNotVoting
          : dm.lineRecused
  return <p className="text-sm text-text-2">{intl.formatMessage(note)}</p>
}

/**
 * The reader's step on an agenda item (flow S1), a quiet button at the end of its title (under it on phones, the
 * `Meeting` boards, 2026-12-17): "Declare an interest" on an item they may declare on, "My declaration" on one they
 * declared on. A member who sees only "Restricted item" has nothing to declare on (E04 §1.3: they do not see what the
 * item is). The button keeps its place whichever it is, so focus stays on it after a change.
 */
export function ItemDeclareButton({
  item,
  name,
  latest,
  className,
}: {
  item: MemberItemResponse
  name: string
  latest: boolean
  className?: string
}) {
  const intl = useIntl()
  const context = useDeclarations()
  const mine = mineOn(item)
  const canDeclare = !mine && !item.recused && context?.open === true && declarable(item)
  if (!context || !latest || !(mine ?? canDeclare)) return null
  return (
    <Button
      variant="outline"
      size="sm"
      className={cn('h-auto shrink-0 text-meta whitespace-normal text-text-2 print:hidden', className)}
      aria-label={intl.formatMessage(mine ? dmv.mineNamed : dmv.declareNamed, { item: name })}
      {...{ [ITEM_BUTTON]: item.id }}
      onClick={(e) => {
        if (mine) context.show(mine, name, e.currentTarget)
        else context.declare({ itemId: item.id, name }, e.currentTarget)
      }}
    >
      {intl.formatMessage(mine ? dm.myDeclaration : dm.declare)}
    </Button>
  )
}

/**
 * The Declarations standing item's list (E04 §1.5): who declared on the items the reader may see and what they will do
 * ("S. Ali — will leave the room for item 5"), never the nature; under its visible name, as the `Meeting` board.
 */
export function StandingDeclarations({ agenda }: { agenda: MemberAgendaResponse }) {
  const intl = useIntl()
  const lines = standingLines(intl, agenda)
  if (!lines.length) return null
  const labelId = `standing-${agenda.meetingId}`
  return (
    <div className="flex flex-col gap-0.5 text-meta leading-5">
      <p id={labelId} className="font-medium text-muted-foreground">
        {intl.formatMessage(dm.standingLabel)}
      </p>
      <ul aria-labelledby={labelId} className="flex flex-col gap-0.5">
        {lines.map((line) => (
          <li key={line.key}>{line.text}</li>
        ))}
      </ul>
    </div>
  )
}
