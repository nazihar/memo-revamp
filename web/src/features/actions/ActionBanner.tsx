import { useQuery } from '@tanstack/react-query'
import {
  CalendarX,
  CircleCheck,
  CircleX,
  Clock3,
  Contrast,
  FilePen,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { getActionEntriesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ActionEntryResponse, ActionResponse } from '@/api/generated/types.gen'
import { StateBanner } from '@/components/page/StateBanner'
import type { StateTone } from '@/components/page/state-tones'
import { Button } from '@/components/ui/button'
import { useMe } from '@/features/auth/session'
import { useTerms, type TermValues } from '@/features/terms/terms'
import { orgToday } from '@/lib/org-today'
import { am } from './messages'
import { om } from './open/messages'
import { givenToOneself } from './open/where-from'
import { overrideWords } from './timeline-words'
import { cancelWord, confidenceWord, day, dayOf, ownerWords } from './words'

interface Standing {
  tone: StateTone
  icon: LucideIcon
  title: string
  lines: string[]
  quote?: string
  answer?: boolean
}

/**
 * "Where the action stands" (the `Action` boards, 2026-12-17), as the banners of the paper, the meeting and the minutes:
 * a draft not sent yet; a new date asked for, with the reason quoted and Answer the request for an officer; overdue by how
 * many working days; due and when, and where the work is; marked as done and waiting to be verified; closed; cancelled.
 * The colour set by hand, a declared interest and a reopened action are lines in it.
 */
export function ActionBanner({
  action: a,
  onAnswer,
  answers,
}: {
  action: ActionResponse
  onAnswer: () => void
  /** Without a committee: the giver's two answers to an action marked as done. */
  answers?: ReactNode
}) {
  const intl = useIntl()
  const terms = useTerms()
  const me = useMe()
  // The owner, now: the banner then speaks to them.
  const mine = !!me.data && me.data.id === a.owner?.holder?.id
  // Who marked it as done and when is the timeline's own entry (the page has it already).
  const asked = Boolean(a.organiser) && a.status === 'DONE_PENDING'
  const entries = useQuery({ ...getActionEntriesOptions({ path: { actionId: a.id } }), enabled: asked })
  const done = asked ? entries.data?.entries.find((e) => e.kind === 'DONE') : undefined
  const s = standing(intl, terms, a, mine, done)
  const lines = [
    ...s.lines,
    ...(a.rag.override ? [overrideWords(intl, a.rag.override)] : []),
    ...(a.reopenCount > 0 ? [intl.formatMessage(am.reopened, { count: a.reopenCount })] : []),
    ...(a.viewerRecused ? [intl.formatMessage(am.recusedNote)] : []),
  ]
  return (
    <StateBanner
      label={intl.formatMessage(am.whereItStands)}
      tone={s.tone}
      icon={s.icon}
      title={s.title}
      lines={lines}
      action={
        answers ??
        (s.answer ? (
          <Button variant="outline" size="sm" onClick={onAnswer}>
            {intl.formatMessage(am.answerRequest)}
          </Button>
        ) : undefined)
      }
    >
      {s.quote ? (
        <blockquote dir="auto" className="rounded-md border bg-card px-3.5 py-2.5 text-sm whitespace-pre-line">
          {intl.formatMessage(am.quoted, { text: s.quote })}
        </blockquote>
      ) : null}
    </StateBanner>
  )
}

/** Whole days from the organisation's today to [date] (both days without a time). */
function daysUntil(date: string): number {
  return Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${orgToday()}T12:00:00Z`)) / 86_400_000)
}

/** For the owner of an action without a committee: what marking it as done does. */
function whoVerifies(intl: IntlShape, a: ActionResponse, giver: string): string {
  return givenToOneself(a) ? intl.formatMessage(om.whenDoneOwn) : intl.formatMessage(om.whenDone, { name: giver })
}

/** Marked as done, without a committee: whoever gave it is asked for their answer. */
function doneWithout(
  intl: IntlShape,
  a: ActionResponse,
  giver: string,
  mine: boolean,
  done?: ActionEntryResponse,
): Standing {
  return {
    tone: 'info',
    icon: CircleCheck,
    title: done?.actor
      ? intl.formatMessage(om.markedDone, { name: done.actor.name, date: dayOf(intl, done.at) })
      : intl.formatMessage(am.standDoneNoDate),
    lines: [
      a.can.verify
        ? intl.formatMessage(om.answerNow)
        : intl.formatMessage(mine ? om.waitsForHear : om.waitsFor, { name: giver }),
    ],
  }
}

function standing(
  intl: IntlShape,
  terms: TermValues,
  a: ActionResponse,
  mine: boolean,
  done?: ActionEntryResponse,
): Standing {
  const can = a.can
  const owner = ownerWords(intl, a.owner)
  const due = a.dueDate ? day(intl, a.dueDate, 'medium') : intl.formatMessage(am.noDue)
  const underway = a.status === 'OPEN' || a.status === 'IN_PROGRESS'

  if (a.status === 'DRAFT') {
    return {
      tone: 'neutral',
      icon: FilePen,
      title: intl.formatMessage(am.standDraft),
      lines: [owner ? intl.formatMessage(am.standDraftOwner, { owner }) : intl.formatMessage(am.standDraftNoOwner)],
    }
  }
  if (a.status === 'CLOSED') {
    return {
      tone: 'ok',
      icon: CircleCheck,
      title: a.closedAt
        ? intl.formatMessage(am.standClosed, { date: dayOf(intl, a.closedAt) })
        : intl.formatMessage(am.standClosedNoDate),
      lines: [],
    }
  }
  if (a.status === 'CANCELLED') {
    return {
      tone: 'neutral',
      icon: CircleX,
      title: a.cancelKind
        ? intl.formatMessage(am.standCancelled, { kind: cancelWord(intl, a.cancelKind) })
        : intl.formatMessage(am.ragCANCELLED),
      lines: a.cancelReason ? [a.cancelReason] : [],
    }
  }
  if (a.status === 'DONE_PENDING') {
    if (a.organiser) return doneWithout(intl, a, a.organiser.name, mine, done)
    return {
      tone: 'info',
      icon: Contrast,
      title: a.lastUpdateAt
        ? intl.formatMessage(am.standDone, { date: dayOf(intl, a.lastUpdateAt) })
        : intl.formatMessage(am.standDoneNoDate),
      lines: [
        can.verify
          ? intl.formatMessage(am.standDoneVerify)
          : mine
            ? intl.formatMessage(am.verifyLater, terms)
            : intl.formatMessage(am.standDoneOthers, terms),
      ],
    }
  }
  const request = a.pendingRequest
  if (request && underway) {
    return {
      tone: 'warn',
      icon: CalendarX,
      title: intl.formatMessage(am.standRequest, {
        name: request.requestedBy.name,
        date: day(intl, request.newDate, 'medium'),
      }),
      lines: [intl.formatMessage(can.decideDue ? am.standRequestAnswer : am.standRequestWait, { current: due })],
      quote: request.reason,
      answer: can.decideDue,
    }
  }
  // Where the work is: not started, or the last update and how it is going.
  const work = () => {
    if (a.status === 'OPEN') {
      return mine
        ? intl.formatMessage(am.standNotStartedYou)
        : owner
          ? intl.formatMessage(am.standNotStarted, { owner })
          : ''
    }
    const last = a.lastUpdateAt
      ? a.confidence
        ? intl.formatMessage(mine ? am.standLastYou : am.standLast, {
            date: dayOf(intl, a.lastUpdateAt),
            confidence: confidenceWord(intl, a.confidence).toLocaleLowerCase(intl.locale),
          })
        : intl.formatMessage(am.standLastPlain, { date: dayOf(intl, a.lastUpdateAt) })
      : ''
    return [intl.formatMessage(am.standInProgress), last].filter(Boolean).join(' ')
  }
  if (a.overdueWorkingDays) {
    return {
      tone: 'danger',
      icon: TriangleAlert,
      title: intl.formatMessage(am.overdueBy, { days: a.overdueWorkingDays }),
      lines: [
        [
          a.dueDate ? intl.formatMessage(am.standOverdueLine, { date: due }) : '',
          mine && can.update ? intl.formatMessage(am.standOverdueYou) : work(),
        ]
          .filter(Boolean)
          .join(' '),
      ],
    }
  }
  const days = a.dueDate ? daysUntil(a.dueDate) : undefined
  return {
    tone: a.rag.colour === 'RED' ? 'danger' : a.rag.colour === 'AMBER' ? 'warn' : 'neutral',
    icon: a.rag.colour === 'RED' ? TriangleAlert : Clock3,
    title:
      days === undefined
        ? intl.formatMessage(am.standNoDue)
        : days < 0
          ? intl.formatMessage(am.standDuePast, { date: due })
          : intl.formatMessage(am.standDue, { date: due, days }),
    lines: [work(), mine && a.organiser ? whoVerifies(intl, a, a.organiser.name) : ''].filter(Boolean),
  }
}
