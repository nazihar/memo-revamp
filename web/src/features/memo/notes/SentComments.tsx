import { Link } from '@tanstack/react-router'
import { defineMessages, useIntl } from 'react-intl'
import type { SentCommentView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'

const m = defineMessages({
  list: { id: 'memoPage.comments.sent', defaultMessage: 'Comments on the document' },
  show: { id: 'memoPage.comments.show', defaultMessage: 'Show on the page' },
})

const mv = defineMessages<{
  where: { index: number; page: number; version: number }
  quoted: { quote: string }
}>({
  where: {
    id: 'memoPage.comments.where',
    defaultMessage: 'Comment {index} · Page {page} · Version {version}',
  },
  quoted: { id: 'memoPage.comments.quoted', defaultMessage: '“{quote}”' },
})

/**
 * The comments sent with a decision or a note, under its words on the note sheet (feature updates, item 2, board 6): the
 * page and version each is on, the highlighted words, what it says, and the way to it on the page.
 */
export function SentComments({ memoId, comments }: { memoId: string; comments: readonly SentCommentView[] }) {
  const intl = useIntl()
  if (!comments.length) return null
  return (
    <ul aria-label={intl.formatMessage(m.list)} className="mt-1 flex flex-col">
      {comments.map((comment, i) => {
        const whereId = `comment-${comment.id}`
        return (
          <li key={comment.id} className="flex flex-col gap-1.5 border-t py-2.5 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span id={whereId} className="text-meta text-muted-foreground">
                {intl.formatMessage(mv.where, { index: i + 1, page: comment.page, version: comment.version })}
              </span>
              <Button
                variant="outline"
                size="sm"
                aria-describedby={whereId}
                render={
                  <Link
                    to="/memos/$memoId/document"
                    params={{ memoId }}
                    search={{ mode: 'view', comment: comment.id }}
                  />
                }
              >
                {intl.formatMessage(m.show)}
              </Button>
            </div>
            {comment.quote ? (
              <p dir="auto" className="rounded-sm bg-status-warn-bg px-2.5 py-1 text-sm break-words text-foreground">
                {intl.formatMessage(mv.quoted, { quote: comment.quote })}
              </p>
            ) : null}
            <p dir="auto" className="text-sm break-words whitespace-pre-wrap text-text-1">
              {comment.text}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
