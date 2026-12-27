import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { listMemoForumSubmissionsOptions, listMemoNotesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { NoteEntryView, SubmissionResponse } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { pdmv } from '@/features/forums/papers-decision-messages'
import { isOpen, paperTone } from '@/features/forums/papers'
import { PaperTimeline } from '@/features/forums/PaperTimeline'
import { pm, pmv } from '@/features/forums/papers-messages'
import { useTerms } from '@/features/terms/terms'
import { CardFrame } from './aside/state-card'

/**
 * The memo's committee panel (flow M2, design E02 §10): every paper of the memo, newest first, with its status and
 * timeline ("Sent to the Management Credit Committee", "Accepted for the meeting of 12 Dec", "Returned: reason"). Shown
 * only when the API returns papers; committees above the reader's clearance are left out by the server.
 * Restyled as a right-column card (redesign E05 T11, the `MemoParts` board §10); its content is unchanged.
 */
export function MemoCommittees({ memoId }: { memoId: string }) {
  const intl = useIntl()
  const terms = useTerms()
  const papers = useQuery(listMemoForumSubmissionsOptions({ path: { memoId } }))
  // The note sheet's committee decisions (E06 T10, flow AH): the meeting and the resolution number of a decided paper.
  const notes = useQuery(listMemoNotesOptions({ path: { id: memoId } }))
  const rows = papers.data ?? []
  if (rows.length === 0) return null
  return (
    <CardFrame
      id="memo-committees"
      title={intl.formatMessage(pmv.panelTitle, terms)}
      sub={intl.formatMessage(pmv.panelLead, terms)}
    >
      <ul className="flex flex-col gap-3">
        {rows.map((s) => (
          <li key={s.id} className="flex flex-col gap-2 border-t pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <Link
                to="/committees/$forumId/submissions/$submissionId"
                params={{ forumId: s.forumId, submissionId: s.id }}
                className="text-sm font-medium underline-offset-4 hover:underline"
              >
                {isOpen(s) ? intl.formatMessage(pmv.withForum, { committee: s.forumName }) : s.forumName}
              </Link>
              <Badge tone={paperTone[s.status]}>{intl.formatMessage(pm[s.status])}</Badge>
            </div>
            <DecidedAt submission={s} notes={notes.data?.entries ?? []} />
            {s.waits ? null : (
              <p className="text-xs text-muted-foreground">
                {intl.formatMessage(s.sentBy ? pm.sentForDiscussion : pm.forInformation)}
              </p>
            )}
            <PaperTimeline submission={s} />
          </li>
        ))}
      </ul>
    </CardFrame>
  )
}

/**
 * "Decided at MCC 4/2026 — Approved with conditions — MCC/2026/001" (flow AH) for a decided paper, from the note sheet's
 * FORUM_DECIDED entry of the same committee (the latest one); nothing when the decision came without a meeting.
 */
function DecidedAt({ submission: s, notes }: { submission: SubmissionResponse; notes: NoteEntryView[] }) {
  const intl = useIntl()
  if (s.status !== 'DECIDED') return null
  const note = notes.findLast((n) => n.actionKind === 'FORUM_DECIDED' && n.committee === s.forumName && n.meetingLabel)
  if (!note?.meetingLabel) return null
  const outcome = s.outcome ?? note.committeeOutcome ?? 'other'
  return (
    <p className="text-sm font-medium">
      {note.resolution
        ? intl.formatMessage(pdmv.decidedAt, { meeting: note.meetingLabel, outcome, number: note.resolution })
        : intl.formatMessage(pdmv.decidedAtNoNumber, { meeting: note.meetingLabel, outcome })}
    </p>
  )
}
