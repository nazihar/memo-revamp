import { useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listTeamTasksInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { Named, TeamTask } from '@/api/generated/types.gen'
import { BulkBarAction } from '@/components/page/BulkBar'
import type { DataTableColumn } from '@/components/page/DataTable'
import { FilterButton } from '@/components/page/FilterButton'
import { EmptyState, LoadingState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Badge, type Tone } from '@/components/ui/badge'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Label } from '@/components/ui/label'
import { RadioField } from '@/components/ui/radio-field'
import { ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { AccountInitial } from '@/features/auth/AccountInitial'
import { referenceOf } from '@/features/memo/memo-fields'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { usePhone } from '@/lib/use-media-query'
import { im } from './inbox-messages'
import { InboxList, SubjectCell, type InboxBulk } from './InboxList'
import { inboxSearch, teamStatusOf, type TeamStatus } from './inbox-params'
import { ReassignDialog } from './ReassignDialog'
import type { TabProps } from './tabs'
import { useTeamAccess } from './team-access'
import { memoName } from './team'
import { tm, tmv } from './team-messages'

/**
 * The Team tab (redesign E04 design §4.5, the InboxTeam boards; Phase 3 E05 flow I): the open tasks of the people in the
 * units I oversee, in the server's order (overdue first, then by due time; nothing is re-sorted here). Opened by its
 * address without a team view, it says what the view is for.
 */
export function TeamTab({ search, go }: TabProps) {
  const intl = useIntl()
  const team = useTeamAccess()
  if (team.pending) return <LoadingState />
  if (!team.visible) return <EmptyState title={intl.formatMessage(tm.noTeam)} />
  return <TeamTable units={team.units} search={search} go={go} />
}

export default TeamTab

/** What the Team tab's filters keep: all three in the address (`inbox-params.ts`). */
interface TeamFilters {
  unit?: string | undefined
  status?: TeamStatus | undefined
  person?: string | undefined
}

type Perform = InboxBulk<TeamTask>['perform']

/** What a Reassign… is for: the tasks, and the list's way of running it (its outcome shows above the list). */
interface Reassigning {
  tasks: TeamTask[]
  perform: Perform
}

const DAY = 86_400_000

/** Whole calendar days from [from] to [to], on the browser's calendar. */
function daysBetween(from: Date, to: Date): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime()
  return Math.round((end - start) / DAY)
}

/**
 * The due chip (the InboxTeam board): solid red "Overdue 1 day" (or "Overdue since 09:00" on the day) once the task is
 * overdue; amber "Due today, 17:00" or "Due tomorrow"; then "Due in 3 days" and "Due 28 Nov". None without a due time.
 */
function teamDue(intl: IntlShape, task: TeamTask, now: Date = new Date()): { words: string; tone: Tone } | null {
  if (!task.dueAt) return task.overdue ? { words: intl.formatMessage(tm.statusOverdue), tone: 'overdue' } : null
  const due = new Date(task.dueAt)
  const time = intl.formatTime(due, { hour: '2-digit', minute: '2-digit' })
  if (task.overdue || due.getTime() < now.getTime()) {
    const days = daysBetween(due, now)
    return {
      words: days < 1 ? intl.formatMessage(tmv.overdueSince, { time }) : intl.formatMessage(tmv.overdueDays, { days }),
      tone: 'overdue',
    }
  }
  const days = daysBetween(now, due)
  if (days < 1) return { words: intl.formatMessage(tmv.dueToday, { time }), tone: 'warn' }
  if (days === 1) return { words: intl.formatMessage(tm.dueTomorrow), tone: 'warn' }
  if (days < 7) return { words: intl.formatMessage(tmv.dueInDays, { days }), tone: 'neutral' }
  return {
    words: intl.formatMessage(tmv.dueOn, { date: intl.formatDate(due, { day: 'numeric', month: 'short' }) }),
    tone: 'neutral',
  }
}

/**
 * The table: Unit, Status and Person as filter buttons whose values are in the address; "{total} tasks · {overdue}
 * overdue · overdue first, then by due time" from the first page (the server's counts, so it shows before every row has
 * loaded); Memo, Held by, Due and Waiting; Reassign… (person, reason, then step-up) and Watch per row and in bulk.
 */
function TeamTable({ units, search, go }: { units: Named[]; search: TabProps['search']; go: TabProps['go'] }) {
  const intl = useIntl()
  const phone = usePhone()
  const queryClient = useQueryClient()
  const ids = useId()
  const status = teamStatusOf(search)
  const { unit, person } = search
  // The names of the people chosen here: the address keeps only the id.
  const [names, setNames] = useState<Record<string, string>>({})
  const [reassigning, setReassigning] = useState<Reassigning>()

  const list = useShowMore(
    (limit) =>
      listTeamTasksInfiniteOptions({
        query: { status, limit, ...(unit ? { unit } : {}), ...(person ? { person } : {}) },
      }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  // The server counts on the first page only, under the same filters as the rows.
  const first = list.query.data?.pages[0]
  const total = first?.total ?? undefined
  const overdue = first?.overdue ?? undefined

  const set = (next: TeamFilters) => {
    go(inboxSearch('team', { unit, person, status: status === 'overdue' ? status : undefined, ...next }))
  }
  const active = unit !== undefined || status === 'overdue' || person !== undefined
  const unitName = unit ? units.find((u) => u.id === unit)?.name : undefined
  // A person named by a link or a reload: their name from their own rows, else words that say someone is chosen.
  const personName = person
    ? (names[person] ?? list.rows.find((row) => row.holder.id === person)?.holder.name)
    : undefined
  const personLabel = person ? (personName ?? intl.formatMessage(tm.personChosen)) : undefined
  const picked: Picked | undefined = person && personLabel ? { id: person, label: personLabel } : undefined

  const watch = (tasks: TeamTask[], perform: Perform) => {
    const memos = new Map(tasks.map((task) => [task.memo.id, memoName(intl, task.memo)]))
    void perform('WATCH', [...memos.keys()], Object.fromEntries(memos))
  }

  const columns: DataTableColumn<TeamTask>[] = [
    {
      id: 'memo',
      grow: true,
      phone: 'title',
      header: intl.formatMessage(tm.colMemo),
      cell: ({ row }) => {
        const task = row.original
        const reference = referenceOf(intl, task.memo.reference)
        return (
          <SubjectCell
            memoId={task.memo.id}
            subject={task.memo.subject}
            detail={task.unit ? intl.formatMessage(tmv.referenceUnit, { reference, unit: task.unit.name }) : reference}
            restricted={
              task.memo.restricted
                ? {
                    reason: task.unit
                      ? intl.formatMessage(tmv.restricted, { unit: task.unit.name })
                      : intl.formatMessage(tm.restrictedNoUnit),
                  }
                : undefined
            }
          />
        )
      },
    },
    {
      id: 'holder',
      phone: 'meta',
      header: intl.formatMessage(tm.colHeldBy),
      cell: ({ row }) => {
        const { holder, stepName } = row.original
        if (phone) {
          return stepName ? intl.formatMessage(tmv.holderStep, { name: holder.name, step: stepName }) : holder.name
        }
        return (
          <div className="flex min-w-0 items-center gap-2">
            <AccountInitial name={holder.name} />
            <div className="flex min-w-0 flex-col">
              <span className="truncate">{holder.name}</span>
              {stepName ? <span className="truncate text-xs text-muted-foreground">{stepName}</span> : null}
            </div>
          </div>
        )
      },
    },
    {
      id: 'due',
      phone: 'badge',
      header: intl.formatMessage(tm.colDue),
      cell: ({ row }) => {
        const due = teamDue(intl, row.original)
        if (due)
          return (
            <Badge tone={due.tone} className={phone ? undefined : 'whitespace-nowrap'}>
              {due.words}
            </Badge>
          )
        return phone ? null : (
          <span className="whitespace-nowrap text-muted-foreground">{intl.formatMessage(tm.noDue)}</span>
        )
      },
    },
    {
      id: 'waiting',
      phone: 'meta',
      header: intl.formatMessage(tm.colWaiting),
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {intl.formatMessage(tmv.waiting, { days: row.original.ageWorkingDays })}
        </span>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <FilterButton
          label={intl.formatMessage(tm.filterUnit)}
          value={unitName}
          onClear={() => {
            set({ unit: undefined })
          }}
          className="w-72"
        >
          {(close) => (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${ids}-unit`}>{intl.formatMessage(tm.filterUnit)}</Label>
              {/* The units the viewer oversees, the organisation's data: a Combobox (redesign E02 T3, design §5). */}
              <ComboboxSelect
                id={`${ids}-unit`}
                value={unit ?? ''}
                onValueChange={(next) => {
                  set({ unit: next === '' || next === null ? undefined : next })
                  close()
                }}
                options={[
                  { value: '', label: intl.formatMessage(tm.filterAllUnits) },
                  ...units.map((u) => ({ value: u.id, label: u.name })),
                ]}
                searchLabel={intl.formatMessage(tm.searchUnits)}
                emptyText={intl.formatMessage(tm.noUnits)}
              />
            </div>
          )}
        </FilterButton>
        <FilterButton
          label={intl.formatMessage(tm.filterStatus)}
          value={status === 'overdue' ? intl.formatMessage(tm.statusOverdue) : undefined}
          onClear={() => {
            set({ status: undefined })
          }}
        >
          {(close) => (
            <RadioField<TeamStatus>
              aria-label={intl.formatMessage(tm.filterStatus)}
              value={status}
              onValueChange={(next) => {
                set({ status: next === 'overdue' ? next : undefined })
                close()
              }}
              options={[
                { value: 'pending', label: intl.formatMessage(tm.statusPending) },
                { value: 'overdue', label: intl.formatMessage(tm.statusOverdue) },
              ]}
            />
          )}
        </FilterButton>
        <FilterButton
          label={intl.formatMessage(tm.filterPerson)}
          value={personLabel}
          onClear={() => {
            set({ person: undefined })
          }}
          className="w-80"
        >
          {(close) => (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${ids}-person`}>{intl.formatMessage(tm.filterPerson)}</Label>
              <PeoplePicker
                id={`${ids}-person`}
                kind="user"
                value={picked}
                onChange={(next) => {
                  if (next) setNames((known) => ({ ...known, [next.id]: next.label }))
                  set({ person: next?.id })
                  close()
                }}
              />
            </div>
          )}
        </FilterButton>
      </div>
      {total !== undefined && overdue !== undefined ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(tmv.line, { total, overdue })}</p>
      ) : null}
      <InboxList<TeamTask>
        caption={intl.formatMessage(im.tabTeam)}
        list={list.table}
        columns={columns}
        getRowId={(task) => task.taskId}
        rowName={(task) => memoName(intl, task.memo)}
        noun={intl.formatMessage(tm.noun)}
        total={total}
        bulk={{
          onDone: () => queryClient.invalidateQueries({ queryKey: [{ _id: 'listTeamTasks' }] }),
          actions: ({ selected, busy, perform }) => (
            <>
              <BulkBarAction
                disabled={busy}
                onClick={() => {
                  setReassigning({ tasks: selected, perform })
                }}
              >
                {intl.formatMessage(tm.reassign)}
              </BulkBarAction>
              <BulkBarAction
                disabled={busy}
                onClick={() => {
                  watch(selected, perform)
                }}
              >
                {intl.formatMessage(im.watch)}
              </BulkBarAction>
            </>
          ),
        }}
        menu={(task, perform) => [
          <ResponsiveMenuItem
            key="reassign"
            onSelect={() => {
              setReassigning({ tasks: [task], perform })
            }}
          >
            {intl.formatMessage(tm.reassign)}
          </ResponsiveMenuItem>,
          // A memo the person may not read cannot be watched: hidden, not disabled (Rules).
          ...(task.memo.restricted
            ? []
            : [
                <ResponsiveMenuItem
                  key="watch"
                  onSelect={() => {
                    watch([task], perform)
                  }}
                >
                  {intl.formatMessage(im.watch)}
                </ResponsiveMenuItem>,
              ]),
        ]}
        empty={<EmptyState title={intl.formatMessage(tm.empty)} description={intl.formatMessage(tm.emptyText)} />}
        filters={{
          active,
          title: intl.formatMessage(tm.empty),
          description: intl.formatMessage(tm.emptyText),
          onClear: () => {
            go(inboxSearch('team'))
          },
        }}
      />
      {reassigning ? (
        <ReassignDialog
          count={reassigning.tasks.length}
          onConfirm={(to, reason) =>
            reassigning.perform(
              'REASSIGN',
              reassigning.tasks.map((task) => task.taskId),
              Object.fromEntries(reassigning.tasks.map((task) => [task.taskId, memoName(intl, task.memo)])),
              { to: to.id, reason },
            )
          }
          onClose={() => {
            setReassigning(undefined)
          }}
        />
      ) : null}
    </div>
  )
}
