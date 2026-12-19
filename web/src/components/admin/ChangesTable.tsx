// What a version changes (redesign E07 T1, Rules §9: "Changes list before → after"): a table of What, the kind of
// change, the value before (in the version it is compared with) and in this version; on phones, one card per change.
// The page works out the changes (each editor knows its settings); the shell only shows them. With nothing to list it is
// the empty state's icon panel (owner feedback 2026-12-19).
import { FilePlus2, GitCompareArrows } from 'lucide-react'
import type { ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { EmptyState } from '@/components/page/States'
import { TableScroll } from '@/components/page/TableScroll'
import { Badge, type Tone } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHead,
} from '@/components/ui/table'
import { usePhone } from '@/lib/use-media-query'
import { adminKitMessages as m, adminKitValues as mv } from './admin-kit-messages'

export type ChangeKind = 'added' | 'removed' | 'changed'

export interface VersionChange {
  id: string
  /** What changed, in words ("Code", "Field “Facility amount”"). */
  what: ReactNode
  kind: ChangeKind
  before?: ReactNode
  after?: ReactNode
}

/** The empty list's second line (owner feedback 2026-12-19: every empty list says what will appear there). */
const own = defineMessages({
  noneLead: {
    id: 'adminKit.changes.none.lead',
    defaultMessage: 'Each change from the version it is compared with appears here.',
  },
})

const kindTones: Record<ChangeKind, Tone> = { added: 'ok', removed: 'danger', changed: 'warn' }
const kindLabels = { added: m.changeAdded, removed: m.changeRemoved, changed: m.changeChanged } as const

/**
 * The changes against version [against] (the published one, or else the one before). With no version to compare
 * with, "The first version: everything in it is new."; with no change, "No changes.". [aside] goes above the table
 * (a committee type's "Who this affects").
 */
export function ChangesTable({
  changes,
  against,
  first,
  aside,
}: {
  changes: readonly VersionChange[]
  against?: number | undefined
  /** Replaces the first version's sentence. */
  first?: ReactNode
  aside?: ReactNode
}) {
  const intl = useIntl()
  const phone = usePhone()
  if (against === undefined) return <EmptyState icon={FilePlus2} title={first ?? intl.formatMessage(m.changesFirst)} />
  const none = <span className="text-muted-foreground">{intl.formatMessage(m.nothing)}</span>
  const badge = (kind: ChangeKind) => <Badge tone={kindTones[kind]}>{intl.formatMessage(kindLabels[kind])}</Badge>
  const beforeLabel = intl.formatMessage(mv.before, { number: against })
  const afterLabel = intl.formatMessage(m.changesAfter)

  return (
    <div className="flex flex-col gap-3">
      {aside}
      {changes.length === 0 ? (
        <EmptyState
          icon={GitCompareArrows}
          title={intl.formatMessage(m.changesNone)}
          description={intl.formatMessage(own.noneLead)}
        />
      ) : phone ? (
        <ul aria-label={intl.formatMessage(m.changesCaption)} className="flex flex-col gap-2">
          {changes.map((c) => (
            <li key={c.id} className="flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{c.what}</span>
                {badge(c.kind)}
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-muted-foreground">{beforeLabel}</dt>
                <dd className="min-w-0 break-words">{c.before ?? none}</dd>
                <dt className="text-muted-foreground">{afterLabel}</dt>
                <dd className="min-w-0 break-words">{c.after ?? none}</dd>
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <TableScroll className="rounded-lg border bg-card">
          <Table>
            <TableCaption className="sr-only">{intl.formatMessage(m.changesCaption)}</TableCaption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{intl.formatMessage(m.changesWhat)}</TableHead>
                <TableHead>{intl.formatMessage(m.changesChange)}</TableHead>
                <TableHead>{beforeLabel}</TableHead>
                <TableHead>{afterLabel}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {changes.map((c) => (
                <TableRow key={c.id}>
                  <TableRowHead className="font-medium">{c.what}</TableRowHead>
                  <TableCell>{badge(c.kind)}</TableCell>
                  <TableCell className="whitespace-normal">{c.before ?? none}</TableCell>
                  <TableCell className="whitespace-normal">{c.after ?? none}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableScroll>
      )}
    </div>
  )
}
