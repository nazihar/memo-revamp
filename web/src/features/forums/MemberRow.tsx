import { useIntl } from 'react-intl'
import type { ForumResponse, MemberResponse } from '@/api/generated/types.gen'
import { RowActions } from '@/components/page/RowActions'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { useSession } from '@/features/auth/session'
import type { MemberAction } from './ForumPage'
import { fm, fmv } from './messages'
import { canActOn, formatDay, memberName } from './shared'

/** The name cell: the person, or a position seat with whoever holds it (or "Vacant"). */
export function NameCell({ member }: { member: MemberResponse }) {
  const intl = useIntl()
  if (member.kind === 'POSITION') {
    return (
      <span className="flex flex-col">
        <span className="font-medium">{memberName(intl, member)}</span>
        <span className="text-xs text-muted-foreground">
          {member.person
            ? intl.formatMessage(fmv.seatHolder, { name: member.person.name })
            : intl.formatMessage(fm.vacant)}
        </span>
      </span>
    )
  }
  return <span className="font-medium">{memberName(intl, member)}</span>
}

/** "2nd term, to 30 Jun 2028", "Ex officio" for a position seat without an end, and how soon it ends. */
export function TermCell({ member }: { member: MemberResponse }) {
  const intl = useIntl()
  const term =
    member.termEndsOn != null
      ? intl.formatMessage(fmv.term, { n: member.termNumber, date: formatDay(intl, member.termEndsOn) })
      : member.kind === 'POSITION'
        ? intl.formatMessage(fm.exOfficio)
        : intl.formatMessage(fmv.termOpen, { n: member.termNumber })
  return (
    <span className="flex flex-col">
      <span>{term}</span>
      {member.termEndsInDays != null ? (
        <span className="text-xs font-medium text-status-warn-fg">
          {intl.formatMessage(fmv.endsIn, { days: member.termEndsInDays })}
        </span>
      ) : null}
    </span>
  )
}

/**
 * The row menu (flow K2): Renew term, Change role, Edit, End membership, and Withdraw for a row that has not started.
 * Shown only on rows the user may change; ended rows have none. End membership and Withdraw end something, so they come
 * last, after a separator, in red (owner feedback 2026-12-19: one ⋯ at the row's end, at the table's size).
 */
export function RowMenu({
  forum,
  member,
  onAction,
}: {
  forum: ForumResponse
  member: MemberResponse
  onAction: (action: MemberAction, member: MemberResponse) => void
}) {
  const intl = useIntl()
  const session = useSession()
  if (member.state === 'ENDED' || forum.status !== 'ACTIVE') return null
  if (!canActOn(forum, member, session.data?.user?.id)) return null
  const upcoming = member.state === 'UPCOMING'
  const actions: MemberAction[] = upcoming
    ? ['edit', 'withdraw']
    : [...(member.termEndsOn ? (['renew'] as const) : []), 'changeRole', 'edit', 'end']
  const labels: Record<MemberAction, string> = {
    renew: intl.formatMessage(fm.renew),
    changeRole: intl.formatMessage(fm.changeRole),
    edit: intl.formatMessage(fm.editMember),
    end: intl.formatMessage(fm.end),
    withdraw: intl.formatMessage(fm.withdraw),
  }
  const ending = (action: MemberAction) => action === 'end' || action === 'withdraw'
  const item = (action: MemberAction) => (
    <ResponsiveMenuItem
      key={action}
      destructive={ending(action)}
      onSelect={() => {
        onAction(action, member)
      }}
    >
      {labels[action]}
    </ResponsiveMenuItem>
  )
  const plain = actions.filter((a) => !ending(a))
  const last = actions.filter(ending)
  // A ⋯ menu on desktop, a bottom sheet titled "Actions for …" on phones (Rules §9, the committee boards).
  return (
    <RowActions>
      <ResponsiveMenu label={intl.formatMessage(fmv.rowActions, { name: memberName(intl, member) })}>
        {plain.map(item)}
        {plain.length > 0 && last.length > 0 ? <ResponsiveMenuSeparator /> : null}
        {last.map(item)}
      </ResponsiveMenu>
    </RowActions>
  )
}
