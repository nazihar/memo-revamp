import { useQuery } from '@tanstack/react-query'
import { Users } from 'lucide-react'
import { useMemo } from 'react'
import { useIntl } from 'react-intl'
import { listForumMembersOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ForumPolicyResponse, ForumResponse, MemberResponse } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { ClearFilters, FilterButton } from '@/components/page/FilterButton'
import { EmptyState } from '@/components/page/States'
import { Field } from '@/components/ui/field'
import { DatePicker } from '@/components/ui/date-picker'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePhone } from '@/lib/use-media-query'
import type { MemberAction } from './ForumPage'
import type { MembersView } from './forum-tabs'
import { HistoryTab } from './HistoryTab'
import { NameCell, RowMenu, TermCell } from './MemberRow'
import { fm, fmv } from './messages'
import { attributeLabels, formatDay, today } from './shared'

/**
 * Members (flow K2; 2026-12-15): two views, In office and Every term (the old History tab). In office lists who is in
 * office on a date (today unless "In office on", a list filter, says otherwise), with a row menu for those who manage
 * members; the quorum today is in the strip under the title. On phones each member is a card (redesign E09 T4): the
 * name (with who holds a position seat), "Member · votes · alternate {name}", the attributes when the type has any, and
 * the term.
 */
export function MembersTab({
  forum,
  policy,
  policyPending = false,
  on,
  onDate,
  view,
  onView,
  onAction,
}: {
  forum: ForumResponse
  policy?: ForumPolicyResponse
  /** While the policy loads, the table waits: its columns use the policy's attribute labels, and rebuilding the rows
   * when it arrives would move keyboard focus off a row's menu button. */
  policyPending?: boolean
  on: string
  onDate: (day: string) => void
  view: MembersView
  onView: (view: MembersView) => void
  onAction: (action: MemberAction, member: MemberResponse) => void
}) {
  const intl = useIntl()
  const members = useQuery({
    ...listForumMembersOptions({ path: { forumId: forum.id }, query: { on } }),
    enabled: Boolean(on) && view === 'inOffice',
  })
  const date = on ? formatDay(intl, on) : ''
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

  // Another day than today is the list's one filter: Clear filters after it, and in the empty list (owner feedback
  // 2026-12-19).
  const dated = Boolean(on) && on !== today()
  return (
    <Tabs
      value={view}
      onValueChange={(next) => {
        onView(next === 'every' ? 'every' : 'inOffice')
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <TabsList
          look={phone ? 'pills' : 'segmented'}
          activateOnFocus={false}
          aria-label={intl.formatMessage(fm.membersView)}
        >
          <TabsTrigger value="inOffice">{intl.formatMessage(fm.inOffice)}</TabsTrigger>
          <TabsTrigger value="every">{intl.formatMessage(fm.everyTerm)}</TabsTrigger>
        </TabsList>
        {view === 'inOffice' ? (
          <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
            <FilterButton
              label={intl.formatMessage(fm.inOfficeOn)}
              value={dated ? date : undefined}
              onClear={() => {
                onDate(today())
              }}
              className="w-72"
            >
              <Field label={intl.formatMessage(fm.inOfficeOnPick)}>
                {(p) => <DatePicker {...p} value={on} onChange={onDate} />}
              </Field>
            </FilterButton>
            {dated ? (
              <ClearFilters
                onClear={() => {
                  onDate(today())
                }}
              />
            ) : null}
          </div>
        ) : null}
      </div>
      <TabsContent value={view}>
        {view === 'every' ? (
          <HistoryTab forum={forum} onAction={onAction} />
        ) : (
          <DataTable
            caption={intl.formatMessage(fmv.membersCaption, { date })}
            columns={columns}
            rows={members.data ?? []}
            getRowId={(row) => row.id}
            state={!on ? 'ready' : members.isPending || policyPending ? 'loading' : members.isError ? 'error' : 'ready'}
            error={{ error: members.error, onRetry: () => void members.refetch() }}
            empty={
              on ? (
                <EmptyState
                  icon={Users}
                  title={intl.formatMessage(fmv.noMembersOn, { date })}
                  {...(dated
                    ? {
                        onClearFilters: () => {
                          onDate(today())
                        },
                      }
                    : {})}
                />
              ) : null
            }
          />
        )}
      </TabsContent>
    </Tabs>
  )
}
