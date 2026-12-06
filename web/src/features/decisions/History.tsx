import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { getItemDecisionHistoryOptions } from '@/api/generated/@tanstack/react-query.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { dm, dmv } from './messages'

/**
 * The decision's history (flow AA2, "History") in a 560 px dialog (redesign E09 decision 5; a bottom sheet on phones):
 * each entry with its outcome, who recorded or corrected it, when and why ("Recorded 10:42 by K. Secretary · Corrected
 * 14 Dec by K. Secretary: Condition wording agreed with the chair"), in the server's order.
 */
export function HistoryDialog({
  meetingId,
  itemId,
  item,
  timeZone,
  onClose,
}: {
  meetingId: string
  itemId: string
  /** "Item 5". */
  item: string
  timeZone: string
  onClose: () => void
}) {
  const intl = useIntl()
  const history = useQuery(getItemDecisionHistoryOptions({ path: { meetingId, itemId } }))
  const time = (at: string) => intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short', timeZone })
  return (
    <Dialog
      open
      size="list"
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(dmv.historyTitle, { item })}
      footer={
        <Button type="button" variant="outline" size="room" onClick={onClose}>
          {intl.formatMessage(dm.close)}
        </Button>
      }
    >
      {history.isPending ? (
        <LoadingState rows={2} />
      ) : history.isError ? (
        <ErrorState onRetry={() => void history.refetch()} />
      ) : (
        <ol className="flex flex-col text-base">
          {history.data.entries.map((e) => (
            <li key={e.seq} className="flex flex-col gap-0.5 border-t py-2.5 first:border-t-0 first:pt-0">
              <span className="font-semibold">{intl.formatMessage(dmv.historyEntry, { outcome: e.outcomeLabel })}</span>
              <span className="text-sm text-muted-foreground">
                {e.correction
                  ? intl.formatMessage(dmv.historyCorrected, {
                      time: time(e.recordedAt),
                      name: e.recordedBy.name,
                      reason: e.reason ?? '',
                    })
                  : intl.formatMessage(dmv.historyRecorded, { time: time(e.recordedAt), name: e.recordedBy.name })}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  )
}
