import { Fragment, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { ActionResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import type { ActionDialogKind } from './ActionDialogs'
import { am } from './messages'
import { ao } from './officer/messages'
import type { OfficerKind } from './officer/OfficerDialogs'

/** What a toolbar action does: open one of the page's dialogs, mark the action started, or take away the colour. */
export type ActionKey = ActionDialogKind | OfficerKind | 'raiseMemo' | 'linkMemo' | 'start' | 'clearColour'

interface Act {
  key: ActionKey
  label: string
  /** It ends something: last in the menu, after a separator, in red. */
  danger?: boolean
}

/**
 * As a button, the colour of the state it leads to (owner feedback 2026-12-19): Mark as done the blue of Marked done,
 * Verify green, Reopen amber.
 */
const TONES: Partial<Record<ActionKey, 'approve' | 'submit' | 'return'>> = {
  done: 'submit',
  verify: 'approve',
  reopen: 'return',
}

/** At most this many outline buttons beside the main one; the rest go under ⋯. */
const OUTLINES = 2

/**
 * The action's actions in one place (the `Action` boards, 2026-12-17), the owner's and the officers' together, each only
 * when the server's `can` allows it: the main one (Mark as done, Verify or Send to the owner), an outline button or two
 * (Post an update, I have started, Record an update for the owner, Change the date, Edit a draft, Reopen; Link an
 * existing memo when there is no other), the rest under ⋯ (Ask for a new date, Raise a memo, Link an existing memo, Edit,
 * Change the owner, Set the colour, Keep out of the next report, then Cancel the action or Discard the draft in red). On
 * phones the first goes in a bar at the foot and the rest in a sheet. Answering a date request is the banner's.
 */
export function ActionToolbar({
  action: a,
  phone,
  busy,
  onPick,
  answers,
}: {
  action: ActionResponse
  phone: boolean
  busy: boolean
  onPick: (key: ActionKey) => void
  /** The giver's two answers instead of Verify: the banner shows them, and on phones this bar does. */
  answers?: ReactNode
}) {
  const intl = useIntl()
  const can = a.can
  const draft = a.status === 'DRAFT'
  const offer = (when: boolean, key: ActionKey, label: string, danger = false): Act[] =>
    when ? [{ key, label, danger }] : []

  const primary: Act[] = [
    ...offer(can.markDone, 'done', intl.formatMessage(am.markDone)),
    ...offer(can.verify && !answers, 'verify', intl.formatMessage(am.verify)),
    ...offer(can.issue, 'issue', intl.formatMessage(ao.issue)),
  ].slice(0, 1)
  const directDate = can.changeDue && !can.requestDue
  const candidates: Act[] = [
    ...offer(can.update, 'update', intl.formatMessage(am.postUpdate)),
    ...offer(can.start, 'start', intl.formatMessage(am.started)),
    ...offer(can.updateOnBehalf, 'behalf', intl.formatMessage(ao.onBehalf)),
    ...offer(directDate, 'changeDue', intl.formatMessage(am.changeDate)),
    ...offer(can.edit && draft, 'edit', intl.formatMessage(ao.edit)),
    ...offer(can.reopen, 'reopen', intl.formatMessage(ao.reopen)),
  ]
  const link = offer(can.linkMemo, 'linkMemo', intl.formatMessage(am.linkMemo))
  const outlines = candidates.length ? candidates.slice(0, OUTLINES) : link
  const more: Act[] = [
    ...candidates.slice(OUTLINES),
    ...offer(can.requestDue, 'requestDue', intl.formatMessage(am.askNewDate)),
    ...offer(can.raiseMemo, 'raiseMemo', intl.formatMessage(am.raiseMemo)),
    ...(candidates.length ? link : []),
    ...offer(can.edit && !draft, 'edit', intl.formatMessage(ao.edit)),
    ...offer(can.changeOwner, 'owner', intl.formatMessage(ao.changeOwner)),
    ...offer(can.overrideRag, 'colour', intl.formatMessage(ao.setColour)),
    ...offer(can.overrideRag && a.rag.override != null, 'clearColour', intl.formatMessage(ao.clearColour)),
    ...offer(can.holdBack, 'hold', intl.formatMessage(ao.holdBack)),
    ...offer(can.cancel, 'cancel', intl.formatMessage(ao.cancelAction), true),
    ...offer(can.discard, 'discard', intl.formatMessage(ao.discard), true),
  ]

  const button = (b: Act, variant: 'default' | 'outline') => (
    <Button
      key={b.key}
      variant={TONES[b.key] ?? variant}
      size={phone ? 'room' : 'default'}
      className={phone ? 'flex-1' : undefined}
      disabled={busy}
      onClick={() => {
        onPick(b.key)
      }}
    >
      {b.label}
    </Button>
  )
  const menu = (acts: Act[]) => {
    if (!acts.length) return null
    const firstDanger = acts.findIndex((b) => b.danger)
    return (
      <ResponsiveMenu key="more" label={intl.formatMessage(am.moreActions)} size={phone ? 'room' : 'icon'} outline>
        {acts.map((b, i) => (
          <Fragment key={b.key}>
            {i === firstDanger && i > 0 ? <ResponsiveMenuSeparator /> : null}
            <ResponsiveMenuItem
              destructive={b.danger}
              disabled={busy}
              onSelect={() => {
                onPick(b.key)
              }}
            >
              {b.label}
            </ResponsiveMenuItem>
          </Fragment>
        ))}
      </ResponsiveMenu>
    )
  }

  let parts
  if (phone) {
    const first = primary[0] ?? outlines[0]
    if (!first && !answers) return null
    const rest = [...primary, ...outlines].filter((b) => Boolean(answers) || b !== first).concat(more)
    parts = [
      answers ? (
        <Fragment key="answers">{answers}</Fragment>
      ) : first ? (
        button(first, primary[0] ? 'default' : 'outline')
      ) : null,
      menu(rest),
    ]
  } else {
    if (!primary.length && !outlines.length && !more.length) return null
    parts = [...outlines.map((b) => button(b, 'outline')), ...primary.map((b) => button(b, 'default')), menu(more)]
  }
  return (
    <div
      role="toolbar"
      aria-label={intl.formatMessage(am.actionsLabel)}
      {...(phone ? { 'data-slot': 'decision-bar' } : {})}
      className={
        phone
          ? 'fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] print:hidden'
          : 'flex shrink-0 flex-wrap items-center gap-2 print:hidden'
      }
    >
      {parts}
    </div>
  )
}
