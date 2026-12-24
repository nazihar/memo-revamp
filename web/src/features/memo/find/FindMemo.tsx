import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { findMemos } from '@/api/generated/sdk.gen'
import type { FoundMemoView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Badge } from '@/components/ui/badge'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { referenceOf } from '../memo-fields'
import { statusLabels } from '../memo-messages'
import { statusIcon, statusTone } from '../memo-status'
import { fdm, fdmv } from './find-messages'

/** From how many characters the words are looked for; fewer still show the memos opened recently. */
const MIN_WORDS = 2
/** The longest words the server takes. */
const MAX_WORDS = 200

/** Waits [ms] after the last change of [value] before giving it. */
function useSettled(value: string, ms = 300): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => {
      setSettled(value)
    }, ms)
    return () => {
      clearTimeout(t)
    }
  }, [value, ms])
  return settled
}

/**
 * Finds a memo to link (owner's update 28): one box for part of the number or subject, or the author's name, and under it
 * the memos found, each with its number, subject, type, author, date and status, and its own [action]. Before anything is
 * typed it offers the memos opened recently. Drafts, the memo itself ([linkFrom]) and those already linked are never
 * offered. The words go in the body only (AGENTS.md §3.4).
 */
export function FindMemo({
  linkFrom,
  exclude = [],
  error,
  focused = false,
  action,
}: {
  linkFrom?: string
  exclude?: readonly string[]
  /** The form's problem with the choice ("Required."). */
  error?: string | undefined
  /** The box takes the focus as it shows (back from a choice). */
  focused?: boolean
  /** What a found memo offers: Choose, or Link. [name] is its number and subject. */
  action: (memo: FoundMemoView, name: string) => ReactNode
}) {
  const intl = useIntl()
  const id = useId()
  const [words, setWords] = useState('')
  const typed = useSettled(words.trim())
  const q = typed.length >= MIN_WORDS ? typed : ''
  const found = useQuery({
    queryKey: ['memos', 'find', q, linkFrom, exclude],
    queryFn: async ({ signal }) => {
      const { data } = await findMemos({
        body: {
          ...(q ? { q } : {}),
          ...(linkFrom ? { linkFrom } : {}),
          ...(exclude.length > 0 ? { exclude: exclude.slice(0, 100) } : {}),
        },
        signal,
        throwOnError: true,
      })
      return { words: q, memos: data }
    },
    placeholderData: keepPreviousData,
    // Opened a memo in another tab: it should be offered at once.
    staleTime: 0,
    retry: (count, problem) => count < 1 && !isProblem(problem),
  })
  const rows = found.data?.memos ?? []
  // What the rows shown answer: the last search stays while the next one is on its way.
  const searched = Boolean(found.data?.words)
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focused) box.current?.focus()
  }, [focused])
  return (
    <div className="flex flex-col gap-3">
      <Field label={intl.formatMessage(fdm.label)} hint={intl.formatMessage(fdm.hint)} error={error}>
        {(p) => (
          <Input
            {...p}
            ref={box}
            type="search"
            autoComplete="off"
            maxLength={MAX_WORDS}
            dir="auto"
            value={words}
            onChange={(e) => {
              setWords(e.target.value)
            }}
            onKeyDown={(e) => {
              // Enter looks for the words; it does not send the form around the box.
              if (e.key === 'Enter') e.preventDefault()
            }}
          />
        )}
      </Field>
      <p role="status" className="sr-only">
        {searched && !found.isFetching ? intl.formatMessage(fdmv.count, { count: rows.length }) : ''}
      </p>
      {found.isError ? (
        <p role="alert" className="text-sm text-status-danger-fg">
          {intl.formatMessage(fdm.failed)}
        </p>
      ) : found.isPending ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(fdm.searching)}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(searched ? fdm.none : fdm.noRecent)}</p>
      ) : (
        <section aria-labelledby={`${id}-h`} className="flex flex-col gap-1.5">
          <h3 id={`${id}-h`} className="text-xs font-semibold text-muted-foreground">
            {intl.formatMessage(searched ? fdm.found : fdm.recent)}
          </h3>
          <ul
            aria-labelledby={`${id}-h`}
            className="flex max-h-80 flex-col divide-y divide-border/60 overflow-y-auto rounded-md border"
          >
            {rows.map((memo) => (
              <li key={memo.memoId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                <FoundMemo memo={memo} />
                {action(memo, `${referenceOf(intl, memo.number)} · ${memo.subject}`)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function isStatus(status: string): status is keyof typeof statusLabels {
  return status in statusLabels
}

/** A found memo: its number, subject and status, then its type, author and date. */
export function FoundMemo({ memo }: { memo: FoundMemoView }) {
  const intl = useIntl()
  const facts = [
    memo.typeName,
    memo.authorName,
    intl.formatDate(memo.createdAt, { day: 'numeric', month: 'short', year: 'numeric' }),
  ].filter(Boolean)
  return (
    <span className="flex min-w-0 flex-[1_1_14rem] flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground">{referenceOf(intl, memo.number)}</span>
        {isStatus(memo.status) ? (
          <Badge tone={statusTone[memo.status]} icon={statusIcon[memo.status]}>
            {intl.formatMessage(statusLabels[memo.status])}
          </Badge>
        ) : null}
      </span>
      <span className="text-sm font-medium break-words">{memo.subject}</span>
      <span className="text-xs text-muted-foreground">{facts.join(' · ')}</span>
    </span>
  )
}
