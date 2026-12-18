import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { listReadySubmissionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { SubmissionResponse } from '@/api/generated/types.gen'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TrayHandle } from './AgendaDnd'
import { submissionTitle } from './hooks'
import { bm, bmv } from './builder-messages'
import { ap, apv, purposeLabels } from './messages'
import { useAgenda } from './useAgenda'
import { usePhone } from '@/lib/use-media-query'

/**
 * "Ready for an agenda" (flow O2): accepted submissions not yet placed, due by this meeting first. Under the heading,
 * where Add puts a paper; each paper opens its page, and is marked Late once this meeting's papers were due (the
 * `Agenda` board, 2026-12-16).
 */
export function Tray({ ask }: { ask: (s: SubmissionResponse) => void }) {
  const intl = useIntl()
  const { meeting, draft, canAdd, editable } = useAgenda()
  // Phones place papers with "Add to agenda" only (design §4.5): no drag.
  const phone = usePhone()
  const tray = useQuery(
    listReadySubmissionsOptions({
      path: { forumId: meeting.forumId },
      query: { on: meeting.localStartsAt.slice(0, 10) },
    }),
  )
  const list = tray.data ?? []
  const landing = draft.sections.find((s) => s.receivesSubmissions)
  const late = draft.deadlinePassed && draft.changes === 'ANY'
  return (
    <section aria-labelledby="agenda-tray" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 id="agenda-tray" className="text-[0.9375rem] font-semibold">
          {intl.formatMessage(apv.trayTitle, { count: list.length })}
        </h2>
        {list.length ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            {landing && canAdd
              ? intl.formatMessage(bmv.trayLead, { section: landing.title })
              : intl.formatMessage(bm.trayLead)}
          </p>
        ) : null}
      </div>
      {tray.isPending ? <LoadingState rows={2} /> : null}
      {tray.isError ? <ErrorState error={tray.error} onRetry={() => void tray.refetch()} /> : null}
      {tray.isSuccess && !list.length ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ap.trayEmpty)}</p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {list.map((s) => {
          const title = submissionTitle(s)
          const meta = [
            intl.formatMessage(purposeLabels[s.purpose]),
            s.presenter?.name,
            s.triagedAt
              ? intl.formatMessage(bmv.accepted, { date: intl.formatDate(s.triagedAt, { dateStyle: 'medium' }) })
              : undefined,
          ].filter(Boolean)
          return (
            <li key={s.id} className="flex gap-2 rounded-md border bg-background p-3">
              <TrayHandle submissionId={s.id} title={title} enabled={editable && !phone} />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                {s.memo?.reference || late ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    {s.memo?.reference ? (
                      <span dir="ltr" className="font-mono text-xs text-muted-foreground">
                        {s.memo.reference}
                      </span>
                    ) : null}
                    {late ? <Badge tone="warn">{intl.formatMessage(bm.late)}</Badge> : null}
                  </span>
                ) : null}
                <Link
                  to="/committees/$forumId/submissions/$submissionId"
                  params={{ forumId: s.forumId, submissionId: s.id }}
                  dir="auto"
                  className="w-fit font-medium underline decoration-border-strong underline-offset-4 hover:decoration-foreground"
                >
                  {s.memo?.subject ?? title}
                </Link>
                <span className="text-[0.8125rem] text-muted-foreground">{meta.join(' · ')}</span>
                {canAdd ? (
                  <Button
                    variant="outline"
                    className="mt-1 w-fit"
                    aria-label={intl.formatMessage(apv.addToAgendaNamed, { title })}
                    onClick={() => {
                      ask(s)
                    }}
                  >
                    {intl.formatMessage(ap.addToAgenda)}
                  </Button>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
