import { History } from 'lucide-react'
import { useIntl } from 'react-intl'
import { MarkPages, type MarkPagesProps } from '@/components/doc-viewer/annotate/MarkPages'
import { MarkRow } from '@/components/doc-viewer/annotate/NotesPanel'
import { an, anv } from '@/components/doc-viewer/annotate/annotate-messages'
import type { CardWords } from '@/components/doc-viewer/annotate/NoteCard'
import type { Annotations, Mark, SharedMark } from '@/components/doc-viewer/annotate/use-annotations'
import { dv } from '@/components/doc-viewer/doc-viewer-messages'
import { PrivateLine } from '@/components/doc-viewer/viewer-frame'
import { EmptyLine } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { useMemoMarks, type Elsewhere } from './memo-marks'
import { rm, rmv } from './reader-messages'

export interface MemoMarksProps extends Pick<
  MarkPagesProps,
  | 'size'
  | 'pages'
  | 'page'
  | 'toolSlot'
  | 'stripSlot'
  | 'overlay'
  | 'panelSlot'
  | 'goPage'
  | 'api'
  | 'onReady'
  | 'onTool'
> {
  memoId: string
  versionId: string
  /** The sent comment the page was opened at. */
  comment: SharedMark | undefined
  onOpenVersion: (versionId: string) => void
  onTrouble: (status: number) => void
}

/**
 * The reader's marks on a memo's document (feature updates, item 2, board 5), a lazy chunk of its own: the board book's
 * tools and cards (`MarkPages`) on the memo's own store. Every mark is the reader's alone; there is nothing to share here,
 * and the list says that comments are chosen when deciding.
 */
export default function MemoMarks({ memoId, versionId, comment, onOpenVersion, onTrouble, ...pages }: MemoMarksProps) {
  const intl = useIntl()
  const { notes, others } = useMemoMarks(memoId, versionId, comment, onTrouble)
  const cardWords = (mark?: Mark): CardWords => ({
    onlyYou: mark?.sent ? intl.formatMessage(rm.sentLine) : undefined,
    unsavedMore: intl.formatMessage(rm.unsavedMore),
    refused: (code) => intl.formatMessage(code === 'TOO_MANY' || code === 'QUOTA' ? rm.refusedLimit : rm.refused),
  })
  return (
    <MarkPages
      {...pages}
      docKey={versionId}
      notes={notes}
      editable
      cardWords={cardWords}
      sharedWords={{
        label: (mark) => intl.formatMessage(rmv.comment, { name: mark.author.name }),
        line: () => intl.formatMessage(rm.commentLine),
      }}
      openShared={comment}
      panel={({ choose }) => (
        <MemoNotesPanel
          notes={notes}
          others={others}
          phone={pages.size === 'phone'}
          onChoose={choose}
          onOpenVersion={onOpenVersion}
        />
      )}
    />
  )
}

/** The Notes panel: who sees them, the reader's marks on this version by page, and the way to those on other versions. */
function MemoNotesPanel({
  notes,
  others,
  phone,
  onChoose,
  onOpenVersion,
}: {
  notes: Annotations
  others: Elsewhere[]
  phone: boolean
  onChoose: (mark: Mark) => void
  onOpenVersion: (versionId: string) => void
}) {
  const intl = useIntl()
  const pages = [...new Set(notes.marks.map((m) => m.page))]
  return (
    <div className="flex flex-col gap-3 px-1">
      <PrivateLine>{intl.formatMessage(rm.private)}</PrivateLine>
      {notes.failed ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-sm">
            {intl.formatMessage(an.listFailed)}
          </p>
          <Button variant="outline" onClick={notes.retry}>
            {intl.formatMessage(dv.tryAgain)}
          </Button>
        </div>
      ) : !notes.ready ? null : pages.length ? (
        <div role="group" aria-label={intl.formatMessage(an.yourNotes)} className="flex flex-col gap-3">
          {pages.map((page) => {
            const head = intl.formatMessage(anv.groupPage, { page })
            return (
              <section key={page} aria-label={head} className="flex flex-col gap-0.5 border-t pt-2.5">
                <h3 className="text-xs font-semibold text-muted-foreground">{head}</h3>
                <ul className="-mx-2 flex flex-col gap-0.5">
                  {notes.marks
                    .filter((m) => m.page === page)
                    .map((mark) => (
                      <MarkRow
                        key={mark.id}
                        mark={mark}
                        state={notes.store.stateOf(mark.id)}
                        phone={phone}
                        extra={mark.sent ? intl.formatMessage(rm.sent) : undefined}
                        hint={mark.type === 'INK' ? intl.formatMessage(rm.drawings) : undefined}
                        onChoose={onChoose}
                      />
                    ))}
                </ul>
              </section>
            )
          })}
        </div>
      ) : (
        <EmptyLine bordered>{intl.formatMessage(an.noneYet)}</EmptyLine>
      )}
      {others.length ? (
        <section aria-label={intl.formatMessage(rm.onOther)} className="flex flex-col gap-1.5 border-t pt-2.5">
          <h3 className="text-xs font-semibold text-muted-foreground">{intl.formatMessage(rm.onOther)}</h3>
          <div className="flex flex-wrap gap-1.5">
            {others.map((o) => (
              <Button
                key={o.versionId}
                variant="outline"
                size={phone ? 'lg' : 'sm'}
                onClick={() => {
                  onOpenVersion(o.versionId)
                }}
              >
                <History aria-hidden="true" />
                {intl.formatMessage(rmv.elsewhere, { number: o.number, count: o.count })}
              </Button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}
