import { useMutation, type UseQueryResult } from '@tanstack/react-query'
import { Smartphone, Tablet } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import type { AppDevice } from '@/api/generated/types.gen'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { RowActions } from '@/components/page/RowActions'
import { EmptyLine } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast-context'
import { lastActiveWhen } from '@/features/me/last-active'
import { usePhone } from '@/lib/use-media-query'
import { dm } from './messages'

const TABLET = /\b(ipad|tab|tablet)\b/i

/**
 * Connected phones and tablets with Remove (phase 6 E01, board 6): the person's own on My security, and an
 * administrator's view of a person's. [remove] ends one; the list is read again after it, also when the device was
 * already gone.
 */
export function AppDevicesTable({
  caption,
  devices,
  remove,
  confirmLead,
  bordered = false,
}: {
  caption: string
  devices: UseQueryResult<AppDevice[]>
  remove: (id: string) => Promise<unknown>
  confirmLead: string
  bordered?: boolean
}) {
  const intl = useIntl()
  const toast = useToast()
  const phone = usePhone()
  const [asking, setAsking] = useState<AppDevice>()
  const removal = useMutation({
    mutationFn: remove,
    onSuccess: async () => {
      toast.show(intl.formatMessage(dm.removed))
      await devices.refetch()
    },
    onError: async (error) => {
      if (isProblem(error) && error.status === 404) {
        toast.show(intl.formatMessage(dm.alreadyRemoved))
        await devices.refetch()
      } else if (problemType(error) !== PROBLEM.stepUpRequired) {
        // A cancelled step-up changes nothing and says nothing.
        toast.show(intl.formatMessage(dm.failed), 'error')
      }
    },
  })

  const columns: DataTableColumn<AppDevice>[] = [
    {
      id: 'device',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(dm.device),
      cell: ({ row }) => {
        const Icon = TABLET.test(row.original.name) ? Tablet : Smartphone
        return (
          <span className="flex items-center gap-2 font-medium">
            <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <bdi className="min-w-0 break-words">{row.original.name}</bdi>
          </span>
        )
      },
    },
    {
      id: 'connected',
      phone: 'hidden',
      header: intl.formatMessage(dm.connected),
      cell: ({ row }) => intl.formatDate(row.original.connectedAt, { dateStyle: 'medium' }),
    },
    {
      id: 'lastUsed',
      phone: 'meta',
      header: intl.formatMessage(dm.lastUsed),
      cell: ({ row }) => {
        const when = lastActiveWhen(intl, row.original.lastUsedAt)
        return phone ? intl.formatMessage(dm.lastUsedLine, { when }) : when
      },
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(dm.actions)}</span>,
      cell: ({ row }) => (
        <RowActions>
          <Button
            variant="outline"
            size="sm"
            className="text-status-danger-fg hover:text-status-danger-fg"
            aria-label={intl.formatMessage(dm.removeNamed, { device: row.original.name })}
            aria-busy={(removal.isPending && removal.variables === row.original.id) || undefined}
            onClick={() => {
              if (!removal.isPending) setAsking(row.original)
            }}
          >
            {intl.formatMessage(dm.remove)}
          </Button>
        </RowActions>
      ),
    },
  ]

  return (
    <>
      <DataTable
        caption={caption}
        columns={columns}
        rows={devices.data ?? []}
        getRowId={(d) => d.id}
        state={devices.isPending ? 'loading' : devices.isError ? 'error' : 'ready'}
        error={{ error: devices.error, onRetry: () => void devices.refetch() }}
        empty={<EmptyLine bordered={bordered}>{intl.formatMessage(dm.none)}</EmptyLine>}
      />
      <AlertDialog
        open={asking !== undefined}
        onOpenChange={(open) => {
          if (!open) setAsking(undefined)
        }}
        title={intl.formatMessage(dm.removeTitle, { device: asking?.name ?? '' })}
        description={confirmLead}
        confirmLabel={intl.formatMessage(dm.remove)}
        cancelLabel={intl.formatMessage(dm.cancel)}
        destructive
        onConfirm={() => {
          if (asking) removal.mutate(asking.id)
          setAsking(undefined)
        }}
      />
    </>
  )
}
