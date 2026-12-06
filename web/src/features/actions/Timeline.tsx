import { useQuery } from '@tanstack/react-query'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { getActionEntriesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ActionResponse } from '@/api/generated/types.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { useTerms } from '@/features/terms/terms'
import { EvidenceLinks } from './Evidence'
import { am } from './messages'
import { headlineOf } from './timeline-words'

/**
 * The action's timeline (design §1.6, flow AL), newest first: updates with what was written, how it is going and their
 * evidence; date changes with the old and new date; owner changes, the colour set by hand, verification, memos and the
 * source's corrections. Entries are never edited: a correction is its own entry, marked as one.
 */
export function Timeline({ action }: { action: ActionResponse }) {
  const intl = useIntl()
  const terms = useTerms()
  const headingId = useId()
  // The page's version is in the key's neighbourhood: every change of the action reloads the timeline (invalidated).
  const entries = useQuery(getActionEntriesOptions({ path: { actionId: action.id } }))
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-base font-semibold">
        {intl.formatMessage(am.timeline)}
      </h2>
      {entries.isPending ? (
        <LoadingState rows={3} />
      ) : entries.isError ? (
        <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />
      ) : entries.data.entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.timelineEmpty)}</p>
      ) : (
        <ol className="flex flex-col">
          {entries.data.entries.map((e) => (
            <li
              key={e.seq}
              className="flex flex-col gap-1 border-t border-hover py-2.5 sm:grid sm:grid-cols-[110px_1fr] sm:gap-3"
            >
              <time dateTime={e.at} className="text-[0.8125rem] text-muted-foreground tabular-nums">
                {intl.formatDate(e.at, { day: 'numeric', month: 'short', year: 'numeric' })}
              </time>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="text-sm font-medium">{headlineOf(intl, terms, e, action)}</p>
                {e.corrects ? (
                  <p className="text-[0.8125rem] text-muted-foreground">{intl.formatMessage(am.correction)}</p>
                ) : null}
                {e.text ? (
                  <p dir="auto" className="text-sm whitespace-pre-line">
                    {intl.formatMessage(am.quoted, { text: e.text })}
                  </p>
                ) : null}
                <EvidenceLinks files={e.files} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
