import { ChevronRight, History } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { defineMessages, useIntl, type IntlShape } from 'react-intl'
import { getOrgHistoryPageInfiniteOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { OrgHistoryEntry } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { EmptyState } from '@/components/page/States'
import { useShowMore } from '@/components/page/use-show-more'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { om, omh } from './org-messages'

/**
 * Names the history needs from what the page already holds (design §4.7): the units by id (a move names the old and
 * the new parent), the person of an assignment and the position a reporting line leads to, by the record's id.
 */
export interface HistoryNames {
  unit?: (id: string) => string | undefined
  person?: (assignmentId: string) => string | undefined
  reportsTo?: (lineId: string) => string | undefined
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function day(intl: IntlShape, value: unknown): string | undefined {
  const s = text(value)
  return s ? intl.formatDate(s, { dateStyle: 'medium' }) : undefined
}

/** How a dated record changed: created, cancelled, ended (an end date set, nothing else), or its dates changed. */
type RecordChange =
  | { kind: 'created'; from: string }
  | { kind: 'cancelled' }
  | { kind: 'ended'; until: string }
  | { kind: 'dates'; from: string; until: string }

function recordChange(intl: IntlShape, entry: OrgHistoryEntry, verb: string): RecordChange | undefined {
  const before = entry.before ?? {}
  const after = entry.after ?? {}
  const from = day(intl, after.validFrom) ?? '–'
  const until = day(intl, after.validTo)
  if (verb === 'created') return { kind: 'created', from }
  if (verb === 'cancelled') return { kind: 'cancelled' }
  if (verb !== 'ended' && verb !== 'updated') return undefined
  if (until && !text(before.validTo) && before.validFrom === after.validFrom) return { kind: 'ended', until }
  return { kind: 'dates', from, until: until ?? intl.formatMessage(om.ongoing) }
}

function assignmentWords(intl: IntlShape, change: RecordChange, person: string): string {
  switch (change.kind) {
    case 'created':
      return intl.formatMessage(omh.assigned, { person, date: change.from })
    case 'cancelled':
      return intl.formatMessage(omh.assignmentCancelled, { person })
    case 'ended':
      return intl.formatMessage(omh.assignmentEnded, { person, date: change.until })
    case 'dates':
      return intl.formatMessage(omh.assignmentDates, { person, from: change.from, until: change.until })
  }
}

function lineWords(intl: IntlShape, change: RecordChange, position: string): string {
  switch (change.kind) {
    case 'created':
      return intl.formatMessage(omh.lineCreated, { position, date: change.from })
    case 'cancelled':
      return intl.formatMessage(omh.lineCancelled, { position })
    case 'ended':
      return intl.formatMessage(omh.lineEnded, { position, date: change.until })
    case 'dates':
      return intl.formatMessage(omh.lineDates, { position, from: change.from, until: change.until })
  }
}

/** The fields of a unit or position that changed, each in words. */
function fieldChanges(intl: IntlShape, entry: OrgHistoryEntry, names: HistoryNames): string[] {
  const before = entry.before ?? {}
  const after = entry.after ?? {}
  const changed = (key: string) => key in after && JSON.stringify(before[key]) !== JSON.stringify(after[key])
  const show = (value: unknown) => text(value) ?? '–'
  const out: string[] = []
  if (changed('name')) out.push(intl.formatMessage(omh.renamed, { old: show(before.name), new: show(after.name) }))
  if (changed('title'))
    out.push(intl.formatMessage(omh.titleChanged, { old: show(before.title), new: show(after.title) }))
  if (changed('code')) out.push(intl.formatMessage(omh.codeChanged, { old: show(before.code), new: show(after.code) }))
  if (changed('head')) out.push(intl.formatMessage(after.head === true ? omh.madeHead : omh.noLongerHead))
  if (changed('parentId')) {
    const oldId = text(before.parentId)
    const newId = text(after.parentId)
    const old = oldId ? names.unit?.(oldId) : undefined
    const next = newId ? names.unit?.(newId) : undefined
    out.push(old && next ? intl.formatMessage(omh.movedFrom, { old, new: next }) : intl.formatMessage(verbs.moved))
  }
  if (changed('validTo')) {
    const closed = day(intl, after.validTo)
    out.push(closed ? intl.formatMessage(omh.closedOn, { date: closed }) : intl.formatMessage(omh.reopened))
  }
  return out
}

const verbs = defineMessages({
  created: { id: 'org.history.created', defaultMessage: 'Created' },
  updated: { id: 'org.history.updated', defaultMessage: 'Changed' },
  moved: { id: 'org.history.moved', defaultMessage: 'Moved' },
  closed: { id: 'org.history.closed', defaultMessage: 'Closed' },
})

/** One entry in words (E06-e): the unit's or position's own changes, a holder's record, a reporting line. */
function describeEntry(intl: IntlShape, entry: OrgHistoryEntry, names: HistoryNames): string {
  const verb = entry.action.split('.').pop() ?? ''
  if (entry.objectType === 'org.assignment' || entry.objectType === 'org.reporting_line') {
    const change = recordChange(intl, entry, verb)
    if (change && entry.objectType === 'org.assignment')
      return assignmentWords(intl, change, names.person?.(entry.objectId) ?? intl.formatMessage(omh.someone))
    if (change)
      return lineWords(intl, change, names.reportsTo?.(entry.objectId) ?? intl.formatMessage(omh.anotherPosition))
  } else if (verb !== 'created') {
    const changes = fieldChanges(intl, entry, names)
    if (changes.length > 0) return changes.join('; ')
  }
  return verb in verbs ? intl.formatMessage(verbs[verb as keyof typeof verbs]) : entry.action
}

/**
 * The change history of a unit or position (design §4.7, E06-e, E06-f), read when opened, a batch at a time with Show
 * more. Rendered only for people who may read it ([visible]: `audit.read`, or managing the object, E06-D19); a 403
 * still hides it.
 */
export function HistoryList({
  type,
  id,
  visible,
  names,
}: {
  type: 'unit' | 'position'
  id: string
  visible: boolean
  names: HistoryNames
}) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  const [refused, setRefused] = useState(false)
  const panel = useId()
  if (!visible || refused) return null
  return (
    <section className="mt-6">
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={panel}
        className="-ms-2"
        onClick={() => {
          setOpen(!open)
        }}
      >
        <ChevronRight aria-hidden="true" className={cn('rtl:rotate-180', open && 'rotate-90 rtl:rotate-90')} />
        {intl.formatMessage(om.history)}
      </Button>
      <div id={panel} hidden={!open} className="mt-2">
        {open ? (
          <HistoryTable
            type={type}
            id={id}
            names={names}
            onForbidden={() => {
              setRefused(true)
            }}
          />
        ) : null}
      </div>
    </section>
  )
}

function HistoryTable({
  type,
  id,
  names,
  onForbidden,
}: {
  type: 'unit' | 'position'
  id: string
  names: HistoryNames
  onForbidden: () => void
}) {
  const intl = useIntl()
  const history = useShowMore(
    (limit) => ({ ...getOrgHistoryPageInfiniteOptions({ path: { type, id }, query: { limit } }), retry: false }),
    (page) => ({ items: page.items, next: page.next }),
  )
  const error = history.query.error
  const forbidden = isProblem(error) && error.status === 403
  useEffect(() => {
    if (forbidden) onForbidden()
  }, [forbidden, onForbidden])
  if (forbidden) return null

  const columns: DataTableColumn<OrgHistoryEntry>[] = [
    {
      id: 'when',
      phone: 'meta',
      header: intl.formatMessage(om.colWhen),
      cell: ({ row }) => (
        <time dateTime={row.original.occurredAt}>
          {intl.formatDate(row.original.occurredAt, { dateStyle: 'medium', timeStyle: 'short' })}
        </time>
      ),
    },
    {
      id: 'change',
      phone: 'title',
      header: intl.formatMessage(om.colChange),
      cell: ({ row }) => describeEntry(intl, row.original, names),
    },
    {
      id: 'by',
      phone: 'meta',
      header: intl.formatMessage(om.colBy),
      cell: ({ row }) => row.original.actor ?? intl.formatMessage(om.system),
    },
  ]

  return (
    <DataTable
      caption={intl.formatMessage(om.historyCaption)}
      columns={columns}
      getRowId={(e) => `${e.occurredAt}-${e.objectId}-${e.action}`}
      empty={
        <EmptyState
          icon={History}
          title={intl.formatMessage(om.historyEmpty)}
          description={intl.formatMessage(om.historyEmptyLead)}
        />
      }
      {...history.table}
    />
  )
}
