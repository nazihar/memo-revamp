import { useQuery } from '@tanstack/react-query'
import { useId, type ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { listMemoMarksOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoMarkView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

const m = defineMessages({
  tickAll: { id: 'memoPage.comments.tickAll', defaultMessage: 'Tick all' },
  untickAll: { id: 'memoPage.comments.untickAll', defaultMessage: 'Untick all' },
  who: {
    id: 'memoPage.comments.who',
    defaultMessage:
      'Everyone who can open the memo will see the comments you tick. They become part of its permanent record. Your other marks and drawings stay private.',
  },
  failed: { id: 'memoPage.comments.failed', defaultMessage: 'Your comments on the document could not be loaded.' },
  tryAgain: { id: 'memoPage.comments.tryAgain', defaultMessage: 'Try again' },
})

const mv = defineMessages<{
  title: { chosen: number; count: number }
  most: { count: number }
  page: { page: number }
  pageVersion: { page: number; version: number }
  quoted: { quote: string }
}>({
  title: { id: 'memoPage.comments.title', defaultMessage: 'Send your comments too ({chosen} of {count})' },
  most: { id: 'memoPage.comments.most', defaultMessage: 'At most {count} can be sent at a time.' },
  page: { id: 'memoPage.comments.page', defaultMessage: 'Page {page}' },
  pageVersion: { id: 'memoPage.comments.pageVersion', defaultMessage: 'Page {page} · Version {version}' },
  quoted: { id: 'memoPage.comments.quoted', defaultMessage: '“{quote}”' },
})

/** The most comments one decision or note takes (the server's limit). */
export const MAX_SENT = 50

/** The marks that may be sent: those with words, not drawings, and not already sent as they stand. */
export function sendable(marks: readonly MemoMarkView[]): MemoMarkView[] {
  return marks
    .filter((mark) => !mark.deleted && !mark.sent && mark.type !== 'INK' && Boolean(mark.body?.text?.trim()))
    .sort((a, b) => b.version - a.version || a.page - b.page || a.id.localeCompare(b.id))
}

/**
 * "Send your comments too" (feature updates, item 2, board 6), in Approve, Recommend, Return, Reject and Write a note:
 * the person's own comments on the memo's document, none of them ticked for them, and who will see the ones they tick.
 * Nothing is shown to someone with no comment to send. [ids] is what goes with the decision: the ticked ones that can
 * still be sent, so one deleted or changed since is never sent by an old tick.
 */
export function useSendComments({
  memoId,
  documentVersion,
  enabled,
  chosen,
  onChosen,
}: {
  memoId: string
  /** The memo's current version: a comment on another one says which. */
  documentVersion: number | undefined
  /** Off where comments are not sent (the other decisions, a correction). */
  enabled: boolean
  chosen: readonly string[]
  onChosen: (ids: string[]) => void
}): { ids: string[]; part: ReactNode } {
  const intl = useIntl()
  const headId = useId()
  const whoId = useId()
  const list = useQuery({
    ...listMemoMarksOptions({ path: { id: memoId } }),
    enabled,
    // Always asked again as the dialog opens: marks are made on another page.
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
  })
  if (!enabled) return { ids: [], part: null }
  if (list.isError) {
    return {
      ids: [],
      part: (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
          <p role="status">{intl.formatMessage(m.failed)}</p>
          <Button type="button" variant="outline" onClick={() => void list.refetch()}>
            {intl.formatMessage(m.tryAgain)}
          </Button>
        </div>
      ),
    }
  }
  const marks = list.isFetchedAfterMount ? sendable(list.data?.marks ?? []) : []
  const ids = marks.filter((mark) => chosen.includes(mark.id)).map((mark) => mark.id)
  if (!marks.length) return { ids, part: null }

  const all = ids.length === Math.min(marks.length, MAX_SENT)
  const full = ids.length >= MAX_SENT
  return {
    ids,
    part: (
      <section aria-labelledby={headId} className="flex flex-col">
        <div className="flex items-center justify-between gap-2 pb-2">
          <h3 id={headId} aria-live="polite" className="text-sm font-semibold">
            {intl.formatMessage(mv.title, { chosen: ids.length, count: marks.length })}
          </h3>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onChosen(all ? [] : marks.slice(0, MAX_SENT).map((mark) => mark.id))
            }}
          >
            {intl.formatMessage(all ? m.untickAll : m.tickAll)}
          </Button>
        </div>
        <ul className="border-b">
          {marks.map((mark) => {
            const ticked = ids.includes(mark.id)
            return (
              <li key={mark.id} className="border-t">
                <label className="flex cursor-pointer items-start gap-3 py-2.5 text-sm">
                  <Checkbox
                    checked={ticked}
                    disabled={!ticked && full}
                    aria-describedby={whoId}
                    className="mt-0.5"
                    onCheckedChange={(on) => {
                      onChosen(on ? [...ids, mark.id] : ids.filter((id) => id !== mark.id))
                    }}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-muted-foreground">
                      {mark.version === documentVersion
                        ? intl.formatMessage(mv.page, { page: mark.page })
                        : intl.formatMessage(mv.pageVersion, { page: mark.page, version: mark.version })}
                    </span>
                    {mark.body?.quote ? (
                      <span dir="auto" className="line-clamp-3 text-text-2">
                        {intl.formatMessage(mv.quoted, { quote: mark.body.quote })}
                      </span>
                    ) : null}
                    <span dir="auto" className="break-words whitespace-pre-wrap">
                      {mark.body?.text}
                    </span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
        {marks.length > MAX_SENT ? (
          <p className="pt-2 text-xs">{intl.formatMessage(mv.most, { count: MAX_SENT })}</p>
        ) : null}
        <p id={whoId} className="pt-2.5 text-xs text-muted-foreground">
          {intl.formatMessage(m.who)}
        </p>
      </section>
    ),
  }
}
