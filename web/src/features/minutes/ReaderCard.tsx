import { useQuery } from '@tanstack/react-query'
import { MessageSquareText } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { listMinutesCommentsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { commentOnMinutes } from '@/api/generated/sdk.gen'
import type { MinutesCommentResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ComboboxSelect } from '@/components/ui/combobox'
import { useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { CardFrame } from '@/features/memo/aside/state-card'
import { CopyViewer } from './CopyViewer'
import { useMinutesWrite } from './data'
import { BOX, CARD, CARD_TITLE } from './look'
import { mn, mnv } from './messages'
import { fieldProblems, itemName, moment, refusal, weekday, type Minutes, type MinutesItem } from './words'

const MAX_SUGGESTION = 2_000

/**
 * "Minutes to read" for a reader of circulated minutes (flows AF1–AF3), on the meeting page and the minutes page: the
 * deadline, "Read the minutes" (their own copy), "No comments" (asked once) and "Suggest a correction" (per item or in
 * general), then their own comments with the secretary's replies. The next meeting's audience (LINKED) only reads.
 */
export function ReaderCard({
  page,
  meetingName,
  items,
  timeZone,
  headingLevel = 2,
}: {
  page: Minutes
  meetingName: string
  items: MinutesItem[]
  timeZone?: string
  headingLevel?: 2 | 3
}) {
  const intl = useIntl()
  const titleId = useId()
  const [reading, setReading] = useState(false)
  const [asking, setAsking] = useState<'none' | 'suggest'>()
  const [said, setSaid] = useState<string>()
  const saidRef = useRef<HTMLParagraphElement>(null)
  const comments = useQuery({
    ...listMinutesCommentsOptions({ path: { meetingId: page.meetingId } }),
    enabled: page.mayComment || page.answered,
    retry: false,
  })
  const mine = (comments.data?.comments ?? []).filter((c) => c.mine)
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const SubHeading = headingLevel === 2 ? 'h3' : 'h4'
  const saidText =
    said ?? (page.answered && mine.some((c) => c.kind === 'NO_COMMENTS') ? intl.formatMessage(mn.noCommentsSent) : '')
  const done = (text: string) => {
    setSaid(text)
    setAsking(undefined)
    requestAnimationFrame(() => saidRef.current?.focus())
  }
  return (
    <section aria-labelledby={titleId} className={cn(CARD, 'text-sm')}>
      <Heading id={titleId} className={CARD_TITLE}>
        {intl.formatMessage(mnv.draftOf, { meeting: meetingName })}
      </Heading>
      {page.state === 'CIRCULATED' && page.mayComment && page.commentsUntil ? (
        <p>{intl.formatMessage(mnv.commentsBy, { date: weekday(intl, page.commentsUntil, timeZone) })}</p>
      ) : null}
      {page.viewerAccess === 'LINKED' ? <p>{intl.formatMessage(mn.linkedReader)}</p> : null}
      <div className="flex flex-wrap gap-2">
        {page.mayReadCopy ? (
          <Button
            onClick={() => {
              setReading(true)
            }}
          >
            {intl.formatMessage(mn.readMinutes)}
          </Button>
        ) : null}
        {page.mayComment && !page.answered ? (
          <Button
            variant="outline"
            onClick={() => {
              setAsking('none')
            }}
          >
            {intl.formatMessage(mn.noComments)}
          </Button>
        ) : null}
        {page.mayComment ? (
          <Button
            variant="outline"
            onClick={() => {
              setAsking('suggest')
            }}
          >
            {intl.formatMessage(mn.suggestCorrection)}
          </Button>
        ) : null}
      </div>
      <p ref={saidRef} tabIndex={-1} role="status" className={cn('outline-none', !saidText && 'sr-only')}>
        {saidText}
      </p>
      {mine.some((c) => c.kind === 'SUGGESTION') ? (
        <div className="flex flex-col gap-2 border-t pt-3">
          <SubHeading className="font-semibold">{intl.formatMessage(mn.myComments)}</SubHeading>
          <ul className="flex flex-col gap-3">
            {mine
              .filter((c) => c.kind === 'SUGGESTION')
              .map((c) => (
                <MyComment key={c.id} comment={c} timeZone={timeZone} />
              ))}
          </ul>
        </div>
      ) : null}
      {reading ? (
        <CopyViewer
          meetingId={page.meetingId}
          source={{ kind: 'own' }}
          title={intl.formatMessage(mnv.draftOf, { meeting: meetingName })}
          onClose={() => {
            setReading(false)
          }}
        />
      ) : null}
      {asking === 'none' ? (
        <NoCommentsDialog
          page={page}
          onDone={() => {
            done(`${intl.formatMessage(mn.noCommentsSent)} ${intl.formatMessage(mn.laterSuggestion)}`)
          }}
          onClose={() => {
            setAsking(undefined)
          }}
        />
      ) : null}
      {asking === 'suggest' ? (
        <SuggestDialog
          page={page}
          items={items}
          onDone={() => {
            done(intl.formatMessage(mn.suggestionSent))
          }}
          onClose={() => {
            setAsking(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

export function MyComment({
  comment: c,
  timeZone,
  plain = false,
}: {
  comment: MinutesCommentResponse
  timeZone?: string
  /** A row of the minutes page's `Your comments` card, not a box. */
  plain?: boolean
}) {
  const intl = useIntl()
  const part = c.itemNumber ? intl.formatMessage(mnv.item, { number: c.itemNumber }) : intl.formatMessage(mn.inGeneral)
  return (
    <li className={plain ? 'flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0' : BOX}>
      <p className={plain ? 'text-xs text-muted-foreground' : 'text-sm text-muted-foreground'}>
        <MessageSquareText aria-hidden="true" className="me-1 inline size-4" />
        {intl.formatMessage(mnv.partSent, { part, date: moment(intl, c.at, timeZone) })}
      </p>
      <p dir="auto" className="whitespace-pre-line">
        {c.text}
      </p>
      <p className={plain ? 'text-[0.8125rem] text-muted-foreground' : 'text-sm'}>
        {c.response && c.respondedBy
          ? c.responseNote
            ? intl.formatMessage(mnv.responseLineNote, {
                response: intl.formatMessage(mn[c.response]),
                name: c.respondedBy.name,
                note: c.responseNote,
              })
            : intl.formatMessage(mnv.responseLine, {
                response: intl.formatMessage(mn[c.response]),
                name: c.respondedBy.name,
              })
          : intl.formatMessage(mn.awaitingReply)}
      </p>
    </li>
  )
}

/** "No comments", asked once (flow AF3). */
export function NoCommentsDialog({
  page,
  onDone,
  onClose,
}: {
  page: Minutes
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const write = useMinutesWrite()
  return (
    <FormDialog
      title={intl.formatMessage(mn.noCommentsTitle)}
      submitLabel={intl.formatMessage(mn.noComments)}
      onClose={onClose}
      onSubmit={async () => {
        try {
          const body = { kind: 'NO_COMMENTS' as const }
          await write(body, (key) =>
            commentOnMinutes({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
          )
          onDone()
          return undefined
        } catch (problem) {
          return refusal(intl, problem)
        }
      }}
    />
  )
}

/** "Suggest a correction" (flow AF3): which part, and the suggestion. */
export function SuggestDialog({
  page,
  items,
  onDone,
  onClose,
}: {
  page: Minutes
  items: MinutesItem[]
  onDone: () => void
  onClose: () => void
}) {
  const intl = useIntl()
  const write = useMinutesWrite()
  const form = useAppForm({ defaultValues: { itemId: '', text: '' } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(mn.suggestCorrection)}
      description={intl.formatMessage(mn.suggestionHint)}
      submitLabel={intl.formatMessage(mn.sendSuggestion)}
      onClose={onClose}
      onSubmit={async ({ itemId, text }) => {
        try {
          const body = { kind: 'SUGGESTION' as const, text: text.trim(), ...(itemId ? { itemId } : {}) }
          await write(body, (key) =>
            commentOnMinutes({
              path: { meetingId: page.meetingId },
              headers: { 'Idempotency-Key': key },
              body,
              throwOnError: true,
            }),
          )
          onDone()
          return undefined
        } catch (problem) {
          const fields = fieldProblems(intl, problem)
          if (fields.itemId) fields.itemId = intl.formatMessage(mn.itemUnknown)
          return Object.keys(fields).length ? { fields } : refusal(intl, problem)
        }
      }}
    >
      <form.AppField name="itemId">
        {(field) => (
          <field.CustomField label={intl.formatMessage(mn.whichPart)}>
            {(p) => (
              // The meeting's items, as many as the agenda has: a Combobox (redesign E02 design §5). "The minutes in
              // general" is the '' option, so it shows as chosen (ComboboxField reads '' as nothing chosen).
              <ComboboxSelect
                {...p}
                value={field.state.value}
                onValueChange={(next) => {
                  field.handleChange(next ?? '')
                }}
                options={[
                  { value: '', label: intl.formatMessage(mn.inGeneral) },
                  ...items.map((i) => ({ value: i.itemId, label: itemName(intl, i) })),
                ]}
                searchLabel={intl.formatMessage(mn.searchItems)}
                emptyText={intl.formatMessage(mn.noItemsFound)}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField
        name="text"
        validators={{ onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(mn.writeSuggestion)) }}
      >
        {(field) => (
          <field.TextareaField label={intl.formatMessage(mn.suggestion)} required rows={5} maxLength={MAX_SUGGESTION} />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/**
 * "Your comments" on the minutes page (the `Minutes` boards, 2026-12-17): a reader's suggestions with the secretary's
 * replies, as rows of a card. Nothing until they have suggested something.
 */
export function YourComments({ page, timeZone }: { page: Minutes; timeZone?: string }) {
  const intl = useIntl()
  const comments = useQuery({
    ...listMinutesCommentsOptions({ path: { meetingId: page.meetingId } }),
    enabled: page.mayComment || page.answered,
    retry: false,
  })
  const mine = (comments.data?.comments ?? []).filter((c) => c.mine && c.kind === 'SUGGESTION')
  if (!mine.length) return null
  return (
    <CardFrame id="minutes-mine" title={intl.formatMessage(mn.myComments)}>
      <ul className="flex flex-col divide-y divide-border/60 text-sm">
        {mine.map((c) => (
          <MyComment key={c.id} comment={c} timeZone={timeZone} plain />
        ))}
      </ul>
    </CardFrame>
  )
}
