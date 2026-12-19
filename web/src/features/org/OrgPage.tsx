import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Briefcase, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  getOrgUnitOptions,
  listLegalEntitiesOptions,
  listOrgUnitsOptions,
  listUnitPositionsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  closeOrgUnit,
  createLegalEntity,
  createOrgUnit,
  createPosition,
  moveOrgUnit,
  updateOrgUnit,
} from '@/api/generated/sdk.gen'
import type { OrgPositionWithHolder, OrgUnit, OrgUnitDetail } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/page/States'
import { TreePanel, type TreeNode } from '@/components/page/TreePanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { SearchField } from '@/components/ui/search-field'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { HistoryList } from './HistoryList'
import { DateDialog, MoveUnitDialog, PositionFormDialog, UnitFormDialog } from './OrgDialogs'
import { isStale, om, omc, omt, omv } from './org-messages'
import { titleLink } from '@/components/ui/link-styles'

type Pending = 'addUnit' | 'addRoot' | 'addEntity' | 'rename' | 'move' | 'close' | 'addPosition'

/** A link that looks like one, as on the lists (2026-12-17): always underlined, darker on hover. */
const LINK = 'underline decoration-border-strong underline-offset-4 hover:decoration-foreground'

function buildTree(units: OrgUnit[]): TreeNode[] {
  const children = new Map<string | null, OrgUnit[]>()
  for (const u of units) children.set(u.parentId ?? null, [...(children.get(u.parentId ?? null) ?? []), u])
  const known = new Set(units.map((u) => u.id))
  const node = (u: OrgUnit): TreeNode => ({ id: u.id, label: u.name, children: (children.get(u.id) ?? []).map(node) })
  // Roots: units without a parent, or whose parent is not in the list (closed, or outside the requested date).
  return units.filter((u) => !u.parentId || !known.has(u.parentId)).map(node)
}

/** After a lost race (412) the page reloads what it shows, then the dialog says so (research Q8). */
async function reloading<T>(call: Promise<T>, reload: () => Promise<unknown>): Promise<T> {
  try {
    const result = await call
    await reload()
    return result
  } catch (error) {
    if (isStale(error)) await reload()
    throw error
  }
}

/**
 * `/org` (redesign E06 T8, design §4.7; the `Org` and `OrgPhone` boards): the units tree beside the chosen unit's panel.
 * With no unit in the address it opens the first top unit (decision 12). On phones there is no tree: Find a unit, the
 * unit's path as links and its sub-units to drill into. Since 2026-12-17 (the Organisation board redrawn) the positions,
 * the path and the sub-units are underlined links, and the units panel stays in view and scrolls on its own.
 */
export function OrgPage({ selected }: { selected?: string }) {
  const intl = useIntl()
  const terms = useTerms()
  const phone = usePhone()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const units = useQuery(listOrgUnitsOptions())
  const entities = useQuery(listLegalEntitiesOptions())
  const access = useMyAccess()
  const [filter, setFilter] = useState('')
  // Another unit opened (the tree, the path, a sub-unit, Back): the words found it, so they go.
  const [shown, setShown] = useState(selected)
  if (shown !== selected) {
    setShown(selected)
    setFilter('')
  }
  const [pending, setPending] = useState<Pending>()
  const treeBox = useRef<HTMLDivElement>(null)
  const tree = useMemo(() => buildTree(units.data ?? []), [units.data])
  // The roots and every ancestor of the selected unit start open, so the selection is always in view.
  const expanded = useMemo(() => {
    const byId = new Map((units.data ?? []).map((u) => [u.id, u]))
    const open = tree.map((n) => n.id)
    for (let u = selected ? byId.get(selected) : undefined; u?.parentId; u = byId.get(u.parentId)) open.push(u.parentId)
    return open
  }, [tree, units.data, selected])
  const tenantWideManage = access.data?.permissions.some((p) => p.key === PERMISSION.orgManage && p.tenantWide) ?? false
  const select = (id: string) => {
    setFilter('')
    void navigate({ to: '/org', search: { unit: id } })
  }
  // The chosen unit in view inside the panel, which scrolls on its own.
  useEffect(() => {
    const chosen = treeBox.current?.querySelector('[aria-selected="true"]')
    // Not in every browser-like test runner.
    if (chosen && 'scrollIntoView' in chosen) chosen.scrollIntoView({ block: 'nearest' })
  }, [selected, units.data])
  const refresh = () => queryClient.invalidateQueries()

  // No unit in the address: the first top unit, and the address says so (replaced, so Back leaves the page).
  const first = tree[0]?.id
  useEffect(() => {
    if (!selected && first) void navigate({ to: '/org', search: { unit: first }, replace: true })
  }, [selected, first, navigate])

  const matches = filter.trim()
    ? (units.data ?? []).filter((u) =>
        `${u.name} ${u.code}`.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()),
      )
    : undefined
  const entity = entities.data?.[0]

  const headerActions = (
    <>
      {!entity && holds(access.data, PERMISSION.legalEntitiesManage) ? (
        <Button
          onClick={() => {
            setPending('addEntity')
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(om.addEntity)}
        </Button>
      ) : null}
      {entity && tenantWideManage ? (
        <Button
          onClick={() => {
            setPending('addRoot')
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(omt.addRoot, terms)}
        </Button>
      ) : null}
    </>
  )

  // Every list's search box (owner feedback 2026-12-19); the whole width of the tree's panel.
  const find = (
    <SearchField
      aria-label={intl.formatMessage(omt.filter, terms)}
      placeholder={intl.formatMessage(om.filterPlaceholder)}
      value={filter}
      onChange={(e) => {
        setFilter(e.target.value)
      }}
      className="sm:w-full"
    />
  )
  const found = matches ? (
    matches.length === 0 ? (
      <p className="px-2 py-1 text-sm text-muted-foreground">{intl.formatMessage(omt.noMatch, terms)}</p>
    ) : (
      <ul className="flex flex-col gap-0.5">
        {matches.map((u) => (
          <li key={u.id}>
            <button
              type="button"
              onClick={() => {
                select(u.id)
              }}
              className="w-full rounded-md px-2 py-1.5 text-start text-sm hover:bg-accent/60 touch:min-h-11"
            >
              {intl.formatMessage(omv.unitWithCode, { name: u.name, code: u.code })}
            </button>
          </li>
        ))}
      </ul>
    )
  ) : null

  const panel = selected ? (
    <UnitPanel id={selected} units={units.data ?? []} phone={phone} onAction={setPending} />
  ) : null

  return (
    <section aria-labelledby="org-title">
      <PageHeader
        title={<span id="org-title">{intl.formatMessage(om.title)}</span>}
        description={intl.formatMessage(omt.lead, terms)}
        actions={headerActions}
      />
      {units.isPending ? (
        <LoadingState />
      ) : units.isError ? (
        <ErrorState error={units.error} onRetry={() => void units.refetch()} />
      ) : tree.length === 0 ? (
        <EmptyState title={intl.formatMessage(omt.empty, terms)} description={intl.formatMessage(om.emptyLead)} />
      ) : phone ? (
        <div className="flex flex-col gap-4">
          {find}
          {found}
          {panel}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(15rem,17.5rem)_1fr]">
          {/* In view while the unit scrolls (under the shell's 3rem header), the tree scrolling on its own. */}
          <aside className="flex flex-col gap-3 self-start rounded-lg border p-3 lg:sticky lg:top-16 lg:max-h-[calc(100dvh-5rem)]">
            {find}
            <div ref={treeBox} className="-m-1 min-h-0 overflow-y-auto p-1">
              {found ?? (
                <TreePanel
                  key={selected}
                  label={intl.formatMessage(omt.treeLabel, terms)}
                  nodes={tree}
                  selectedId={selected}
                  onSelect={select}
                  defaultExpanded={expanded}
                />
              )}
            </div>
          </aside>
          <div className="min-w-0">{panel}</div>
        </div>
      )}
      {pending ? (
        <UnitActions
          pending={pending}
          selected={selected}
          units={units.data ?? []}
          entityId={entity?.id}
          onClose={() => {
            setPending(undefined)
          }}
          onDone={refresh}
          onCreated={select}
        />
      ) : null}
    </section>
  )
}

/** The unit's ancestors as links, then its own name (the board's "Head Office › Credit Risk"). */
function UnitPath({ path, name }: { path: OrgUnit[]; name: string }) {
  const intl = useIntl()
  return (
    <nav aria-label={intl.formatMessage(om.unitPath)} className="mb-1">
      <ol className="flex flex-wrap items-center gap-1.5 text-meta text-muted-foreground">
        {path.map((p) => (
          <li key={p.id} className="flex items-center gap-1.5 after:content-['›'] rtl:after:content-['‹']">
            <Link to="/org" search={{ unit: p.id }} className={`${LINK} hover:text-foreground touch:py-2`}>
              {p.name}
            </Link>
          </li>
        ))}
        <li>
          <span aria-current="page" className="text-foreground">
            {name}
          </span>
        </li>
      </ol>
    </nav>
  )
}

/** Labelled values joined by "·" (E06-D18: no counted terms), the dot drawn by CSS as in `DataTable`'s lines. */
const JOINED = "flex flex-wrap items-center gap-x-1.5 gap-y-0.5 [&>*~*]:before:me-1.5 [&>*~*]:before:content-['·']"

function MetaLine({ items }: { items: ReactNode[] }) {
  return (
    <p className={`${JOINED} text-meta text-muted-foreground`}>
      {items.map((item, i) => (
        <span key={i}>{item}</span>
      ))}
    </p>
  )
}

function UnitPanel({
  id,
  units,
  phone,
  onAction,
}: {
  id: string
  units: OrgUnit[]
  phone: boolean
  onAction: (action: Pending) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const access = useMyAccess()
  const detail = useQuery(getOrgUnitOptions({ path: { id } }))
  const positions = useQuery(listUnitPositionsOptions({ path: { id } }))
  if (detail.isPending) return <LoadingState rows={3} />
  if (detail.isError) return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
  const { unit, path, canManage } = detail.data
  const open = !unit.validTo
  const manage = canManage && open
  const rows = positions.data ?? []
  const vacant = rows.filter((p) => !p.holder).length
  const subUnits = units.filter((u) => u.parentId === unit.id)
  const byId = new Map(units.map((u) => [u.id, u.name]))

  const columns: DataTableColumn<OrgPositionWithHolder>[] = [
    {
      id: 'position',
      phone: 'title',
      header: intl.formatMessage(om.colPosition),
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <Link
              to="/org/positions/$positionId"
              params={{ positionId: row.original.position.id }}
              className={titleLink}
            >
              {row.original.position.title}
            </Link>
            {/* A label, not a state: no icon. */}
            {row.original.position.head ? <Badge tone="muted">{intl.formatMessage(om.head)}</Badge> : null}
          </span>
          {row.original.position.code ? (
            <span className="text-xs text-muted-foreground">{row.original.position.code}</span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'holder',
      phone: 'meta',
      header: intl.formatMessage(om.colHolder),
      cell: ({ row }) =>
        row.original.holder ? (
          row.original.holder.displayName
        ) : (
          <Badge tone="warn">{intl.formatMessage(om.vacant)}</Badge>
        ),
    },
    {
      id: 'since',
      phone: 'meta',
      header: intl.formatMessage(om.colSince),
      // The date alone under the Since heading; "Since 1 Mar 2023" on a phone's card.
      cell: ({ row }) => {
        const since = row.original.holderSince
        if (!since) return '–'
        const date = intl.formatDate(since, { dateStyle: 'medium' })
        return phone ? intl.formatMessage(omv.since, { date }) : <span className="whitespace-nowrap">{date}</span>
      },
    },
  ]

  // The unit's own action, beside its ⋯ menu: outline, so the page header's "Add top unit" stays the one solid button
  // (owner feedback 2026-12-19).
  const addPosition = (
    <Button
      variant="outline"
      onClick={() => {
        onAction('addPosition')
      }}
    >
      <Plus aria-hidden="true" />
      {intl.formatMessage(omt.addPosition, terms)}
    </Button>
  )
  const more = (
    <ResponsiveMenu label={intl.formatMessage(omt.moreForUnit, terms)} size="icon" outline>
      <ResponsiveMenuItem
        onSelect={() => {
          onAction('addUnit')
        }}
      >
        {intl.formatMessage(omt.addUnit, terms)}
      </ResponsiveMenuItem>
      <ResponsiveMenuItem
        onSelect={() => {
          onAction('rename')
        }}
      >
        {intl.formatMessage(om.rename)}
      </ResponsiveMenuItem>
      {path.length > 0 ? (
        <ResponsiveMenuItem
          onSelect={() => {
            onAction('move')
          }}
        >
          {intl.formatMessage(om.move)}
        </ResponsiveMenuItem>
      ) : null}
      <ResponsiveMenuItem
        onSelect={() => {
          onAction('close')
        }}
      >
        {intl.formatMessage(om.close)}
      </ResponsiveMenuItem>
    </ResponsiveMenu>
  )

  return (
    <article aria-labelledby="unit-title" className="flex flex-col gap-6">
      <div>
        <UnitPath path={path} name={unit.name} />
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-[1_1_16rem]">
            <h2 id="unit-title" className="flex flex-wrap items-center gap-2 text-base font-semibold">
              {unit.name}
              {open ? null : <Badge tone="neutral">{intl.formatMessage(om.closed)}</Badge>}
            </h2>
            <MetaLine
              items={[
                intl.formatMessage(omv.codeValue, { code: unit.code }),
                open
                  ? intl.formatMessage(omv.since, { date: intl.formatDate(unit.validFrom, { dateStyle: 'medium' }) })
                  : intl.formatMessage(omv.closedOn, {
                      date: intl.formatDate(unit.validTo ?? unit.validFrom, { dateStyle: 'medium' }),
                    }),
                ...(positions.data
                  ? [
                      intl.formatMessage(omc.positionsCount, { ...terms, count: intl.formatNumber(rows.length) }),
                      ...(vacant > 0
                        ? [intl.formatMessage(omc.vacantCount, { count: intl.formatNumber(vacant) })]
                        : []),
                    ]
                  : []),
              ]}
            />
          </div>
          {manage ? (
            <div className="flex items-center gap-2">
              {phone ? null : addPosition}
              {more}
            </div>
          ) : null}
        </div>
      </div>

      <section aria-labelledby="unit-positions">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 id="unit-positions" className="text-sm font-semibold">
            {intl.formatMessage(omt.positions, terms)}
          </h3>
          {manage && phone ? addPosition : null}
        </div>
        <DataTable
          caption={intl.formatMessage(omt.positionsCaption, terms)}
          columns={columns}
          rows={rows}
          getRowId={(p) => p.position.id}
          state={positions.isPending ? 'loading' : positions.isError ? 'error' : 'ready'}
          error={{ error: positions.error, onRetry: () => void positions.refetch() }}
          empty={
            <EmptyState
              icon={Briefcase}
              title={intl.formatMessage(omt.noPositions, terms)}
              description={intl.formatMessage(omt.noPositionsLead, terms)}
            />
          }
        />
      </section>

      {subUnits.length > 0 ? (
        <section aria-labelledby="unit-subunits">
          <h3 id="unit-subunits" className="mb-2 text-sm font-semibold">
            {intl.formatMessage(omt.subUnits, terms)}
          </h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {subUnits.map((s) => {
              const inside = units.filter((u) => u.parentId === s.id).length
              return (
                <li key={s.id}>
                  <Link
                    to="/org"
                    search={{ unit: s.id }}
                    className="flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-start hover:bg-muted touch:min-h-11"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className={`w-fit text-sm ${titleLink}`}>{s.name}</span>
                      <span className={`${JOINED} text-xs text-muted-foreground`}>
                        <span>{s.code}</span>
                        {inside > 0 ? (
                          <span>
                            {intl.formatMessage(omc.subUnitsCount, { ...terms, count: intl.formatNumber(inside) })}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      <HistoryList
        type="unit"
        id={unit.id}
        visible={canManage || holds(access.data, PERMISSION.auditRead)}
        names={{ unit: (unitId) => byId.get(unitId) }}
      />
    </article>
  )
}

function UnitActions({
  pending,
  selected,
  units,
  entityId,
  onClose,
  onDone,
  onCreated,
}: {
  pending: Pending
  selected?: string
  units: OrgUnit[]
  entityId?: string
  onClose: () => void
  onDone: () => Promise<unknown>
  onCreated: (id: string) => void
}) {
  const intl = useIntl()
  const unit = units.find((u) => u.id === selected)
  // The organisation's today (the unit panel has read it): the browser's calendar may be a day off.
  const detail: OrgUnitDetail | undefined = useQuery({
    ...getOrgUnitOptions({ path: { id: selected ?? '' } }),
    enabled: !!selected,
  }).data
  const orgToday = detail?.today
  const ifMatch = unit ? { 'If-Match': `"${String(unit.version)}"` } : undefined
  // One key per dialog: a double click or a retry after a lost response creates the object once.
  const [key] = useState(() => ({ 'Idempotency-Key': newIdempotencyKey() }))
  const after = <T,>(call: Promise<T>) => reloading(call, onDone)

  switch (pending) {
    case 'addEntity':
      return (
        <UnitFormDialog
          title={intl.formatMessage(om.addEntity)}
          withCode={false}
          onSave={({ name }) => after(createLegalEntity({ body: { name }, headers: key, throwOnError: true }))}
          onClose={onClose}
        />
      )
    case 'addRoot':
    case 'addUnit': {
      const parent = pending === 'addUnit' ? unit : undefined
      const legalEntityId = parent?.legalEntityId ?? entityId
      if (!legalEntityId) return null
      return (
        <UnitFormDialog
          title={
            parent ? intl.formatMessage(omv.newUnitUnder, { parent: parent.name }) : intl.formatMessage(om.newTopUnit)
          }
          onSave={async ({ code, name }) => {
            const { data } = await after(
              createOrgUnit({
                body: { legalEntityId, ...(parent ? { parentId: parent.id } : {}), code, name },
                headers: key,
                throwOnError: true,
              }),
            )
            onCreated(data.id)
          }}
          onClose={onClose}
        />
      )
    }
    case 'rename':
      if (!unit || !ifMatch) return null
      return (
        <UnitFormDialog
          title={intl.formatMessage(om.rename)}
          initial={{ code: unit.code, name: unit.name }}
          onSave={(body) => after(updateOrgUnit({ path: { id: unit.id }, headers: ifMatch, body, throwOnError: true }))}
          onClose={onClose}
        />
      )
    case 'move':
      if (!unit || !ifMatch) return null
      return (
        <MoveUnitDialog
          unit={unit}
          units={units}
          onSave={(parentId) =>
            after(moveOrgUnit({ path: { id: unit.id }, headers: ifMatch, body: { parentId }, throwOnError: true }))
          }
          onClose={onClose}
        />
      )
    case 'close':
      if (!unit || !ifMatch) return null
      return (
        <DateDialog
          title={intl.formatMessage(omv.closeTitle, { name: unit.name })}
          description={intl.formatMessage(om.closeLead)}
          label={intl.formatMessage(om.closeDate)}
          submitLabel={intl.formatMessage(om.close)}
          {...(orgToday ? { initial: orgToday } : {})}
          onSave={(validTo) =>
            after(closeOrgUnit({ path: { id: unit.id }, headers: ifMatch, body: { validTo }, throwOnError: true }))
          }
          onClose={onClose}
        />
      )
    case 'addPosition':
      if (!unit) return null
      return (
        <PositionFormDialog
          title={intl.formatMessage(omv.newPosition, { unit: unit.name })}
          onSave={(body) =>
            after(createPosition({ body: { ...body, unitId: unit.id }, headers: key, throwOnError: true }))
          }
          onClose={onClose}
        />
      )
  }
}
