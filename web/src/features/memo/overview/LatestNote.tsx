import { useQuery } from '@tanstack/react-query'
import { NotebookText } from 'lucide-react'
import { useIntl } from 'react-intl'
import { listMemoNotesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { actionLabels } from '../memo-messages'
import { AuthorLine, OverviewCard } from './OverviewCard'
import { om } from './overview-messages'

function isAction(kind: string | null | undefined): kind is keyof typeof actionLabels {
  return kind != null && kind in actionLabels
}

/**
 * Latest note (redesign E05 T12, design §5.7): the newest entry of the note sheet, with "Open note sheet", which opens
 * the tab. Only while the memo is live; nothing while the notes load, when there are none, or when they fail (the note
 * sheet's tab says why).
 */
export function LatestNote({ memoId, onOpen }: { memoId: string; onOpen: () => void }) {
  const intl = useIntl()
  const notes = useQuery(listMemoNotesOptions({ path: { id: memoId } }))
  const newest = notes.data?.entries.reduce<(typeof notes.data.entries)[number] | undefined>(
    (latest, e) => (!latest || Date.parse(e.createdAt) > Date.parse(latest.createdAt) ? e : latest),
    undefined,
  )
  if (!newest) return null
  return (
    <OverviewCard
      title={intl.formatMessage(om.latestNote)}
      actions={
        <Button variant="outline" onClick={onOpen}>
          <NotebookText aria-hidden="true" />
          {intl.formatMessage(om.openNoteSheet)}
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <AuthorLine
          name={newest.author.name}
          detail={intl.formatDate(newest.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}
        />
        {isAction(newest.actionKind) ? (
          <Badge tone="muted">{intl.formatMessage(actionLabels[newest.actionKind])}</Badge>
        ) : null}
      </div>
      <p className="line-clamp-4 text-sm whitespace-pre-line text-text-1">{newest.text}</p>
    </OverviewCard>
  )
}
