import { Check } from 'lucide-react'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { useTerms } from '@/features/terms/terms'
import { cn } from '@/lib/utils'
import { DecisionDialog } from '../decide/DecisionDialog'
import { allowedKinds, type DecisionKind } from '../decide/decision-kinds'
import type { NextTaskOffer } from '../next/useNextTask'
import { actionButtons } from '../memo-messages'
import { SendToCommitteeDialog } from '../meeting/SendToCommitteeDialog'
import { tmt } from '../meeting/meeting-messages'
import { cm } from './aside-messages'

/** A decision went through: the task it was on, the memo as the server answered, and the decision. */
export type Decided = (taskId: string, next: MemoView, kind: DecisionKind) => void

export interface DecisionBarProps {
  view: MemoView
  /**
   * A decision went through. The dialog has said "Done." and refreshed the memo's reads; the caller decides what opens
   * next (the memo page hands it to T13's next task; E04's reading pane moves to the next row).
   */
  onDecided?: Decided
  /**
   * The box "Open my next task after this" for the dialogs that leave the task (T13, `DecisionDialog`'s `nextTask`):
   * the memo page passes its next task's offer (`useNextTaskContext()?.offer`).
   */
  nextTask?: NextTaskOffer | undefined
  /**
   * No "Open my next task after this" in the dialogs, even with [nextTask]: the caller decides what opens next. E04's
   * reading pane sets it; the memo page leaves it off.
   */
  hideNextTask?: boolean
  /** `card`: in the Your decision card, Approve on its own row. `bar`: the phone's bottom bar (design §4.5). */
  layout?: 'card' | 'bar'
  /** On the phone's bar, a line above the buttons: what deciding does next (the `Memo` board). */
  note?: string | undefined
  className?: string
}

/** The positive decision, the primary button. */
const PRIMARY: readonly DecisionKind[] = ['approve', 'recommend', 'opinion', 'answer']
/** The hand-ons in the "⋯" menu, in the `Memo` board's order, each with its one-line hint. */
const HAND_ONS: readonly DecisionKind[] = ['sendBack', 'ask', 'refer', 'forward', 'delegate']

const HINTS: Partial<Record<DecisionKind, MessageDescriptor>> = {
  reject: cm.hintReject,
  sendBack: cm.hintSendBack,
  ask: cm.hintAsk,
  refer: cm.hintRefer,
  forward: cm.hintForward,
  delegate: cm.hintDelegate,
  recuse: cm.hintRecuse,
}

/**
 * The decisions on the reader's task (redesign E05 design §6, §8.1): Approve or Recommend, Return and Reject, then "⋯"
 * (More decisions) with the hand-ons and Declare an interest, each with its hint; or Give your opinion or Answer on an
 * opinion or a question. Every button comes from `allowedActions` (Rules §1, "the server is the truth"); one the server
 * does not offer is not drawn. Each opens its decision dialog (T8) here, so the memo page and E04's reading pane share
 * one path. A `toolbar` named "Your decision": the arrow keys move between its buttons. On a phone (`bar`) Return and
 * Approve stay, and Reject joins the menu ("Ends the memo").
 *
 * Nothing when the reader has no task decision to make.
 */
export function DecisionBar({
  view,
  onDecided,
  nextTask,
  hideNextTask = false,
  layout = 'card',
  note,
  className,
}: DecisionBarProps) {
  const intl = useIntl()
  const [open, setOpen] = useState<DecisionKind>()
  const taskId = view.myTask?.id
  const [asking, setAsking] = useState(false)
  const terms = useTerms()
  const kinds = taskId && view.readingAs !== 'COPY' ? allowedKinds(view) : []
  const committee = kinds.length > 0 && view.allowedActions.includes('ASK_COMMITTEE')
  const primary = kinds.filter((k) => PRIMARY.includes(k))
  const handOns = HAND_ONS.filter((k) => kinds.includes(k))
  const recuse = kinds.includes('recuse')
  const ret = kinds.includes('return')
  const reject = kinds.includes('reject')
  if (!taskId || (primary.length === 0 && handOns.length === 0 && !recuse && !ret && !reject)) return null

  const bar = layout === 'bar'
  const label = (kind: DecisionKind) => intl.formatMessage(actionButtons[kind])
  // Each decision in the colour of the status it leads to (2026-12-13): Approve and Recommend green, Return amber,
  // Reject red outline; an opinion or an answer stays the plain primary.
  const variantOf = (kind: DecisionKind, look: 'primary' | 'outline' | 'danger') =>
    kind === 'approve' || kind === 'recommend'
      ? 'approve'
      : kind === 'return'
        ? 'return'
        : look === 'danger'
          ? 'reject'
          : look === 'primary'
            ? 'default'
            : 'outline'
  const button = (kind: DecisionKind, look: 'primary' | 'outline' | 'danger', extra?: string): ReactNode => (
    <Button
      key={kind}
      size="lg"
      variant={variantOf(kind, look)}
      className={extra}
      onClick={() => {
        setOpen(kind)
      }}
    >
      {look === 'primary' && (kind === 'approve' || kind === 'recommend') ? <Check aria-hidden="true" /> : null}
      {label(kind)}
    </Button>
  )
  const menuKinds: DecisionKind[] = [...(bar && reject ? (['reject'] as const) : []), ...handOns]
  const item = (kind: DecisionKind) => (
    <ResponsiveMenuItem
      key={kind}
      onSelect={() => {
        setOpen(kind)
      }}
    >
      <MenuLine
        label={label(kind)}
        hint={HINTS[kind] ? intl.formatMessage(HINTS[kind]) : undefined}
        danger={kind === 'reject'}
      />
    </ResponsiveMenuItem>
  )
  // "Ask a committee to decide" sits beside Ask a question and Ask for opinions (ADR-0086).
  const before = menuKinds.filter((k) => k !== 'forward' && k !== 'delegate')
  const after = menuKinds.filter((k) => k === 'forward' || k === 'delegate')
  const menu =
    menuKinds.length > 0 || committee || recuse ? (
      <ResponsiveMenu size="icon-lg" outline label={intl.formatMessage(cm.moreDecisions)}>
        {before.map(item)}
        {committee ? (
          <ResponsiveMenuItem
            onSelect={() => {
              setAsking(true)
            }}
          >
            <MenuLine label={intl.formatMessage(tmt.askTitle, terms)} hint={intl.formatMessage(tmt.askHint, terms)} />
          </ResponsiveMenuItem>
        ) : null}
        {after.map(item)}
        {recuse && (menuKinds.length > 0 || committee) ? <ResponsiveMenuSeparator /> : null}
        {recuse ? (
          <ResponsiveMenuItem
            onSelect={() => {
              setOpen('recuse')
            }}
          >
            <MenuLine label={label('recuse')} hint={intl.formatMessage(cm.hintRecuse)} />
          </ResponsiveMenuItem>
        ) : null}
      </ResponsiveMenu>
    ) : null

  const toolbar = (
    <div
      role="toolbar"
      aria-label={intl.formatMessage(cm.yourDecision)}
      // The phone's bar is fixed to the bottom; index.css keeps what the browser scrolls to above it (WCAG 2.4.11).
      data-slot={bar && !note ? 'decision-bar' : undefined}
      aria-orientation="horizontal"
      onKeyDown={moveByArrows}
      className={cn(
        bar
          ? note
            ? 'flex items-center gap-2'
            : 'fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]'
          : 'flex flex-col gap-2',
        className,
      )}
    >
      {bar ? (
        <>
          {menu}
          {ret ? button('return', 'outline') : null}
          {primary.map((kind) => button(kind, 'primary', 'flex-1'))}
        </>
      ) : (
        <>
          {primary.map((kind) => button(kind, 'primary', 'w-full'))}
          {ret || reject || menu ? (
            <div className="flex items-center gap-2">
              {ret ? button('return', 'outline', 'flex-1') : null}
              {reject ? button('reject', 'danger', 'flex-1') : null}
              {menu}
            </div>
          ) : null}
        </>
      )}
    </div>
  )
  return (
    <>
      {bar && note ? (
        <div
          // Fixed to the bottom as the plain bar is; index.css keeps what the browser scrolls to above it (WCAG 2.4.11).
          data-slot="decision-bar"
          className="fixed inset-x-0 bottom-0 z-10 flex flex-col gap-2 border-t bg-background px-4 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
        >
          <p className="text-center text-xs text-muted-foreground">{note}</p>
          {toolbar}
        </div>
      ) : (
        toolbar
      )}
      {asking ? (
        <SendToCommitteeDialog
          memo={view}
          asks
          onClose={() => {
            setAsking(false)
          }}
        />
      ) : null}
      {open ? (
        <DecisionDialog
          memo={view}
          kind={open}
          nextTask={hideNextTask ? undefined : nextTask}
          onClose={() => {
            setOpen(undefined)
          }}
          onDone={(next) => {
            setOpen(undefined)
            onDecided?.(taskId, next, open)
          }}
        />
      ) : null}
    </>
  )
}

/** A menu item with its one-line hint under it (the `Memo` board's hand-on items). */
function MenuLine({ label, hint, danger = false }: { label: string; hint: string | undefined; danger?: boolean }) {
  const name = <span className={cn(danger && 'text-status-danger-fg')}>{label}</span>
  return hint ? (
    <span className="flex flex-col items-start py-0.5 text-start">
      {name} <span className="text-xs font-normal text-muted-foreground">{hint}</span>
    </span>
  ) : (
    name
  )
}

/** The toolbar pattern: the arrow keys move between its buttons, wrapping at the ends. */
function moveByArrows(event: KeyboardEvent<HTMLDivElement>) {
  const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown'
  const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
  if (!forward && !back) return
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])'))
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
  if (at < 0) return
  event.preventDefault()
  // In a right-to-left page the visual order runs the other way.
  const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
  const step = (forward ? 1 : -1) * (rtl && (event.key === 'ArrowRight' || event.key === 'ArrowLeft') ? -1 : 1)
  buttons[(at + step + buttons.length) % buttons.length]?.focus()
}
