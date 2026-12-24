// The delegation of authority's versions on desktop (redesign E07 T8, the Doa board): a table, newest first, with the
// state, the date each takes effect, who submitted and who reviewed it, and Open (Showing on the one shown). Phones
// have the shell's version picker instead. Open is the row's one action at its end and opens the row when it is
// clicked (owner feedback 2026-12-19).
import { History } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { DoaVersionResponse } from '@/api/generated/types.gen'
import { VersionStateBadge } from '@/components/admin/VersionPicker'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { RowActions } from '@/components/page/RowActions'
import { EmptyState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { formatIsoDay } from '@/lib/day'
import { dm, dmv } from '../doa-messages'

export function DoaVersionsTable({
  versions,
  shown,
  inForce,
  onOpen,
}: {
  versions: DoaVersionResponse[]
  shown: number
  inForce: number | undefined
  onOpen: (number: number) => void
}) {
  const intl = useIntl()
  const columns: DataTableColumn<DoaVersionResponse>[] = [
    {
      id: 'version',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(dm.colVersion),
      cell: ({ row }) => (
        <span className="font-medium">{intl.formatMessage(dmv.version, { number: row.original.number })}</span>
      ),
    },
    {
      id: 'state',
      phone: 'badge',
      header: intl.formatMessage(dm.colState),
      cell: ({ row }) => (
        <VersionStateBadge
          state={row.original.state}
          {...(row.original.number === inForce ? { suffix: intl.formatMessage(dm.inForceSuffix) } : {})}
        />
      ),
    },
    {
      id: 'effective',
      phoneLabel: true,
      header: intl.formatMessage(dm.colEffective),
      cell: ({ row }) =>
        row.original.effectiveFrom
          ? formatIsoDay(intl.locale, row.original.effectiveFrom)
          : intl.formatMessage(dm.notSet),
    },
    {
      id: 'submitted',
      phoneLabel: true,
      header: intl.formatMessage(dm.colSubmitted),
      cell: ({ row }) => row.original.submittedBy?.name ?? '—',
    },
    {
      id: 'reviewed',
      phoneLabel: true,
      header: intl.formatMessage(dm.colReviewed),
      cell: ({ row }) => row.original.reviewedBy?.name ?? '—',
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(dm.colActions)}</span>,
      cell: ({ row }) => {
        const current = row.original.number === shown
        return (
          <RowActions>
            <Button
              size="sm"
              data-row-open=""
              variant={current ? 'default' : 'outline'}
              aria-pressed={current}
              aria-label={intl.formatMessage(current ? dmv.showingVersion : dmv.openVersion, {
                number: row.original.number,
              })}
              onClick={() => {
                if (!current) onOpen(row.original.number)
              }}
            >
              {intl.formatMessage(current ? dm.showing : dm.open)}
            </Button>
          </RowActions>
        )
      },
    },
  ]
  return (
    <DataTable
      caption={intl.formatMessage(dm.caption)}
      columns={columns}
      rows={versions}
      getRowId={(row) => String(row.number)}
      rowState={(row) => (row.number === shown ? 'selected' : undefined)}
      empty={
        <EmptyState
          icon={History}
          title={intl.formatMessage(dm.versionsEmpty)}
          description={intl.formatMessage(dm.versionsEmptyLead)}
        />
      }
    />
  )
}
