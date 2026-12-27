import { Printer } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { MeetingResponse, MemberAgendaResponse, MemberItemResponse } from '@/api/generated/types.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { AgendaView } from '../page/AgendaView'
import { pm } from '../page/messages'
import { PaperViewer } from '../page/PaperViewer'
import { useMarkSeen, useOpenPaper } from '../page/reading'
import { ROOM_HEADING, ROOM_WARN } from '../page/room'
import { om } from './messages'
import { useOpenAgenda } from './use-open-agenda'
import { organises } from './words'
import '../page/print.css'

/**
 * The agenda of a meeting without a committee (boards 4 and 6): the items with their papers, and [under] each item what
 * was agreed on it. No votes, declarations or board book.
 */
export function OpenAgenda({
  meeting: m,
  title,
  under,
}: {
  meeting: MeetingResponse
  title: string
  under?: ((item: MemberItemResponse) => ReactNode) | undefined
}) {
  const agenda = useOpenAgenda(m)
  if (agenda.isPending) return <LoadingState rows={4} />
  if (agenda.isError) return <ErrorState error={agenda.error} onRetry={() => void agenda.refetch()} />
  return <Agenda meeting={m} data={agenda.data} title={title} under={under} />
}

/**
 * [shown] as the boards draw it: the items alone while there is one section, and no times while no item has a length,
 * when every item would say the meeting's start.
 */
function plainly(shown: MemberAgendaResponse): MemberAgendaResponse {
  const timed = shown.sections.some((s) => s.items.some((i) => i.minutes))
  const sections = shown.sections.map((s) => ({
    ...s,
    items: timed ? s.items : s.items.map((i) => ({ ...i, startsAt: null })),
  }))
  const [only] = sections
  return { ...shown, sections: only && sections.length === 1 ? [{ ...only, title: null }] : sections }
}

function Agenda({
  meeting: m,
  data,
  title,
  under,
}: {
  meeting: MeetingResponse
  data: MemberAgendaResponse
  title: string
  under: ((item: MemberItemResponse) => ReactNode) | undefined
}) {
  const intl = useIntl()
  const titleId = useId()
  useMarkSeen(m.id, data)
  const viewer = useOpenPaper(m.id, data)
  const { paper } = viewer
  const revision = data.revision
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id={titleId} className={ROOM_HEADING}>
          {title}
        </h2>
        {revision != null ? (
          <Button
            variant="outline"
            className="max-sm:hidden print:hidden"
            onClick={() => {
              window.print()
            }}
          >
            <Printer aria-hidden="true" />
            {intl.formatMessage(pm.print)}
          </Button>
        ) : null}
      </div>
      {viewer.missing ? (
        <p role="status" className={ROOM_WARN}>
          {intl.formatMessage(pm.paperMissing)}
        </p>
      ) : null}
      {revision == null ? (
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage(organises(m) ? om.agendaDraft : om.noItems)}
        </p>
      ) : (
        <AgendaView
          agenda={plainly(data)}
          latest={revision === data.latestRevision}
          actions={{ onOpenPaper: viewer.open, ...(under ? { under } : {}) }}
        />
      )}
      {paper && revision != null ? (
        <PaperViewer
          key={paper.id}
          meetingId={m.id}
          revision={revision}
          paper={paper}
          onOpened={() => {
            viewer.markOpened(paper.id)
          }}
          onClose={viewer.close}
        />
      ) : null}
    </section>
  )
}
