import type { MemberPaperResponse } from '@/api/generated/types.gen'
import { DocViewer, type Opening } from '@/components/doc-viewer/DocViewer'
import { paperUrl } from './words'

/**
 * A paper in the document viewer (flow P1; redesign E09 T3): the whole window, "Back to the agenda" always in view, the
 * pages in one column, no download. A PDF still being prepared (409 `PAPER_NOT_READY`) is said in words with Try again;
 * [onOpened] runs once it has loaded.
 */
export function PaperViewer({
  meetingId,
  revision,
  paper,
  onOpened,
  onClose,
}: {
  meetingId: string
  revision: number
  paper: MemberPaperResponse
  onOpened: () => void
  onClose: () => void
}) {
  const url = paperUrl(meetingId, paper.id, revision)
  return (
    <DocViewer
      key={url}
      use="paper"
      title={paper.title}
      open={() => Promise.resolve<Opening>({ state: 'ready', url })}
      onOpened={onOpened}
      onClose={onClose}
    />
  )
}
