import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Users } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getPositionOptions } from '@/api/generated/@tanstack/react-query.gen'
import {
  assignPosition,
  cancelAssignment,
  closePosition,
  createReportingLine,
  updateAssignment,
  updatePosition,
  updateReportingLine,
} from '@/api/generated/sdk.gen'
import type { OrgAssignment, OrgPositionDetail } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { RowActions } from '@/components/page/RowActions'
import { EmptyState, LoadingState, pageStateFor } from '@/components/page/States'
import { Badge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { HistoryList } from './HistoryList'
import { CancelRecordDialog, DateDialog, PickAndDateDialog, PositionFormDialog } from './OrgDialogs'
import { useTerms } from '@/features/terms/terms'
import { isStale, om, omt, omv } from './org-messages'

type Pending =
  | { kind: 'edit' }
  | { kind: 'close' }
  | { kind: 'assign' }
  | { kind: 'line' }
  | { kind: 'end'; assignment: OrgAssignment }
  | { kind: 'cancel'; assignment: OrgAssignment }

function phase(a: OrgAssignment, on: string): { label: 'cancelled' | 'upcoming' | 'past' | 'current'; tone: Tone } {
  if (a.status === 'CANCELLED') return { label: 'cancelled', tone: 'neutral' }
  if (a.validFrom > on) return { label: 'upcoming', tone: 'info' }
  if (a.validTo && a.validTo <= on) return { label: 'past', tone: 'neutral' }
  return { label: 'current', tone: 'ok' }
}

/** Who holds the position today, or since when it has been vacant (the newest ended assignment), or none if closed. */
function holding(detail: OrgPositionDetail) {
  const now = detail.today
  const live = detail.assignments.filter((a) => a.status === 'ACTIVE')
  const current = live.find((a) => a.validFrom <= now && (!a.validTo || a.validTo > now))
  const ended = live
    .filter((a): a is OrgAssignment & { validTo: string } => !!a.validTo && a.validTo <= now)
    .sort((a, b) => b.validTo.localeCompare(a.validTo))[0]
  return { current, vacantSince: ended?.validTo }
}

/** A term and its value, as the board's facts under the title (Held by, Reports to, Unit). */
function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b px-4 py-3 last:border-b-0 sm:flex-row sm:items-start sm:gap-4">
      <dt className="text-meta font-medium text-muted-foreground sm:w-28 sm:shrink-0 sm:pt-0.5">{term}</dt>
      <dd className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm">{children}</dd>
    </div>
  )
}

/**
 * `/org/positions/$positionId` (redesign E06 T8, design §4.7; the `Position` and `PositionPhone` boards): code, unit
 * path, who holds it or since when it is vacant, whom it reports to (a link to that position), who held it when, and its
 * history in words.
 */
export function PositionPage({ positionId }: { positionId: string }) {
  const intl = useIntl()
  const phone = usePhone()
  const terms = useTerms()
  const queryClient = useQueryClient()
  const access = useMyAccess()
  const detail = useQuery(getPositionOptions({ path: { id: positionId } }))
  const [pending, setPending] = useState<Pending>()
  if (detail.isPending) return <LoadingState />
  if (detail.isError) return pageStateFor(detail.error, { onRetry: () => void detail.refetch() })
  const { position, unit, unitPath, assignments, reportingLines, canManage } = detail.data
  // The organisation's date, not the browser's: a day apart around midnight when their zones differ.
  const now = detail.data.today
  const open = !position.validTo
  const manage = canManage && open
  const refresh = () => queryClient.invalidateQueries()
  const day = (d: string) => intl.formatDate(d, { dateStyle: 'medium' })
  const currentLine = reportingLines.find(
    (l) => l.status === 'ACTIVE' && l.validFrom <= now && (!l.validTo || l.validTo > now),
  )
  const { current, vacantSince } = holding(detail.data)

  const rowActions = (a: OrgAssignment) => {
    if (!canManage || a.status !== 'ACTIVE') return []
    return [
      ...(!a.validTo || a.validTo > now
        ? [
            {
              label: intl.formatMessage(om.end),
              run: () => {
                setPending({ kind: 'end', assignment: a })
              },
            },
          ]
        : []),
      {
        label: intl.formatMessage(om.cancelAssignment),
        destructive: true,
        run: () => {
          setPending({ kind: 'cancel', assignment: a })
        },
      },
    ]
  }

  const columns: DataTableColumn<OrgAssignment>[] = [
    {
      id: 'person',
      phone: 'title',
      header: intl.formatMessage(om.colPerson),
      cell: ({ row }) => <span className="font-medium">{row.original.person.displayName}</span>,
    },
    {
      id: 'from',
      phone: 'meta',
      header: intl.formatMessage(om.colFrom),
      cell: ({ row }) => day(row.original.validFrom),
    },
    {
      id: 'until',
      phone: 'meta',
      header: intl.formatMessage(om.colUntil),
      cell: ({ row }) => (row.original.validTo ? day(row.original.validTo) : intl.formatMessage(om.ongoing)),
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(om.colStatus),
      cell: ({ row }) => {
        const p = phase(row.original, now)
        return <Badge tone={p.tone}>{intl.formatMessage(om[p.label])}</Badge>
      },
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(om.colActions)}</span>,
      // One ⋯ menu at the row's end on every screen, Cancel last and in red (owner feedback 2026-12-19).
      cell: ({ row }) => {
        const actions = rowActions(row.original)
        if (actions.length === 0) return null
        const plain = actions.filter((a) => !a.destructive)
        const ending = actions.filter((a) => a.destructive)
        const item = (a: (typeof actions)[number]) => (
          <ResponsiveMenuItem key={a.label} destructive={a.destructive ?? false} onSelect={a.run}>
            {a.label}
          </ResponsiveMenuItem>
        )
        return (
          <RowActions>
            <ResponsiveMenu label={intl.formatMessage(omv.rowActions, { name: row.original.person.displayName })}>
              {plain.map(item)}
              {plain.length > 0 && ending.length > 0 ? <ResponsiveMenuSeparator /> : null}
              {ending.map(item)}
            </ResponsiveMenu>
          </RowActions>
        )
      },
    },
  ]

  const assign = (
    <Button
      className={phone ? 'w-full' : undefined}
      onClick={() => {
        setPending({ kind: 'assign' })
      }}
    >
      {intl.formatMessage(om.assign)}
    </Button>
  )
  const headerActions = manage ? (
    phone ? (
      <ResponsiveMenu label={intl.formatMessage(omt.moreForPosition, terms)} size="icon" outline>
        <ResponsiveMenuItem
          onSelect={() => {
            setPending({ kind: 'edit' })
          }}
        >
          {intl.formatMessage(om.edit)}
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          onSelect={() => {
            setPending({ kind: 'close' })
          }}
        >
          {intl.formatMessage(om.close)}
        </ResponsiveMenuItem>
      </ResponsiveMenu>
    ) : (
      <>
        {assign}
        <Button
          variant="outline"
          onClick={() => {
            setPending({ kind: 'edit' })
          }}
        >
          {intl.formatMessage(om.edit)}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setPending({ kind: 'close' })
          }}
        >
          {intl.formatMessage(om.close)}
        </Button>
      </>
    )
  ) : undefined

  return (
    <section aria-labelledby="position-title">
      <BackLink to="/org" search={{ unit: unit.id }}>
        {intl.formatMessage(omv.backToUnit, { unit: unit.name })}
      </BackLink>
      <PageHeader
        title={<span id="position-title">{position.title}</span>}
        status={
          <>
            {position.head ? <Badge tone="muted">{intl.formatMessage(om.head)}</Badge> : null}
            {open ? null : <Badge tone="neutral">{intl.formatMessage(om.closed)}</Badge>}
          </>
        }
        description={[
          ...(position.code ? [intl.formatMessage(omv.codeValue, { code: position.code })] : []),
          open
            ? intl.formatMessage(omv.since, { date: day(position.validFrom) })
            : intl.formatMessage(omv.closedOn, { date: day(position.validTo ?? position.validFrom) }),
        ].join(' · ')}
        actions={headerActions}
      />
      {manage && phone ? <div className="mb-5">{assign}</div> : null}

      <dl className="mb-6 rounded-lg border bg-card">
        <Fact term={intl.formatMessage(om.colHolder)}>
          {!open ? (
            <span className="text-muted-foreground">{intl.formatMessage(om.nobody)}</span>
          ) : current ? (
            <>
              <span className="font-medium">{current.person.displayName}</span>
              <span className="text-meta text-muted-foreground">
                {intl.formatMessage(omv.since, { date: day(current.validFrom) })}
              </span>
            </>
          ) : (
            <>
              <Badge tone="warn">{intl.formatMessage(om.vacant)}</Badge>
              {vacantSince ? (
                <span className="text-meta text-muted-foreground">
                  {intl.formatMessage(omv.vacantSince, { date: day(vacantSince) })}
                </span>
              ) : null}
            </>
          )}
        </Fact>
        <Fact term={intl.formatMessage(om.reportsTo)}>
          {currentLine ? (
            <>
              <Link
                to="/org/positions/$positionId"
                params={{ positionId: currentLine.reportsTo.id }}
                className="font-medium underline-offset-4 hover:underline"
              >
                {currentLine.reportsTo.title}
              </Link>
              <span className="text-meta text-muted-foreground">
                {intl.formatMessage(omv.since, { date: day(currentLine.validFrom) })}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">{intl.formatMessage(om.reportsToNone)}</span>
          )}
          {manage ? (
            <Button
              variant="outline"
              size="sm"
              className="sm:ms-auto"
              onClick={() => {
                setPending({ kind: 'line' })
              }}
            >
              {intl.formatMessage(om.changeLine)}
            </Button>
          ) : null}
        </Fact>
        <Fact term={intl.formatMessage(om.unit)}>
          <Link to="/org" search={{ unit: unit.id }} className="font-medium underline-offset-4 hover:underline">
            {unit.name}
          </Link>
          {unitPath.length > 0 ? (
            <span className="text-meta text-muted-foreground">
              {[...unitPath.map((u) => u.name), unit.name].join(' › ')}
            </span>
          ) : null}
        </Fact>
      </dl>

      <section aria-labelledby="position-holders">
        <h2 id="position-holders" className="mb-2 text-base font-semibold">
          {intl.formatMessage(om.holders)}
        </h2>
        <DataTable
          caption={intl.formatMessage(om.holdersCaption)}
          columns={columns}
          rows={assignments}
          getRowId={(a) => a.id}
          state="ready"
          empty={
            <EmptyState
              icon={Users}
              title={intl.formatMessage(om.noHolders)}
              description={intl.formatMessage(om.noHoldersLead)}
            />
          }
        />
      </section>

      <HistoryList
        type="position"
        id={position.id}
        visible={canManage || holds(access.data, PERMISSION.auditRead)}
        names={{
          person: (id) => assignments.find((a) => a.id === id)?.person.displayName,
          reportsTo: (id) => reportingLines.find((l) => l.id === id)?.reportsTo.title,
        }}
      />
      {pending ? (
        <PositionActions
          detail={detail.data}
          pending={pending}
          currentLineId={currentLine?.id}
          onClose={() => {
            setPending(undefined)
          }}
          onDone={refresh}
        />
      ) : null}
    </section>
  )
}

function PositionActions({
  detail,
  pending,
  currentLineId,
  onClose,
  onDone,
}: {
  detail: OrgPositionDetail
  pending: Pending
  currentLineId?: string
  onClose: () => void
  onDone: () => Promise<unknown>
}) {
  const intl = useIntl()
  const { position, reportingLines } = detail
  const now = detail.today
  const [key] = useState(() => ({ 'Idempotency-Key': newIdempotencyKey() }))
  // After a lost race (412) the page reloads what it shows, then the dialog says so (research Q8).
  const after = async <T,>(call: () => Promise<T>) => {
    try {
      const result = await call()
      await onDone()
      return result
    } catch (error) {
      if (isStale(error)) await onDone()
      throw error
    }
  }
  const ifMatch = (version: number) => ({ 'If-Match': `"${String(version)}"` })

  switch (pending.kind) {
    case 'edit':
      return (
        <PositionFormDialog
          title={intl.formatMessage(om.editPosition)}
          initial={{ title: position.title, ...(position.code ? { code: position.code } : {}), head: position.head }}
          onSave={(body) =>
            after(() =>
              updatePosition({
                path: { id: position.id },
                headers: ifMatch(position.version),
                body,
                throwOnError: true,
              }),
            )
          }
          onClose={onClose}
        />
      )
    case 'close':
      return (
        <DateDialog
          initial={now}
          title={intl.formatMessage(omv.closeTitle, { name: position.title })}
          description={intl.formatMessage(om.closeLead)}
          label={intl.formatMessage(om.closeDate)}
          submitLabel={intl.formatMessage(om.close)}
          onSave={(validTo) =>
            after(() =>
              closePosition({
                path: { id: position.id },
                headers: ifMatch(position.version),
                body: { validTo },
                throwOnError: true,
              }),
            )
          }
          onClose={onClose}
        />
      )
    case 'assign':
      return (
        <PickAndDateDialog
          initial={now}
          title={intl.formatMessage(omv.assignTitle, { position: position.title })}
          kind="user"
          pickLabel={intl.formatMessage(om.person)}
          submitLabel={intl.formatMessage(om.assign)}
          onSave={(person, validFrom) =>
            after(() =>
              assignPosition({
                path: { id: position.id },
                headers: key,
                body: { userId: person.id, validFrom },
                throwOnError: true,
              }),
            )
          }
          onClose={onClose}
        />
      )
    case 'line':
      return (
        <PickAndDateDialog
          initial={now}
          title={intl.formatMessage(omv.lineTitle, { position: position.title })}
          description={intl.formatMessage(om.lineLead)}
          kind="position"
          pickLabel={intl.formatMessage(om.linePosition)}
          submitLabel={intl.formatMessage(om.save)}
          onSave={(target, validFrom) =>
            after(async () => {
              // The current line ends where the new one starts: two calls, as before.
              const current = reportingLines.find((l) => l.id === currentLineId)
              if (current) {
                await updateReportingLine({
                  path: { id: current.id },
                  headers: ifMatch(current.version),
                  body: { validFrom: current.validFrom, validTo: validFrom },
                  throwOnError: true,
                })
              }
              return createReportingLine({
                path: { id: position.id },
                headers: key,
                body: { reportsToPositionId: target.id, validFrom },
                throwOnError: true,
              })
            })
          }
          onClose={onClose}
        />
      )
    case 'end':
      return (
        <DateDialog
          initial={now}
          title={intl.formatMessage(omv.endTitle, { name: pending.assignment.person.displayName })}
          label={intl.formatMessage(om.endDate)}
          submitLabel={intl.formatMessage(om.end)}
          onSave={(validTo) =>
            after(() =>
              updateAssignment({
                path: { id: pending.assignment.id },
                headers: ifMatch(pending.assignment.version),
                body: { validFrom: pending.assignment.validFrom, validTo },
                throwOnError: true,
              }),
            )
          }
          onClose={onClose}
        />
      )
    case 'cancel':
      return (
        <CancelRecordDialog
          name={pending.assignment.person.displayName}
          onConfirm={() =>
            after(() =>
              cancelAssignment({
                path: { id: pending.assignment.id },
                headers: ifMatch(pending.assignment.version),
                throwOnError: true,
              }),
            )
          }
          onClose={onClose}
        />
      )
  }
}
