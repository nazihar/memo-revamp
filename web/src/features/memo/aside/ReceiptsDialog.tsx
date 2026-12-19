import { useQuery } from '@tanstack/react-query'
import { Send, UserCheck } from 'lucide-react'
import { useIntl } from 'react-intl'
import { listMemoReceiptsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { CopyView, ReceiptView } from '@/api/generated/types.gen'
import { DataTable, type DataTableColumn } from '@/components/page/DataTable'
import { EmptyState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { am, amv } from './access-messages'

/**
 * Copies and receipts (design §12, the `MemoParts` board): who each copy went to, through which list or position,
 * when it was sent and when they first opened the memo (and which version), or why it was not sent; then the
 * approvers' first opens. Two `DataTable`s in a `list` dialog, each with the kit's `EmptyState` (owner feedback
 * 2026-12-19: every list has one, in a dialog too). The server says who may see it (the initiator, co-authors and
 * `audit.read`); a refusal shows as the table's error.
 */
export function ReceiptsDialog({
  memoId,
  copies,
  onClose,
}: {
  memoId: string
  /** The memo's copies, for when each was sent. */
  copies: readonly CopyView[]
  onClose: () => void
}) {
  const intl = useIntl()
  const receipts = useQuery({ ...listMemoReceiptsOptions({ path: { id: memoId } }), retry: false })
  const when = (at: string) => intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' })
  /** A receipt's copy: the list or position it came through, else the person named directly. */
  const sentAt = (r: ReceiptView) =>
    copies.find((c) =>
      r.via
        ? c.recipient.kind !== 'USER' && c.recipient.name === r.via
        : c.recipient.kind === 'USER' && c.recipient.id === r.person.id,
    )?.sentAt
  const notSent = (r: ReceiptView) => r.outcome !== undefined && r.outcome !== 'SENT'
  const opened = (r: ReceiptView) =>
    notSent(r)
      ? ''
      : r.openedAt
        ? intl.formatMessage(amv.openedAt, { time: when(r.openedAt), version: r.documentVersion ?? 0 })
        : intl.formatMessage(am.unread)

  const person: DataTableColumn<ReceiptView> = {
    id: 'person',
    header: intl.formatMessage(am.colPerson),
    rowHeader: true,
    phone: 'title',
    cell: ({ row }) => row.original.person.name,
  }
  const copyColumns: DataTableColumn<ReceiptView>[] = [
    person,
    { id: 'via', header: intl.formatMessage(am.colVia), cell: ({ row }) => row.original.via ?? '' },
    {
      id: 'sent',
      header: intl.formatMessage(am.colSent),
      cell: ({ row }) => {
        const r = row.original
        if (notSent(r)) return intl.formatMessage(amv.outcome, { outcome: r.outcome ?? 'SENT' })
        const at = sentAt(r)
        return at ? intl.formatMessage(amv.sentAt, { time: when(at) }) : intl.formatMessage(am.sent)
      },
    },
    { id: 'opened', header: intl.formatMessage(am.colOpened), cell: ({ row }) => opened(row.original) },
  ]
  const approverColumns: DataTableColumn<ReceiptView>[] = [
    person,
    { id: 'opened', header: intl.formatMessage(am.colOpened), cell: ({ row }) => opened(row.original) },
  ]
  const state = receipts.isPending ? 'loading' : receipts.isError ? 'error' : 'ready'
  const error = { title: intl.formatMessage(am.receiptsFailed), onRetry: () => void receipts.refetch() }
  const rowId = (r: ReceiptView) => `${r.person.id}-${r.via ?? ''}`

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="list"
      title={intl.formatMessage(am.receipts)}
      footer={
        <Button variant="outline" onClick={onClose}>
          {intl.formatMessage(am.close)}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <section className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{intl.formatMessage(am.receiptsCaption)}</h3>
          <DataTable
            caption={intl.formatMessage(am.receiptsCaption)}
            columns={copyColumns}
            rows={receipts.data?.copies ?? []}
            getRowId={rowId}
            state={state}
            error={error}
            empty={
              <EmptyState
                icon={Send}
                title={intl.formatMessage(am.noCopyReceipts)}
                description={intl.formatMessage(am.noCopyReceiptsText)}
              />
            }
          />
        </section>
        {state === 'ready' ? (
          <section className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold">{intl.formatMessage(am.approversCaption)}</h3>
            <DataTable
              caption={intl.formatMessage(am.approversCaption)}
              columns={approverColumns}
              rows={receipts.data?.approvers ?? []}
              getRowId={rowId}
              empty={
                <EmptyState
                  icon={UserCheck}
                  title={intl.formatMessage(am.noApproverReceipts)}
                  description={intl.formatMessage(am.noApproverReceiptsText)}
                />
              }
            />
          </section>
        ) : null}
      </div>
    </Dialog>
  )
}
