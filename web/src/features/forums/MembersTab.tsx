import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useIntl } from 'react-intl'
import { listForumMembersOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ForumPolicyResponse, ForumResponse, MemberResponse } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { EmptyState } from '@/components/page/States'
import { Field } from '@/components/ui/field'
import { DatePicker } from '@/components/ui/date-picker'
import { quorumSentence } from '@/features/forum-types/quorum-words'
import { ruleOf } from '@/features/forum-types/settings'
import { usePhone } from '@/lib/use-media-query'
import type { MemberAction } from './ForumPage'
import { NameCell, RowMenu, TermCell } from './MemberRow'
import { fm, fmv } from './messages'
import { attributeLabels, attributeNames, formatDay, today } from './shared'

/**
 * Members on a date (flow K2): the members in office that day, the quorum that day ("Quorum today: 3 of 5 voting
 * members") with the rule in words, and a row menu for those who manage members. On phones each member is a card
 * (redesign E09 T4): the name (with who holds a position seat), "Member · votes · alternate {name}", the attributes when
 * the type has any, and the term.
 */
export function MembersTab({
  forum,
  policy,
  policyPending = false,
  on,
  onDate,
  onAction,
}: {
  forum: ForumResponse
  policy?: ForumPolicyResponse
  /** While the policy loads, the table waits: its columns use the policy's attribute labels, and rebuilding the rows
   * when it arrives would move keyboard focus off a row's menu button. */
  policyPending?: boolean
  on: string
  onDate: (day: string) => void
  onAction: (action: MemberAction, member: MemberResponse) => void
}) {
  const intl = useIntl()
  const members = useQuery({
    ...listForumMembersOptions({ path: { forumId: forum.id }, query: { on } }),
    enabled: Boolean(on),
  })
  const date = on ? formatDay(intl, on) : ''
  const labels = attributeNames(policy)
  const phone = usePhone()

  // Memoised: a cell function is a component to the table, so new functions would remount the row menus.
  const columns = useMemo(
    (): DataTableColumn<MemberResponse>[] => [
      {
        id: 'name',
        phone: 'title',
        header: intl.formatMessage(fm.colName),
        cell: ({ row }) => <NameCell member={row.original} />,
      },
      // On a phone's card the role, the vote and the alternate read as one line, and an empty value is left out.
      {
        id: 'role',
        phone: { line: 1 },
        header: intl.formatMessage(fm.colRole),
        cell: ({ row }) => intl.formatMessage(fm[row.original.role]),
      },
      {
        id: 'votes',
        phone: { line: 1 },
        header: intl.formatMessage(fm.colVotes),
        cell: ({ row }) =>
          intl.formatMessage(
            phone ? (row.original.voting ? fm.votesYes : fm.votesNo) : row.original.voting ? fm.yes : fm.no,
          ),
      },
      {
        id: 'attributes',
        phone: { line: 2 },
        header: intl.formatMessage(fm.colAttributes),
        cell: ({ row }) => intl.formatList(attributeLabels(row.original, policy)) || (phone ? '' : '—'),
      },
      {
        id: 'alternate',
        phone: { line: 1 },
        header: intl.formatMessage(fm.colAlternate),
        cell: ({ row }) => {
          const name = row.original.alternate?.name
          if (phone) return name ? intl.formatMessage(fmv.alternateLine, { name }) : ''
          return name ?? '—'
        },
      },
      {
        id: 'term',
        phone: { line: 3 },
        header: intl.formatMessage(fm.colTerm),
        cell: ({ row }) => <TermCell member={row.original} />,
      },
      ...(forum.canManageMembers
        ? [
            {
              id: 'actions',
              phone: 'actions',
              header: () => <span className="sr-only">{intl.formatMessage(fm.colActions)}</span>,
              cell: ({ row }) => <RowMenu forum={forum} member={row.original} onAction={onAction} />,
            } satisfies DataTableColumn<MemberResponse>,
          ]
        : []),
    ],
    [intl, forum, policy, onAction, phone],
  )

  const who = policy?.quorum.basis === 'SEATS' ? 'seats' : policy?.quorum.counts === 'ALL' ? 'all' : 'voting'
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Field label={intl.formatMessage(fm.membersOn)} className="w-full sm:w-52">
          {(p) => <DatePicker {...p} value={on} onChange={onDate} />}
        </Field>
        {policy && on ? (
          <div className="flex max-w-xl flex-col gap-1 pb-1 text-sm sm:items-end sm:text-end">
            <p aria-live="polite" className="font-semibold">
              {on === today()
                ? intl.formatMessage(fmv.quorumToday, {
                    needed: policy.quorumNeeded,
                    basis: policy.quorumBasis,
                    who,
                  })
                : intl.formatMessage(fmv.quorumOn, {
                    needed: policy.quorumNeeded,
                    basis: policy.quorumBasis,
                    who,
                    date,
                  })}
            </p>
            <p className="text-muted-foreground">{quorumSentence(intl, ruleOf(policy.quorum), labels)}</p>
          </div>
        ) : null}
      </div>
      <DataTable
        caption={intl.formatMessage(fmv.membersCaption, { date })}
        columns={columns}
        rows={members.data ?? []}
        getRowId={(row) => row.id}
        state={!on ? 'ready' : members.isPending || policyPending ? 'loading' : members.isError ? 'error' : 'ready'}
        error={{ error: members.error, onRetry: () => void members.refetch() }}
        empty={on ? <EmptyState title={intl.formatMessage(fmv.noMembersOn, { date })} /> : null}
      />
    </div>
  )
}
