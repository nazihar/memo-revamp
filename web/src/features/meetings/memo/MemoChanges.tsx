import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { getMeetingAgendaOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemberAgendaResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { im } from './messages'

function find(agenda: MemberAgendaResponse | undefined, id: string): MemberItemResponse | undefined {
  const walk = (i: MemberItemResponse): MemberItemResponse | undefined =>
    i.id === id ? i : i.subItems.map(walk).find(Boolean)
  return (agenda?.sections ?? []).flatMap((s) => s.items.map(walk)).find(Boolean)
}

/** "See what changed": the papers of the memo on [itemId] in the revision that carried the change, each with its mark. */
export function MemoChangesDialog({
  meetingId,
  itemId,
  revision,
  onClose,
}: {
  meetingId: string
  itemId: string
  revision: number
  onClose: () => void
}) {
  const intl = useIntl()
  const agenda = useQuery(getMeetingAgendaOptions({ path: { meetingId }, query: { revision } }))
  const item = find(agenda.data, itemId)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(im.changesTitle)}
      footer={
        <Button variant="outline" onClick={onClose}>
          {intl.formatMessage(im.close)}
        </Button>
      }
    >
      {agenda.isPending ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(im.loading)}</p>
      ) : !item ? (
        <p role="alert" className="text-sm text-status-danger-fg">
          {intl.formatMessage(im.failed)}
        </p>
      ) : (
        <div className="flex flex-col gap-3 text-sm">
          <ul className="flex flex-col divide-y rounded-md border">
            {item.papers.map((paper) => {
              const mark = paper.changes.includes('ADDED')
                ? im.added
                : paper.changes.includes('REPLACED')
                  ? im.newVersion
                  : undefined
              return (
                <li key={paper.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span dir="auto">{paper.title}</span>
                  {mark ? (
                    <Badge tone="warn">{intl.formatMessage(mark)}</Badge>
                  ) : (
                    <span className="text-xs text-muted-foreground">{intl.formatMessage(im.same)}</span>
                  )}
                </li>
              )
            })}
          </ul>
          {item.changes.includes('PAPER_REMOVED') ? <p>{intl.formatMessage(im.removedPaper)}</p> : null}
        </div>
      )}
    </Dialog>
  )
}
