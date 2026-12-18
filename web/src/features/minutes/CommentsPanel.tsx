import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { listMinutesCommentsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { respondToMinutesComment } from '@/api/generated/sdk.gen'
import type { MinutesCommentResponse } from '@/api/generated/types.gen'
import { LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { CardFrame } from '@/features/memo/aside/state-card'
import { useMinutesWrite } from './data'
import { REFUSAL } from './look'
import { mn, mnv } from './messages'
import { moment, refusal, type Minutes } from './words'

const MAX_NOTE = 1_000

/**
 * The secretary's comments card (flow AF4; the `Minutes` boards, 2026-12-17): how the readers answered ("7 readers: 4
 * said no comments · 1 suggestion · 2 have not answered yet") under its title, each suggestion as a row with a note to
 * the member, "Do not adopt" and "Adopt" (once), and who said "No comments" at the foot. [respond] false shows the
 * answers only (the minutes have left circulation).
 */
export function CommentsPanel({ page, respond, timeZone }: { page: Minutes; respond: boolean; timeZone?: string }) {
  const intl = useIntl()
  const comments = useQuery({ ...listMinutesCommentsOptions({ path: { meetingId: page.meetingId } }), retry: false })
  const all = comments.data?.comments ?? []
  const none = all.filter((c) => c.kind === 'NO_COMMENTS')
  const suggestions = all.filter((c) => c.kind === 'SUGGESTION')
  const a = page.answers
  return (
    <CardFrame
      id="minutes-comments"
      title={intl.formatMessage(mn.commentsTitle)}
      sub={a ? intl.formatMessage(mnv.answers, { ...a }) : undefined}
    >
      {comments.isPending ? <LoadingState rows={2} /> : null}
      {comments.isSuccess && !suggestions.length ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(mn.noSuggestions)}</p>
      ) : null}
      {suggestions.length ? (
        <ul className="flex flex-col divide-y divide-border/60 text-sm">
          {suggestions.map((c) => (
            <Suggestion key={c.id} page={page} comment={c} respond={respond} timeZone={timeZone} />
          ))}
        </ul>
      ) : null}
      {none.length ? (
        <p className="border-t pt-3 text-[0.8125rem] text-muted-foreground">
          {intl.formatMessage(mnv.noCommentsFrom, {
            names: intl.formatList(
              none.map((c) => c.by.name),
              { type: 'conjunction' },
            ),
          })}
        </p>
      ) : null}
    </CardFrame>
  )
}

function Suggestion({
  page,
  comment: c,
  respond,
  timeZone,
}: {
  page: Minutes
  comment: MinutesCommentResponse
  respond: boolean
  timeZone?: string
}) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string>()
  const part = c.itemNumber ? intl.formatMessage(mnv.item, { number: c.itemNumber }) : intl.formatMessage(mn.inGeneral)
  const answer = async (response: 'ADOPTED' | 'NOT_ADOPTED') => {
    setBusy(true)
    setRefused(undefined)
    try {
      const body = { response, ...(note.trim() ? { note: note.trim() } : {}) }
      await write([c.id, body], (key) =>
        respondToMinutesComment({
          path: { meetingId: page.meetingId, commentId: c.id },
          headers: { 'Idempotency-Key': key },
          body,
          throwOnError: true,
        }),
      )
    } catch (problem) {
      setRefused(refusal(intl, problem))
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <p className="text-xs text-muted-foreground">
        {intl.formatMessage(mnv.commentLine, { name: c.by.name, part, date: moment(intl, c.at, timeZone) })}
      </p>
      <p dir="auto" className="whitespace-pre-line">
        {c.text}
      </p>
      {c.response && c.respondedBy ? (
        <p className="text-[0.8125rem] text-text-2">
          {c.responseNote
            ? intl.formatMessage(mnv.responseLineNote, {
                response: intl.formatMessage(mn[c.response]),
                name: c.respondedBy.name,
                note: c.responseNote,
              })
            : intl.formatMessage(mnv.responseLine, {
                response: intl.formatMessage(mn[c.response]),
                name: c.respondedBy.name,
              })}
        </p>
      ) : respond ? (
        <div className="flex flex-col gap-2">
          <Field
            className="min-w-48"
            label={intl.formatMessage(mn.responseNote)}
            optionalLabel={intl.formatMessage(mn.optional)}
          >
            {(p) => (
              <Input
                {...p}
                maxLength={MAX_NOTE}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value)
                }}
              />
            )}
          </Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              aria-label={intl.formatMessage(mnv.respondNamed, {
                action: intl.formatMessage(mn.notAdopt),
                name: c.by.name,
                part,
              })}
              onClick={() => void answer('NOT_ADOPTED')}
            >
              {intl.formatMessage(mn.notAdopt)}
            </Button>
            <Button
              size="sm"
              disabled={busy}
              aria-label={intl.formatMessage(mnv.respondNamed, {
                action: intl.formatMessage(mn.adopt),
                name: c.by.name,
                part,
              })}
              onClick={() => void answer('ADOPTED')}
            >
              {intl.formatMessage(mn.adopt)}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-[0.8125rem] text-muted-foreground">{intl.formatMessage(mn.awaitingReply)}</p>
      )}
      {refused ? (
        <p role="alert" className={`${REFUSAL} text-sm`}>
          {refused}
        </p>
      ) : null}
    </li>
  )
}
