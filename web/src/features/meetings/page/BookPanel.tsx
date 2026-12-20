import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { BookOpen, RotateCcw, Users } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getAgendaDraftOptions,
  getBookStatusQueryKey,
  listForumMembersOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { compileBook, getBookAs } from '@/api/generated/sdk.gen'
import type { BookStatusResponse, MeetingResponse } from '@/api/generated/types.gen'
import { isProblem, PROBLEM } from '@/api/http'
import { DocViewer, type Opening } from '@/components/doc-viewer/DocViewer'
import { SectionError } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { CardFrame } from '@/features/memo/aside/state-card'
import { newIdempotencyKey } from '@/lib/idempotency'
import { audienceOf } from '../agenda/audience'
import { meetingName } from '../shared'
import { bk, bkv } from './book-messages'
import { bookUrl, described, notFound, openable, openAs, useBookStatus, type BookState } from './book'
import { keepTab } from './search'

const BUTTON = 'max-sm:min-h-11'

/** The failed states, where the reason is said and secretaries may compile again. */
const FAILED: ReadonlySet<BookState> = new Set(['FAILED', 'PARTLY_FAILED'])

/** Why the book (or some of its versions) failed, in words, each reason once. */
function reasons(intl: IntlShape, status: BookStatusResponse): string[] {
  const codes = [
    status.planError,
    ...(status.books ?? []).filter((b) => b.state === 'FAILED').map((b) => b.error ?? 'OTHER'),
  ].filter((c): c is string => Boolean(c))
  const said = (code: string) => {
    switch (code) {
      case 'TOO_MANY_PAGES':
      case 'TIME_LIMIT':
      case 'SPOOL_FULL':
      case 'GAVE_UP':
      case 'TOO_MANY_VIEWS':
      case 'PLAN_TOO_LARGE':
        return intl.formatMessage(bk[code])
      default:
        return intl.formatMessage(bk.otherReason)
    }
  }
  return [...new Set(codes.map(said))]
}

/** A refused "Compile again" in one sentence. */
function compileRefusal(intl: IntlShape, problem: unknown): string {
  if (isProblem(problem)) {
    if (problem.reason === 'NOTHING_TO_COMPILE') return intl.formatMessage(bk.NOTHING_TO_COMPILE)
    if (problem.status === 429 || problem.type === PROBLEM.rateLimited) return intl.formatMessage(bk.tooOften)
  }
  return intl.formatMessage(bk.compileRefused)
}

/**
 * The "Board book" panel above the agenda on the officers' Agenda tab (Phase 5 E01 T5, design §6), loaded with the
 * page only for officers. The server decides who sees it (404 to anyone else: no panel). By state:
 * - none: "The book is made when the agenda is published.";
 * - planning, compiling ("Compiling… n of N pages" with a progress bar) and waiting for papers to convert, asked again
 *   every 2 s, 2 s and 15 s; screen readers hear the state and the progress by quarters, politely;
 * - ready: "Revision 3 · 412 pages" (the officer's own marked Yours), "3 versions for 15 people", Open the book and
 *   See someone's book (not for an officer recused from an item: the server says so with `mayPreview`);
 * - failed or partly failed: the reasons in words, and Compile again for secretaries (`mayCompile`).
 * A book opens in the document viewer, the whole window, with its outline; it has its own address (`?book=` or `?as=`),
 * so the browser's Back closes it, and focus returns to the button that opened it.
 */
export default function BookPanel({ meeting }: { meeting: MeetingResponse }) {
  const intl = useIntl()
  const titleId = useId()
  const status = useBookStatus(meeting.id, true)
  const openRef = useRef<HTMLButtonElement>(null)
  const seeRef = useRef<HTMLButtonElement>(null)
  const viewer = useBookViewer(meeting, openRef, seeRef)
  const [seeing, setSeeing] = useState(false)

  if (status.isPending) return viewer.element
  if (status.isError) {
    if (notFound(status.error)) return viewer.element
    return (
      <>
        <SectionError
          title={intl.formatMessage(bk.readFailed)}
          error={status.error}
          onRetry={() => void status.refetch()}
          className="print:hidden"
        />
        {viewer.element}
      </>
    )
  }
  const s = status.data
  const state = s.state ?? 'NONE'
  const book = described(s)
  const toOpen = openable(s)
  const ready = state === 'READY' || state === 'PARTLY_FAILED'
  const people = (s.books ?? []).reduce((sum, b) => sum + (b.readers ?? 0), 0)
  const line = stateLine(intl, s, state, book?.pages ?? 0)
  return (
    <>
      <CardFrame
        id={titleId}
        title={intl.formatMessage(bk.title)}
        sub={line}
        end={ready && book?.mine ? <Badge tone="muted">{intl.formatMessage(bk.yours)}</Badge> : undefined}
        className="text-sm print:hidden"
      >
        <p role="status" className="sr-only">
          {said(intl, s, state, line)}
        </p>
        {state === 'COMPILING' ? (
          <Progress labelledBy={titleId} done={s.pagesDone ?? 0} total={s.pagesTotal ?? 0} />
        ) : null}
        {ready ? (
          <div className="flex flex-col gap-0.5 text-text-2">
            {book?.builtForRevision && s.revision && book.builtForRevision < s.revision ? (
              <p>{intl.formatMessage(bkv.unchangedSince, { revision: book.builtForRevision })}</p>
            ) : null}
            <p>{intl.formatMessage(bkv.versions, { books: s.books?.length ?? 0, people })}</p>
            {book?.unavailablePapers ? (
              <p>{intl.formatMessage(bkv.unavailable, { count: book.unavailablePapers })}</p>
            ) : null}
          </div>
        ) : null}
        {FAILED.has(state) ? <Failure status={s} state={state} meetingId={meeting.id} /> : null}
        {toOpen?.bookId || (ready && s.mayPreview) ? (
          <div className="flex flex-wrap gap-2">
            {toOpen?.bookId ? (
              <Button
                ref={openRef}
                variant="outline"
                className={BUTTON}
                onClick={() => {
                  if (toOpen.bookId) viewer.open({ book: toOpen.bookId })
                }}
              >
                <BookOpen aria-hidden="true" />
                {intl.formatMessage(bk.open)}
              </Button>
            ) : null}
            {ready && s.mayPreview ? (
              <Button
                ref={seeRef}
                variant="outline"
                className={BUTTON}
                onClick={() => {
                  setSeeing(true)
                }}
              >
                <Users aria-hidden="true" />
                {intl.formatMessage(bk.seeSomeone)}
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardFrame>
      {seeing ? (
        <SeeSomeone
          meeting={meeting}
          onOpen={(as) => {
            setSeeing(false)
            viewer.open({ as })
          }}
          onClose={() => {
            setSeeing(false)
          }}
        />
      ) : null}
      {viewer.element}
    </>
  )
}

/** The line under the panel's title: what the book is now. */
function stateLine(intl: IntlShape, s: BookStatusResponse, state: BookState, pages: number): string {
  switch (state) {
    case 'NONE':
      return intl.formatMessage(bk.none)
    case 'PLANNING':
      return intl.formatMessage(bk.planning)
    case 'COMPILING':
      return intl.formatMessage(bkv.compiling, { done: s.pagesDone ?? 0, total: s.pagesTotal ?? 0 })
    case 'WAITING':
      return intl.formatMessage(bk.waiting)
    case 'FAILED':
      return intl.formatMessage(bk.failed)
    case 'READY':
    case 'PARTLY_FAILED':
      return intl.formatMessage(bkv.ready, { revision: s.revision ?? 0, pages })
  }
}

/** What screen readers hear: the state line, with the progress by quarters while compiling (not every 2 s). */
function said(intl: IntlShape, s: BookStatusResponse, state: BookState, line: string): string {
  if (state !== 'COMPILING') return line
  const total = s.pagesTotal ?? 0
  const quarter = total > 0 ? Math.floor(((s.pagesDone ?? 0) / total) * 4) / 4 : 0
  return intl.formatMessage(bkv.compilingSaid, { done: quarter })
}

/** The compile's progress over every wanted version, named by the panel's title. */
function Progress({ labelledBy, done, total }: { labelledBy: string; done: number; total: number }) {
  const max = Math.max(total, 1)
  const now = Math.min(Math.max(done, 0), max)
  return (
    <div
      role="progressbar"
      aria-labelledby={labelledBy}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={now}
      className="h-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary" style={{ inlineSize: `${String((now / max) * 100)}%` }} />
    </div>
  )
}

/** The failure in words and, for secretaries, Compile again; a refusal is said here, never in a toast. */
function Failure({ status: s, state, meetingId }: { status: BookStatusResponse; state: BookState; meetingId: string }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string>()
  const failed = (s.books ?? []).filter((b) => b.state === 'FAILED').length
  const compile = async () => {
    setBusy(true)
    setRefused(undefined)
    try {
      const answer = await compileBook({
        path: { meetingId },
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        throwOnError: true,
      })
      queryClient.setQueryData(getBookStatusQueryKey({ path: { meetingId } }), answer.data)
      toast.show(intl.formatMessage(bk.compileAsked), 'success')
    } catch (problem) {
      setRefused(compileRefusal(intl, problem))
      void queryClient.invalidateQueries({ queryKey: getBookStatusQueryKey({ path: { meetingId } }) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        {state === 'PARTLY_FAILED' ? <p>{intl.formatMessage(bkv.partlyFailed, { failed })}</p> : null}
        {reasons(intl, s).map((r) => (
          <p key={r} className="text-status-danger-fg">
            {r}
          </p>
        ))}
      </div>
      {s.mayCompile ? (
        <Button variant="outline" className={`${BUTTON} w-fit`} disabled={busy} onClick={() => void compile()}>
          <RotateCcw aria-hidden="true" />
          {intl.formatMessage(bk.compileAgain)}
        </Button>
      ) : null}
      {refused ? (
        <p role="alert" className="text-status-danger-fg">
          {refused}
        </p>
      ) : null}
    </div>
  )
}

/** "See someone's book": a person of the meeting's audience, checked with the server before the viewer opens. */
function SeeSomeone({
  meeting,
  onOpen,
  onClose,
}: {
  meeting: MeetingResponse
  onOpen: (userId: string) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const audience = useAudience(meeting)
  const form = useAppForm({ defaultValues: { person: '' } })
  const submit = async ({ person }: { person: string }): Promise<string | undefined> => {
    try {
      await getBookAs({ path: { meetingId: meeting.id, userId: person }, throwOnError: true })
      onOpen(person)
      return undefined
    } catch (problem) {
      if (isProblem(problem)) {
        if (problem.reason === 'RECUSED') return intl.formatMessage(bk.RECUSED)
        if (problem.status === 422) return intl.formatMessage(bk.NOT_IN_AUDIENCE)
      }
      throw problem
    }
  }
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(bk.seeTitle)}
      description={intl.formatMessage(bk.seeLead)}
      submitLabel={intl.formatMessage(bk.openTheirs)}
      cancelLabel={intl.formatMessage(bk.cancel)}
      onSubmit={submit}
      onClose={onClose}
    >
      <form.AppField name="person" validators={{ onDynamic: required }}>
        {(field) => (
          <field.ComboboxField
            label={intl.formatMessage(bk.person)}
            required
            options={audience.map((p) => ({ value: p.id, label: p.name }))}
            searchLabel={intl.formatMessage(bk.searchPeople)}
            emptyText={intl.formatMessage(bk.noPeople)}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/**
 * The meeting's audience by name, as the agenda builder has it (the same reads, so the same cache); read only while
 * [enabled] (the picker is open, or a book is open as someone).
 */
function useAudience(meeting: MeetingResponse, enabled = true) {
  const members = useQuery({ ...listForumMembersOptions({ path: { forumId: meeting.forumId } }), enabled })
  const draft = useQuery({ ...getAgendaDraftOptions({ path: { meetingId: meeting.id } }), enabled, retry: false })
  return useMemo(
    () => (enabled ? audienceOf(members.data, meeting.guests, draft.data?.sections) : []),
    [enabled, members.data, meeting.guests, draft.data?.sections],
  )
}

/**
 * The book open in the viewer, from the address: `?book=` a version by its id, `?as=` someone's book now. Opening
 * pushes the address (so Back closes it) and closing goes back; a book opened from a link or a reload closes by
 * replacing the address. Focus then returns to the button that opens that kind of book.
 */
function useBookViewer(
  meeting: MeetingResponse,
  openRef: RefObject<HTMLButtonElement | null>,
  seeRef: RefObject<HTMLButtonElement | null>,
) {
  const intl = useIntl()
  const router = useRouter()
  const navigate = useNavigate({ from: '/meetings/$meetingId' })
  const search = useSearch({ from: '/_shell/_signedIn/meetings/$meetingId' })
  const pushed = useRef(false)
  const last = useRef<'book' | 'as' | undefined>(undefined)
  const shown = search.book ? 'book' : search.as ? 'as' : undefined
  useEffect(() => {
    if (shown) {
      last.current = shown
      return
    }
    pushed.current = false
    const was = last.current
    last.current = undefined
    if (was) (was === 'book' ? openRef : seeRef).current?.focus()
  }, [shown, openRef, seeRef])

  const people = useAudience(meeting, Boolean(search.as))
  const audience = search.as ? people.find((p) => p.id === search.as)?.name : undefined
  const open = (to: { book: string } | { as: string }) => {
    pushed.current = true
    void navigate({ search: { ...keepTab(search), ...to } })
  }
  const close = () => {
    if (pushed.current) {
      pushed.current = false
      router.history.back()
    } else {
      void navigate({ search: keepTab(search), replace: true })
    }
  }
  const name = meetingName(meeting)
  const opening = useMemo<(() => Promise<Opening>) | undefined>(() => {
    if (search.book) {
      const url = bookUrl(meeting.id, search.book)
      return () => Promise.resolve<Opening>({ state: 'ready', url })
    }
    if (search.as) return openAs(meeting.id, search.as)
    return undefined
  }, [meeting.id, search.book, search.as])
  const element = opening ? (
    <DocViewer
      key={search.book ?? `as:${search.as ?? ''}`}
      use="book"
      title={
        search.as && audience
          ? intl.formatMessage(bkv.viewerTitleAs, { meeting: name, name: audience })
          : intl.formatMessage(bkv.viewerTitle, { meeting: name })
      }
      open={opening}
      onClose={close}
    />
  ) : null
  return { open, element }
}
