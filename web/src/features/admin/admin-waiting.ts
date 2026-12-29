import type { LinkProps } from '@tanstack/react-router'
import type { IntlShape } from 'react-intl'
import { navigation } from '@/app/navigation'
import type { Figure } from '@/components/page/FigureRow'
import type { Todo } from '@/components/page/TodoList'
import { daysBetween } from '@/lib/due'
import type { AdminReads } from './admin-reads'
import { om, omv, type ReviewKind } from './overview-messages'

const daysSince = (iso: string, now: Date) => Math.max(0, daysBetween(new Date(iso), now))

/** How long ago [iso] is, in the largest unit that still says it well: "6 days", "3 weeks", "4 months". */
function ageOf(intl: IntlShape, iso: string, now: Date): string {
  const days = daysSince(iso, now)
  if (days < 14) return intl.formatMessage(omv.days, { count: days })
  if (days < 61) return intl.formatMessage(omv.weeks, { count: Math.floor(days / 7) })
  return intl.formatMessage(omv.months, { count: Math.floor(days / 30.4) })
}

interface Review {
  key: string
  kind: ReviewKind
  name: string
  number: number
  by?: { id?: string | null; name: string } | null | undefined
  at?: string | null | undefined
  link: LinkProps
}

/** The versions in review that someone else sent (four eyes), the longest waiting first. */
function reviewsOf(intl: IntlShape, reads: AdminReads): Review[] {
  const doaLabel = navigation.find((i) => i.id === 'doa')?.label
  const all: Review[] = [
    ...(reads.memoTypes.data ?? []).flatMap((t) =>
      t.pending?.state === 'IN_REVIEW'
        ? {
            key: `memoType-${t.id}`,
            kind: 'memoType' as const,
            name: t.name,
            number: t.pending.number,
            by: t.pending.submittedBy,
            at: t.pending.submittedAt,
            link: {
              to: '/admin/memo-types/$typeId',
              params: { typeId: t.id },
              search: { version: t.pending.number },
            } satisfies LinkProps,
          }
        : [],
    ),
    ...(reads.workflows.data ?? []).flatMap((w) =>
      w.openVersion?.state === 'IN_REVIEW'
        ? {
            key: `workflow-${w.key}`,
            kind: 'workflow' as const,
            name: w.name,
            number: w.openVersion.number,
            by: w.openVersion.submittedBy,
            at: w.openVersion.submittedAt,
            link: {
              to: '/admin/workflows/$key',
              params: { key: w.key },
              search: { version: w.openVersion.number },
            } satisfies LinkProps,
          }
        : [],
    ),
    ...(reads.doa.data ?? []).flatMap((v) =>
      v.state === 'IN_REVIEW'
        ? {
            key: `doa-${String(v.number)}`,
            kind: 'doa' as const,
            name: doaLabel ? intl.formatMessage(doaLabel) : '',
            number: v.number,
            by: v.submittedBy,
            at: v.submittedAt,
            link: { to: '/admin/workflow/doa', search: { version: v.number } } satisfies LinkProps,
          }
        : [],
    ),
    ...(reads.forumTypes.data ?? []).flatMap((t) =>
      t.openState === 'IN_REVIEW' && t.openVersion != null
        ? {
            key: `forumType-${t.id}`,
            kind: 'forumType' as const,
            name: t.name,
            number: t.openVersion,
            by: t.openSubmittedBy,
            at: t.openSubmittedAt,
            link: {
              to: '/admin/committee-types/$typeId',
              params: { typeId: t.id },
              search: { version: t.openVersion },
            } satisfies LinkProps,
          }
        : [],
    ),
  ]
  return all.filter((r) => !r.by?.id || r.by.id !== reads.me).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''))
}

/**
 * "Waiting for you", most urgent first (feature updates, item 38): people who cannot sign in, tasks nobody can finish,
 * emails that did not arrive, then versions to review. Only what an administrator has to act on: a running import is not.
 * [terms] are the organisation's own words (a committee's name).
 */
export function waitingOf(
  intl: IntlShape,
  reads: AdminReads,
  terms: Record<string, string>,
  now: Date = new Date(),
): Todo[] {
  const items: Todo[] = []
  const locked = reads.users.data?.lockedOut
  if (locked && locked.count > 0) {
    const names = locked.people.map((p) => p.name)
    const more = locked.count - names.length
    const only = locked.count === 1 ? locked.people[0] : undefined
    items.push({
      key: 'locked',
      action: intl.formatMessage(om.letBackIn),
      title: intl.formatMessage(omv.lockedOut, { count: locked.count }),
      sub:
        more > 0
          ? intl.formatMessage(omv.lockedOutMore, { names: intl.formatList(names, { type: 'unit' }), more })
          : intl.formatList(names),
      when: locked.since
        ? { text: intl.formatMessage(omv.lockedSince, { days: daysSince(locked.since, now) }), tone: 'overdue' }
        : undefined,
      link: only
        ? { to: '/admin/users/$userId', params: { userId: only.id } }
        : { to: '/admin/users', search: { status: 'LOCKED' } },
    })
  }
  const stuck = reads.tasks.data?.blocked ?? 0
  if (stuck > 0) {
    const oldest = reads.tasks.data?.oldestBlockedAt
    items.push({
      key: 'stuck',
      action: intl.formatMessage(om.giveToSomeoneElse),
      title: intl.formatMessage(omv.stuck, { count: stuck }),
      sub: intl.formatMessage(om.stuckWhy),
      when: oldest
        ? { text: intl.formatMessage(omv.oldest, { age: ageOf(intl, oldest, now) }), tone: 'overdue' }
        : undefined,
      link: { to: '/admin/workflow/tasks', search: { show: 'BLOCKED' } },
    })
  }
  const failed = reads.mail.data?.total ?? 0
  if (failed > 0) {
    items.push({
      key: 'failed',
      action: intl.formatMessage(om.check),
      title: intl.formatMessage(omv.failedEmails, { count: failed }),
      when: { text: intl.formatMessage(om.lastSevenDays), tone: 'warn' },
      link: { to: '/admin/email', search: { log: 'failed' } },
    })
  }
  for (const r of reviewsOf(intl, reads)) {
    items.push({
      key: r.key,
      action: intl.formatMessage(om.review),
      title: intl.formatMessage(omv.version, { name: r.name, number: r.number }),
      ...(r.by ? { sub: intl.formatMessage(omv.sentBy, { ...terms, kind: r.kind, name: r.by.name }) } : {}),
      when: r.at ? { text: intl.formatMessage(omv.sent, { days: daysSince(r.at, now) }), tone: 'plain' } : undefined,
      link: r.link,
    })
  }
  return items
}

/** The three figures, each only for a viewer who may open the list behind it, once its read has answered. */
export function figuresOf(intl: IntlShape, reads: AdminReads, now: Date = new Date()): Figure[] {
  const figures: Figure[] = []
  const users = reads.users.data
  if (users) {
    figures.push(
      {
        key: 'people',
        label: intl.formatMessage(om.people),
        value: intl.formatNumber(users.active + users.locked),
        sub: intl.formatMessage(omv.canSignIn, { except: users.lockedOut.count }),
        link: { to: '/admin/users' },
      },
      {
        key: 'invited',
        label: intl.formatMessage(om.invited),
        value: intl.formatNumber(users.invited),
        sub: intl.formatMessage(omv.longest, {
          count: users.invited,
          age: users.oldestInvitedAt ? ageOf(intl, users.oldestInvitedAt, now) : '',
        }),
        link: { to: '/admin/users', search: { status: 'INVITED' } },
      },
    )
  }
  const overdue = reads.tasks.data?.overdue
  if (overdue != null) {
    figures.push({
      key: 'overdue',
      label: intl.formatMessage(om.overdue),
      value: intl.formatNumber(overdue),
      sub: intl.formatMessage(om.overdueSub),
      link: { to: '/admin/workflow/tasks', search: { show: 'OVERDUE' } },
    })
  }
  return figures
}
