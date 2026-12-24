import { useQuery } from '@tanstack/react-query'
import { useIntl, type IntlShape } from 'react-intl'
import { getMemoHistoryOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { LoadingState, SectionError } from '@/components/page/States'
import { actionLabels } from './memo-messages'
import { actionsOf, type RoundAction } from './overview/outcome-facts'
import { tm } from './parts-messages'

interface Row {
  key: string
  at: string
  who: string
  what: string
  round?: number
}

/** "Returned · for Ann · Head of Credit · to Bob · document version 2": the action as today's labels word it, with its facts. */
function what(intl: IntlShape, a: RoundAction): string {
  const parts = [intl.formatMessage(actionLabels[a.kind])]
  if (a.actingFor) parts.push(intl.formatMessage(tm.forName, { name: a.actingFor.name }))
  if (a.step) parts.push(a.step)
  if (a.to.length > 0) parts.push(intl.formatMessage(tm.toNames, { names: a.to.map((t) => t.name).join(', ') }))
  if (a.documentNumber) parts.push(intl.formatMessage(tm.documentVersion, { version: a.documentNumber }))
  return parts.join(' · ')
}

/**
 * The History tab (redesign E05 T17, design §12, the state boards): one row per action of the memo's workflow, newest
 * first, "{time} · {who} {what}" with its round, worded as the note sheet's events are (`actionLabels`). The draft's
 * creation is the last row, so the tab is never empty. A failed read says so in its place; the rest of the page works.
 */
export function MemoHistory({ memo }: { memo: MemoView }) {
  const intl = useIntl()
  const history = useQuery(getMemoHistoryOptions({ path: { id: memo.id } }))
  if (history.isPending) return <LoadingState rows={4} />
  if (history.isError) {
    return (
      <SectionError
        title={intl.formatMessage(tm.historyFailed)}
        description={intl.formatMessage(tm.historyFailedRest)}
        correlationId={isProblem(history.error) ? history.error.correlationId : undefined}
        onRetry={() => void history.refetch()}
      />
    )
  }
  const rows: Row[] = actionsOf(history.data)
    .reverse()
    .map((a) => ({
      key: String(a.seq),
      at: a.occurredAt,
      who: a.actor.name,
      what: what(intl, a),
      round: a.round,
    }))
  // The author's reminders (owner's update 25) are not workflow actions; they take their place by time.
  for (const round of history.data) {
    for (const r of round.reminders) {
      rows.push({
        key: `reminder-${r.at}`,
        at: r.at,
        who: r.by.name,
        what: intl.formatMessage(tm.reminded, { count: r.recipients }),
        round: round.round,
      })
    }
  }
  rows.sort((a, b) => b.at.localeCompare(a.at))
  rows.push({
    key: 'created',
    at: memo.createdAt,
    who: memo.initiator?.name ?? '',
    what: intl.formatMessage(tm.created),
  })
  return (
    <section
      aria-label={intl.formatMessage(tm.history)}
      className="rounded-lg border bg-card px-4 py-2 text-card-foreground"
    >
      <ol>
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-hover py-2 text-meta last:border-b-0"
          >
            <time dateTime={row.at} className="w-32 shrink-0 text-muted-foreground tabular-nums">
              {intl.formatDate(row.at, { dateStyle: 'medium', timeStyle: 'short' })}
            </time>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{row.who}</span> {row.what}
            </span>
            {row.round ? (
              <span className="shrink-0 text-xs text-muted-foreground">
                {intl.formatMessage(tm.round, { round: row.round })}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  )
}
