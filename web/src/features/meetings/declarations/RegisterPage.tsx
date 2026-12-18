import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Clock3, Download, Lock, LogOut, Undo2, type LucideIcon } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  listDeclarationsInfiniteOptions,
  listForumMembersOptions,
  listForumsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { exportDeclarations } from '@/api/generated/sdk.gen'
import type { DeclarationRegisterRowResponse, ListDeclarationsData } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Badge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/toast-context'
import { holds, useMyAccess } from '@/features/access/access'
import { ListFilters } from '@/features/inbox/ListFilters'
import { usePhone } from '@/lib/use-media-query'
import { om, omv } from './officer-messages'
import { itemLabel, originWords, rulingWords, stateWords } from './officers'
import { gm, gmv } from './register-messages'

type State = DeclarationRegisterRowResponse['state']
type Query = NonNullable<ListDeclarationsData['query']>

const STATES: State[] = ['RECUSED', 'AWAITING_RULING', 'TAKING_PART', 'WITHDRAWN']
const OFFICER_SEATS = new Set(['SECRETARY', 'CHAIR', 'VICE_CHAIR'])
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Each state's badge: leaving the room and withdrawn are facts (neutral), waiting asks for a decision. */
const STATE_LOOK: Record<State, { tone: Tone; icon?: LucideIcon }> = {
  RECUSED: { tone: 'neutral', icon: LogOut },
  AWAITING_RULING: { tone: 'warn', icon: Clock3 },
  TAKING_PART: { tone: 'ok' },
  WITHDRAWN: { tone: 'neutral', icon: Undo2 },
}

/** A day (`YYYY-MM-DD`, the meeting's local date), as the reader's locale writes it. */
const dayOf = (locale: string, day: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  )

/**
 * `/declarations` (Phase 4 E04 T8, flow U; 2026-12-16 the Declarations board): the register of declarations of interest
 * across committees, for auditors with oversight access, administrators, and each committee's secretaries and chairs
 * (the server decides; anyone else reads why, and nothing else). The reviewed pages' list kit: dashed filters for the
 * committee, the state, the member (once a committee is chosen) and the meeting's dates, applied at once; Export at the
 * toolbar's end downloads the rows under the filters (rate-limited and audited by the server). The rows, newest first,
 * 50 a batch with Show more: the member with how it was made, the item (its link opens the meeting's declarations), the
 * interest, the decision and the state as a badge; the whole row opens the item's link. On phones one Filters sheet and
 * cards. Titles and interests the reader may not see read "Restricted item" and "(restricted item)".
 */
export function RegisterPage({ forumId: initialForum }: { forumId?: string | undefined }) {
  const intl = useIntl()
  const toast = useToast()
  const phone = usePhone()
  const access = useMyAccess()
  const forums = useQuery(listForumsOptions())
  const [forumId, setForumId] = useState(initialForum ?? '')
  const [userId, setUserId] = useState('')
  const [state, setState] = useState<State | ''>('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [exporting, setExporting] = useState(false)
  const members = useQuery({
    ...listForumMembersOptions({ path: { forumId }, query: { history: true } }),
    enabled: forumId !== '',
  })

  const overseer = holds(access.data, 'forum.read') || holds(access.data, 'forums.manage')
  const committees = (forums.data ?? [])
    .filter((f) => overseer || (f.myRole !== undefined && OFFICER_SEATS.has(f.myRole)) || f.id === forumId)
    .sort((a, b) => a.name.localeCompare(b.name, intl.locale))
  const people = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of members.data ?? []) if (m.person) map.set(m.person.id, m.person.name)
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], intl.locale))
  }, [members.data, intl.locale])

  const query: Query = {
    ...(forumId ? { forumId } : {}),
    ...(DAY.test(from) ? { from } : {}),
    ...(DAY.test(to) ? { to } : {}),
    ...(userId ? { userId } : {}),
    ...(state ? { state } : {}),
  }
  const filtered = Object.keys(query).length > 0
  // The register takes no batch size: the server sends 50 rows a batch.
  const register = useShowMore(
    () => listDeclarationsInfiniteOptions({ query }),
    (page) => ({ items: page.items, next: page.nextCursor }),
  )
  const refused = register.query.isError && isProblem(register.query.error) ? register.query.error.status : undefined

  const clearFilters = () => {
    setForumId('')
    setUserId('')
    setState('')
    setFrom('')
    setTo('')
  }

  const download = async () => {
    setExporting(true)
    try {
      const { data } = await exportDeclarations({ query, parseAs: 'blob', throwOnError: true })
      const url = URL.createObjectURL(data)
      const link = document.createElement('a')
      link.href = url
      link.download = `declarations-${new Date().toISOString().slice(0, 10)}.xlsx`
      link.click()
      URL.revokeObjectURL(url)
      toast.show(intl.formatMessage(gm.exported), 'success')
    } catch (problem) {
      const limited = problemType(problem) === PROBLEM.rateLimited || (isProblem(problem) && problem.status === 429)
      const forbidden = isProblem(problem) && problem.status === 403
      toast.show(intl.formatMessage(limited ? gm.tooMany : forbidden ? gm.forbidden : gm.exportFailed), 'error')
    } finally {
      setExporting(false)
    }
  }

  const header = (
    <PageHeader
      title={<span id="declarations-register-title">{intl.formatMessage(gm.title)}</span>}
      description={intl.formatMessage(gm.lead)}
    />
  )
  // Not one of those the register is for: why, and nothing else (the board's lock panel).
  if (refused === 403) {
    return (
      <section aria-labelledby="declarations-register-title" className="flex flex-col gap-4">
        {header}
        <EmptyState
          icon={Lock}
          title={intl.formatMessage(gm.refusedTitle)}
          description={intl.formatMessage(gm.forbidden)}
        />
      </section>
    )
  }

  const dates =
    from && to
      ? intl.formatMessage(gmv.dates, { from: dayOf(intl.locale, from), to: dayOf(intl.locale, to) })
      : from
        ? intl.formatMessage(gmv.datesFrom, { from: dayOf(intl.locale, from) })
        : to
          ? intl.formatMessage(gmv.datesTo, { to: dayOf(intl.locale, to) })
          : undefined

  const meetingOf = (r: DeclarationRegisterRowResponse) =>
    r.meetingLabel ?? intl.formatMessage(gmv.meetingOf, { committee: r.committee })
  const itemLink = (r: DeclarationRegisterRowResponse) => (
    <Link
      to="/meetings/$meetingId"
      params={{ meetingId: r.meetingId }}
      search={{ tab: 'declarations' }}
      dir="auto"
      className="font-medium text-primary underline-offset-4 hover:underline"
    >
      {itemLabel(intl, r.itemNumber, r.itemTitle)}
    </Link>
  )
  const interest = (r: DeclarationRegisterRowResponse, className: string) =>
    r.nature ? (
      <span dir="auto" className={className}>
        {r.nature}
      </span>
    ) : (
      <span className="text-muted-foreground">{intl.formatMessage(gm.restrictedInterest)}</span>
    )
  const decision = (r: DeclarationRegisterRowResponse) =>
    r.ruling ? (
      <>
        {rulingWords(intl, r.ruling)}
        {r.ruling.note ? <> {intl.formatMessage(omv.rulingNote, { note: r.ruling.note })}</> : null}
      </>
    ) : null
  const origin = (r: DeclarationRegisterRowResponse) =>
    r.correction ? `${originWords(intl, r)} ${intl.formatMessage(om.correction)}` : originWords(intl, r)
  const badge: DataTableColumn<DeclarationRegisterRowResponse> = {
    id: 'state',
    phone: 'badge',
    header: intl.formatMessage(gm.colState),
    cell: ({ row: { original: r } }) => (
      <Badge
        className="whitespace-nowrap"
        tone={STATE_LOOK[r.state].tone}
        {...(STATE_LOOK[r.state].icon ? { icon: STATE_LOOK[r.state].icon } : {})}
      >
        {stateWords(intl, r.state)}
      </Badge>
    ),
  }

  const columns: DataTableColumn<DeclarationRegisterRowResponse>[] = [
    {
      id: 'member',
      rowHeader: true,
      header: intl.formatMessage(gm.colMember),
      cell: ({ row: { original: r } }) => (
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{r.user.name}</span>
          <span className="text-xs text-muted-foreground">{originWords(intl, r)}</span>
          {r.correction ? (
            <span className="text-xs text-muted-foreground">{intl.formatMessage(om.correction)}</span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'item',
      phone: 'title',
      header: intl.formatMessage(gm.colItem),
      cell: ({ row: { original: r } }) => (
        <span className="flex flex-col gap-0.5">
          {itemLink(r)}
          <span className="text-xs text-muted-foreground">
            {intl.formatMessage(gmv.where, { meeting: meetingOf(r), date: dayOf(intl.locale, r.meetingDate) })}
          </span>
        </span>
      ),
    },
    {
      id: 'interest',
      header: intl.formatMessage(gm.colInterest),
      cell: ({ row: { original: r } }) => interest(r, 'line-clamp-3 whitespace-pre-line'),
    },
    {
      id: 'decision',
      header: intl.formatMessage(gm.colDecision),
      cell: ({ row: { original: r } }) =>
        decision(r) ?? <span className="text-muted-foreground">{intl.formatMessage(gm.noDecision)}</span>,
    },
    badge,
  ]

  // The phone card (the DeclarationsPhone board): the item as its title and the state at its end, then the member,
  // meeting and day; the interest; the decision; how it was made.
  const cards: DataTableColumn<DeclarationRegisterRowResponse>[] = [
    {
      id: 'item',
      phone: 'title',
      header: intl.formatMessage(gm.colItem),
      cell: ({ row: { original: r } }) => itemLink(r),
    },
    badge,
    {
      id: 'member',
      phone: { line: 1 },
      header: intl.formatMessage(gm.colMember),
      cell: ({ row: { original: r } }) => r.user.name,
    },
    {
      id: 'meeting',
      phone: { line: 1 },
      header: intl.formatMessage(gm.colItem),
      cell: ({ row: { original: r } }) => meetingOf(r),
    },
    {
      id: 'date',
      phone: { line: 1 },
      header: intl.formatMessage(gm.meetingDate),
      cell: ({ row: { original: r } }) => dayOf(intl.locale, r.meetingDate),
    },
    {
      id: 'interest',
      phone: { line: 2 },
      header: intl.formatMessage(gm.colInterest),
      cell: ({ row: { original: r } }) => interest(r, 'line-clamp-3 whitespace-pre-line text-sm text-foreground'),
    },
    {
      id: 'decision',
      phone: { line: 3 },
      header: intl.formatMessage(gm.colDecision),
      cell: ({ row: { original: r } }) => {
        const words = decision(r)
        return words ? <span className="text-foreground">{words}</span> : null
      },
    },
    {
      id: 'origin',
      phone: { line: 4 },
      header: intl.formatMessage(gm.colMember),
      cell: ({ row: { original: r } }) => origin(r),
    },
  ]

  return (
    <section aria-labelledby="declarations-register-title" className="flex flex-col gap-4">
      {header}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <ListFilters
          label={intl.formatMessage(gm.filters)}
          filters={[
            {
              id: 'committee',
              label: intl.formatMessage(gm.committee),
              kind: 'one',
              options: committees.map((f) => ({ value: f.id, label: f.name })),
              value: forumId ? [forumId] : [],
              onChange: (values) => {
                setForumId(values[values.length - 1] ?? '')
                // Another committee has other members.
                setUserId('')
              },
              none: intl.formatMessage(gm.noCommittees),
              className: 'w-72',
            },
            {
              id: 'state',
              label: intl.formatMessage(gm.state),
              kind: 'one',
              options: STATES.map((s) => ({ value: s, label: stateWords(intl, s) })),
              value: state ? [state] : [],
              onChange: (values) => {
                setState(STATES.find((s) => s === values[values.length - 1]) ?? '')
              },
              className: 'w-64',
            },
            // The members are a committee's: the filter comes once a committee is chosen.
            ...(forumId
              ? [
                  {
                    id: 'member',
                    label: intl.formatMessage(gm.member),
                    kind: 'one' as const,
                    options: people.map(([id, name]) => ({ value: id, label: name })),
                    value: userId ? [userId] : [],
                    onChange: (values: string[]) => {
                      setUserId(values[values.length - 1] ?? '')
                    },
                    none: intl.formatMessage(gm.noMembers),
                    className: 'w-72',
                  },
                ]
              : []),
          ]}
          custom={[
            {
              id: 'dates',
              label: intl.formatMessage(gm.meetingDate),
              value: dates,
              onClear: () => {
                setFrom('')
                setTo('')
              },
              render: () => <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />,
              className: 'w-72',
            },
          ]}
          showLabel={intl.formatMessage(gm.show)}
          onClear={clearFilters}
        />
        <Button variant="outline" className="ms-auto" disabled={exporting} onClick={() => void download()}>
          <Download aria-hidden="true" />
          {intl.formatMessage(gm.export)}
        </Button>
      </div>
      <div className="flex flex-wrap justify-between gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <p>{intl.formatMessage(gm.order)}</p>
        <p>{intl.formatMessage(gm.exportNote)}</p>
      </div>
      {refused === 404 ? (
        <p role="alert" className="rounded-md border p-4 text-lg">
          {intl.formatMessage(gm.notFound)}
        </p>
      ) : (
        <DataTable
          caption={intl.formatMessage(gm.caption)}
          columns={phone ? cards : columns}
          getRowId={(r) => r.id}
          {...register.table}
          empty={
            <EmptyState title={intl.formatMessage(gm.empty)} {...(filtered ? { onClearFilters: clearFilters } : {})} />
          }
        />
      )}
    </section>
  )
}

/** The meeting's dates: from and to, each a day or none; the list follows each change. */
function DateRange({
  from,
  to,
  onFrom,
  onTo,
}: {
  from: string
  to: string
  onFrom: (day: string) => void
  onTo: (day: string) => void
}) {
  const intl = useIntl()
  const fromId = useId()
  const toId = useId()
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={fromId}>{intl.formatMessage(gm.from)}</Label>
        <DatePicker id={fromId} value={from} onChange={onFrom} {...(to ? { max: to } : {})} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={toId}>{intl.formatMessage(gm.to)}</Label>
        <DatePicker id={toId} value={to} onChange={onTo} {...(from ? { min: from } : {})} />
      </div>
    </div>
  )
}
