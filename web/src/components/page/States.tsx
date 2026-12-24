import { Link } from '@tanstack/react-router'
import { CircleAlert, Compass, FileQuestionMark, Inbox, Lock, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import { defineMessages, useIntl, type NoMessageValues } from 'react-intl'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/*
 * Page states (redesign E03 T5, design §6): what a page or one of its sections shows while it loads, when it has
 * nothing, when it fails, and when the address is no good, in the Page states boards' words (`States`, `StatesPhone`).
 * Each sits in the content area; the sidebar and the top bar stay.
 */

const messages = defineMessages<{
  loading: NoMessageValues
  slow: NoMessageValues
  clearFilters: NoMessageValues
  errorTitle: NoMessageValues
  reference: { id: string }
  retry: NoMessageValues
  sectionRest: NoMessageValues
  sectionReference: { rest: string; id: string }
  missingTitle: NoMessageValues
  missingDescription: NoMessageValues
  goToInbox: NoMessageValues
  searchMemos: NoMessageValues
  notFoundTitle: NoMessageValues
  notFoundDescription: NoMessageValues
  goToHome: NoMessageValues
  noAccessTitle: NoMessageValues
  noAccessDescription: NoMessageValues
}>({
  loading: { id: 'state.loading', defaultMessage: 'Loading' },
  slow: { id: 'state.loading.slow', defaultMessage: 'Still loading…' },
  clearFilters: { id: 'state.empty.clearFilters', defaultMessage: 'Clear filters' },
  errorTitle: { id: 'state.error.title', defaultMessage: 'Something went wrong' },
  reference: { id: 'state.error.reference', defaultMessage: 'Reference: {id}' },
  retry: { id: 'state.error.retry', defaultMessage: 'Try again' },
  sectionRest: { id: 'state.section.rest', defaultMessage: 'The rest of the page is fine.' },
  sectionReference: { id: 'state.section.reference', defaultMessage: '{rest} Reference: {id}' },
  missingTitle: { id: 'state.missing.title', defaultMessage: 'This memo does not exist, or you cannot see it.' },
  missingDescription: {
    id: 'state.missing.description',
    defaultMessage: 'If someone sent you this link, ask them to share the memo with you.',
  },
  goToInbox: { id: 'state.missing.inbox', defaultMessage: 'Go to Memos' },
  searchMemos: { id: 'state.missing.search', defaultMessage: 'Search memos' },
  notFoundTitle: { id: 'state.notFound.title', defaultMessage: 'This page does not exist.' },
  notFoundDescription: {
    id: 'state.notFound.description',
    defaultMessage: 'Check the address, or start again from Home.',
  },
  goToHome: { id: 'state.home', defaultMessage: 'Go to Home' },
  noAccessTitle: { id: 'state.noAccess.title', defaultMessage: 'You do not have access to this page.' },
  noAccessDescription: {
    id: 'state.noAccess.description',
    defaultMessage:
      'It needs a permission your roles do not give you. If you need it, ask an administrator of your organisation.',
  },
})

/** How long a skeleton waits before it says "Still loading…" (the States board: 10 seconds). */
const SLOW_AFTER_MS = 10_000

/** True once ten seconds have passed since the skeleton appeared. */
function useSlow(): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSlow(true)
    }, SLOW_AFTER_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [])
  return slow
}

/** "Still loading…" under a skeleton, inside its `status` region, so it is read out when it appears. */
function SlowLine({ slow }: { slow: boolean }) {
  const intl = useIntl()
  if (!slow) return null
  return <p className="px-4 py-2 text-center text-sm text-muted-foreground">{intl.formatMessage(messages.slow)}</p>
}

/** Widths of the skeleton rows' first line, so the rows do not read as one block (the board's). */
const LINE_WIDTHS = ['62%', '48%', '70%', '55%', '40%', '66%']

/**
 * A list loading (Rules §6): skeleton rows at the list's real row height ([rowHeight] in px), no spinner. After ten
 * seconds a line under them says "Still loading…". The region is a `status` named "Loading"; the rows are hidden from
 * assistive technology.
 */
export function LoadingState({ rows = 5, rowHeight = 52 }: { rows?: number; rowHeight?: number }) {
  const intl = useIntl()
  const slow = useSlow()
  const twoLines = rowHeight >= 44
  return (
    <div role="status" aria-label={intl.formatMessage(messages.loading)} className="flex flex-col">
      <div aria-hidden="true" className="flex flex-col">
        {Array.from({ length: rows }, (_, i) => (
          <div
            key={i}
            // Each list passes its own row height; set on the element's style object, which the CSP allows.
            style={{ height: rowHeight }}
            className="flex items-center gap-4 px-4 not-first:border-t not-first:border-hover"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-3" style={{ width: LINE_WIDTHS[i % LINE_WIDTHS.length] }} />
              {twoLines ? <Skeleton className="h-2.5 w-[30%]" /> : null}
            </span>
            <Skeleton className="hidden h-3 w-24 sm:block" />
            <Skeleton className="h-5 w-16 rounded-md" />
          </div>
        ))}
      </div>
      <SlowLine slow={slow} />
    </div>
  )
}

/**
 * A detail page loading (the board's "Loading a memo"): the page's own layout in grey, header, tabs, cards and the
 * right column (under the main column on narrow screens). "Still loading…" after ten seconds, as for a list.
 */
export function PageSkeleton() {
  const intl = useIntl()
  const slow = useSlow()
  return (
    <div role="status" aria-label={intl.formatMessage(messages.loading)} className="flex flex-col gap-3.5">
      <div aria-hidden="true" className="flex flex-col gap-3.5">
        <Skeleton className="h-2.5 w-16" />
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-5.5 w-full max-w-90" />
          <Skeleton className="h-5.5 w-18 shrink-0" />
        </div>
        <Skeleton className="h-3 w-full max-w-70" />
        <div className="flex flex-col gap-5 lg:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <Skeleton className="h-9 w-full max-w-95 rounded-lg" />
            <Skeleton className="h-30 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-25 rounded-lg" />
          </div>
          <div className="flex flex-col gap-3 lg:w-75 lg:shrink-0">
            <Skeleton className="h-37.5 rounded-lg" />
            <Skeleton className="h-50 rounded-lg" />
          </div>
        </div>
      </div>
      <SlowLine slow={slow} />
    </div>
  )
}

/** A whole-page state's title is the page's heading (1); the gallery shows them under its own headings. */
type HeadingLevel = 1 | 2 | 3
const HEADINGS = { 1: 'h1', 2: 'h2', 3: 'h3' } as const

/** The centred block the full states share: an icon tile, the title, one sentence, the actions. */
function StateBlock({
  icon: Icon,
  tone = 'neutral',
  title,
  level,
  description,
  actions,
  role,
  boxed = false,
}: {
  icon: LucideIcon
  tone?: 'neutral' | 'danger'
  title: ReactNode
  /** A whole page's state (not found, no access, missing): its title is a heading, the page's own (1) by default. */
  level?: HeadingLevel | undefined
  description?: ReactNode
  actions?: ReactNode
  role?: 'alert'
  /** In a solid bordered box of its own (an empty list, table or page). */
  boxed?: boolean
}) {
  const Title = level === undefined ? 'p' : HEADINGS[level]
  return (
    <div
      role={role}
      data-slot={boxed ? 'empty-state' : undefined}
      className={cn(
        'flex flex-col items-center justify-center gap-2.5 px-6 text-center',
        boxed ? 'rounded-lg border bg-card py-10' : 'py-14',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-10 items-center justify-center rounded-lg',
          tone === 'danger' ? 'bg-status-danger-bg text-status-danger-fg' : 'bg-muted text-foreground',
        )}
      >
        <Icon className="size-5" />
      </span>
      <Title className="text-base font-medium">{title}</Title>
      {description ? <div className="max-w-105 text-sm text-muted-foreground">{description}</div> : null}
      {actions ? <div className="mt-1 flex flex-wrap justify-center gap-2">{actions}</div> : null}
    </div>
  )
}

/**
 * Nothing here (Rules §6; feature updates, item 8: one look for an empty list, table or page): a solid bordered box with
 * an icon, the title, what will appear here in one sentence, and the one [action] that fills it. With filters on and
 * nothing matching, pass [onClearFilters]: the filters stay on screen and "Clear filters" empties them. It brings its
 * border, so it never sits inside another card; a small section of a page says it in one line (`EmptyLine`). Dashed
 * borders are only for places to drop a file.
 */
export function EmptyState({
  title,
  description,
  action,
  onClearFilters,
  icon = Inbox,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  onClearFilters?: () => void
  icon?: LucideIcon
}) {
  const intl = useIntl()
  const clear = onClearFilters ? (
    <Button variant="outline" onClick={onClearFilters}>
      {intl.formatMessage(messages.clearFilters)}
    </Button>
  ) : null
  return (
    <StateBlock
      boxed
      icon={icon}
      title={title}
      description={description}
      actions={
        action || clear ? (
          <>
            {action}
            {clear}
          </>
        ) : undefined
      }
    />
  )
}

/**
 * A small section of a page with nothing in it (attachments, a card's list; item 8): one grey line inside the section's
 * own border, with no icon and no box. A section that has only its heading and a table passes [bordered], which gives the
 * line the border the table had.
 */
export function EmptyLine({
  children,
  className,
  bordered = false,
  ...rest
}: ComponentProps<'p'> & { bordered?: boolean }) {
  return (
    <p
      data-slot="empty-line"
      className={cn('text-sm text-muted-foreground', bordered && 'rounded-lg border bg-card px-4 py-3', className)}
      {...rest}
    >
      {children}
    </p>
  )
}

/** The correlation id a thrown API problem carries (`api/correlation.ts`), if [error] is one. */
function correlationOf(error: unknown): string | undefined {
  return isProblem(error) ? error.correlationId : undefined
}

/**
 * The page could not load: a plain title, the reference for support (the request's correlation id) and "Try again";
 * never technical details (threat model S1). [title] is a sentence from the page's catalogue, or "Something went
 * wrong". The reference is [correlationId], or the one [error] (the failed read's) carries.
 */
export function ErrorState({
  title,
  error,
  correlationId = correlationOf(error),
  onRetry,
}: {
  title?: string | undefined
  error?: unknown
  correlationId?: string | undefined
  onRetry?: (() => void) | undefined
}) {
  const intl = useIntl()
  return (
    <StateBlock
      role="alert"
      icon={CircleAlert}
      tone="danger"
      title={title ?? intl.formatMessage(messages.errorTitle)}
      description={
        correlationId ? (
          <span className="text-xs">{intl.formatMessage(messages.reference, { id: correlationId })}</span>
        ) : undefined
      }
      actions={
        onRetry ? (
          <Button variant="outline" onClick={onRetry}>
            {intl.formatMessage(messages.retry)}
          </Button>
        ) : undefined
      }
    />
  )
}

/**
 * One part of a page failed; the rest stays usable (the board: "The note sheet could not be loaded. The rest of the
 * memo is fine."). [title] says which part, [description] that the rest is fine ("The rest of the page is fine." when
 * left out), then the reference and "Try again".
 */
export function SectionError({
  title,
  description,
  error,
  correlationId = correlationOf(error),
  onRetry,
  className,
}: {
  title: ReactNode
  description?: string
  /** The failed read: its problem's correlation id is the reference, unless [correlationId] is given. */
  error?: unknown
  correlationId?: string | undefined
  onRetry?: (() => void) | undefined
  className?: string
}) {
  const intl = useIntl()
  const rest = description ?? intl.formatMessage(messages.sectionRest)
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-center gap-2.5 rounded-lg border border-status-danger-border bg-status-danger-bg px-3.5 py-3 text-meta text-status-danger-fg',
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 items-start gap-2.5">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        <span className="flex flex-col gap-0.5">
          <strong className="font-semibold">{title}</strong>
          <span>
            {correlationId ? intl.formatMessage(messages.sectionReference, { rest, id: correlationId }) : rest}
          </span>
        </span>
      </span>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry} className="text-foreground">
          {intl.formatMessage(messages.retry)}
        </Button>
      ) : null}
    </div>
  )
}

export interface MissingStateProps {
  /** "This memo does not exist, or you cannot see it." by default; other objects pass their own sentence. */
  title?: ReactNode
  /** "If someone sent you this link, ask them to share the memo with you." by default. */
  description?: ReactNode
  /** "Go to Inbox" and "Search memos" by default. */
  actions?: ReactNode
  /** The title's heading level: 1, the page's heading, unless the state sits under another heading. */
  level?: HeadingLevel
}

/**
 * An object that does not exist or that the person may not see, in the same words for both, so a link never tells
 * that it exists (the board's "Memo not found or not yours to see"). The memo's words unless the page passes its own.
 */
export function MissingState({ title, description, actions, level = 1 }: MissingStateProps) {
  const intl = useIntl()
  return (
    <StateBlock
      level={level}
      icon={FileQuestionMark}
      title={title ?? intl.formatMessage(messages.missingTitle)}
      description={description ?? intl.formatMessage(messages.missingDescription)}
      actions={
        actions ?? (
          <>
            <Button render={<Link to="/inbox" />}>{intl.formatMessage(messages.goToInbox)}</Button>
            <Button variant="outline" render={<Link to="/search" />}>
              {intl.formatMessage(messages.searchMemos)}
            </Button>
          </>
        )
      }
    />
  )
}

/** Where "Go to Home" leads instead of the organisation's Home, in a frame with its own start (the operator console). */
export interface HomeLink {
  to: string
  label: string
}

function HomeButton({ home }: { home: HomeLink | undefined }) {
  const intl = useIntl()
  return <Button render={<Link to={home?.to ?? '/'} />}>{home?.label ?? intl.formatMessage(messages.goToHome)}</Button>
}

/** An address the app does not know: "This page does not exist." with "Go to Home". */
export function NotFoundState({ home, level = 1 }: { home?: HomeLink; level?: HeadingLevel }) {
  const intl = useIntl()
  return (
    <StateBlock
      level={level}
      icon={Compass}
      title={intl.formatMessage(messages.notFoundTitle)}
      description={intl.formatMessage(messages.notFoundDescription)}
      actions={<HomeButton home={home} />}
    />
  )
}

/**
 * A page whose menu entry the person may not see, reached from a shared link or a bookmark (the shell's guard,
 * `app/page-access.ts`). The server still refuses every call; this only gives the right words before the page's own
 * call would fail.
 */
export function NoAccessState({ level = 1 }: { level?: HeadingLevel }) {
  const intl = useIntl()
  return (
    <StateBlock
      level={level}
      icon={Lock}
      title={intl.formatMessage(messages.noAccessTitle)}
      description={intl.formatMessage(messages.noAccessDescription)}
      actions={<HomeButton home={undefined} />}
    />
  )
}

/**
 * The state for a failed read [error] (a thrown API problem, or a network failure):
 * - 403: `NoAccessState`; with [missing] (a page about one object), `MissingState`, the same words as for 404;
 * - 404: `NotFoundState`, or `MissingState` with [missing];
 * - anything else: `ErrorState` with the problem's correlation id (`api/correlation.ts`) and [onRetry].
 * Pages adopt it as their screen epic rebuilds them (E03 design §6).
 */
// eslint-disable-next-line react-refresh/only-export-components -- the mapping belongs beside the states it returns
export function pageStateFor(
  error: unknown,
  { onRetry, missing }: { onRetry?: () => void; missing?: MissingStateProps } = {},
): ReactElement {
  const problem = isProblem(error) ? error : undefined
  const status = problem?.status
  if ((status === 403 || status === 404) && missing) return <MissingState {...missing} />
  if (status === 403) return <NoAccessState />
  if (status === 404) return <NotFoundState />
  return <ErrorState correlationId={problem?.correlationId} onRetry={onRetry} />
}
