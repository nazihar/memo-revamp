import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { BookOpen, ChevronDown, RotateCcw, Users } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getAgendaDraftOptions,
  getBookStatusQueryKey,
  listForumMembersOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { compileBook, getBookAs } from '@/api/generated/sdk.gen'
import type { BookChangesResponse, BookStatusResponse } from '@/api/generated/types.gen'
import type { CommitteeMeeting } from '@/features/meetings/committee'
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
import { bk, bkv, flagWords } from './book-messages'
import {
  bookUrl,
  confirmBook,
  described,
  notFound,
  openable,
  openAs,
  useBookChanges,
  useBookStatus,
  type BookState,
  type CopiesState,
  type OpenedAs,
} from './book'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { useBookViewer as useReaderViewer } from './my-book'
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
        return status.pageCap
          ? intl.formatMessage(bkv.tooManyPages, { cap: status.pageCap })
          : intl.formatMessage(bk[code])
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
export default function BookPanel({ meeting }: { meeting: CommitteeMeeting }) {
  const intl = useIntl()
  const titleId = useId()
  const status = useBookStatus(meeting.id, true)
  const openRef = useRef<HTMLButtonElement>(null)
  const seeRef = useRef<HTMLButtonElement>(null)
  const viewer = useBookViewer(meeting, openRef, seeRef)
  const reader = useReaderViewer()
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
  const copies = ready ? (s.copiesState ?? 'NONE') : 'NONE'
  const copiesFailed = copies === 'PARTLY_FAILED' ? (s.copies?.failed ?? 0) : 0
  const unavailable = unavailableLine(intl, s, book?.unavailablePapers ?? 0)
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
            {unavailable ? <p>{unavailable}</p> : null}
          </div>
        ) : null}
        {copies === 'NONE' ? null : <Copies status={s} state={copies} />}
        {copies === 'MAKING' && s.myBookId && !s.myCopyId ? (
          <p className="text-text-2">{intl.formatMessage(bk.myCopyMaking)}</p>
        ) : null}
        {FAILED.has(state) || copiesFailed ? (
          <Failure status={s} state={state} copiesFailed={copiesFailed} meetingId={meeting.id} />
        ) : null}
        {ready && (s.revision ?? 0) > 1 ? (
          <BookChanges key={s.revision} meetingId={meeting.id} revision={s.revision ?? 0} />
        ) : null}
        {toOpen?.bookId || (ready && s.mayPreview) ? (
          <div className="flex flex-wrap gap-2">
            {toOpen?.bookId ? (
              <Button
                ref={openRef}
                variant="outline"
                className={BUTTON}
                onClick={() => {
                  if (s.myCopyId) reader.open()
                  else if (toOpen.bookId) viewer.openBook(toOpen.bookId)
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
          confirm={viewer.confirm}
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
      return s.waitingPapers
        ? intl.formatMessage(bkv.waitingFor, { count: s.waitingPapers })
        : intl.formatMessage(bk.waiting)
    case 'FAILED':
      return intl.formatMessage(bk.failed)
    case 'READY':
    case 'PARTLY_FAILED':
      return intl.formatMessage(bkv.ready, { revision: s.revision ?? 0, pages })
  }
}

/**
 * The papers that could not be included (E02 T4): their titles when the officer may read them (the server names only
 * those), else the count; [fallback] is the described version's count when the status has none.
 */
function unavailableLine(intl: IntlShape, s: BookStatusResponse, fallback: number): string | undefined {
  const count = s.unavailablePapers ?? fallback
  if (!count) return undefined
  const titles = (s.unavailable ?? []).map((p) => p.title).filter((t): t is string => Boolean(t))
  if (!titles.length) return intl.formatMessage(bkv.unavailable, { count })
  const list = intl.formatList(titles, { type: 'conjunction' })
  return intl.formatMessage(titles.length >= count ? bkv.unavailableNamed : bkv.unavailableSome, {
    count,
    titles: list,
  })
}

/** What screen readers hear: the state line, with the progress by quarters while compiling (not every 2 s). */
function said(intl: IntlShape, s: BookStatusResponse, state: BookState, line: string): string {
  if (state !== 'COMPILING') return line
  return intl.formatMessage(bkv.compilingSaid, { done: quarterOf(s.pagesDone ?? 0, s.pagesTotal ?? 0) })
}

/** A quarter of the way, for what screen readers hear (not every 2 s). */
function quarterOf(done: number, total: number): number {
  return total > 0 ? Math.floor((Math.min(Math.max(done, 0), total) / total) * 4) / 4 : 0
}

/**
 * A progress bar: the compile's over every wanted version, named by the panel's title ([labelledBy]), or the copies'
 * ([label]).
 */
function Progress({
  labelledBy,
  label,
  done,
  total,
}: {
  labelledBy?: string
  label?: string
  done: number
  total: number
}) {
  const max = Math.max(total, 1)
  const now = Math.min(Math.max(done, 0), max)
  return (
    <div
      role="progressbar"
      aria-labelledby={labelledBy}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={now}
      className="h-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary" style={{ inlineSize: `${String((now / max) * 100)}%` }} />
    </div>
  )
}

/**
 * The readers' copies of the READY books (E02 T4, design §6): "Making copies… 9 of 15" with a progress bar while they
 * are made (screen readers hear it by quarters), then "15 copies made, each marked with its reader's name". The copies
 * that could not be made are said by [Failure], with Compile again.
 */
function Copies({ status: s, state }: { status: BookStatusResponse; state: CopiesState }) {
  const intl = useIntl()
  const ready = s.copies?.ready ?? 0
  const wanted = s.copies?.wanted ?? 0
  const making = state === 'MAKING'
  const line = making
    ? intl.formatMessage(bkv.copiesMaking, { ready, wanted })
    : ready
      ? intl.formatMessage(bkv.copiesReady, { count: ready })
      : undefined
  return (
    <div className="flex flex-col gap-1.5">
      {line ? <p className="text-text-2">{line}</p> : null}
      {making ? <Progress label={intl.formatMessage(bk.copiesBar)} done={ready} total={wanted} /> : null}
      <p role="status" className="sr-only">
        {making ? intl.formatMessage(bkv.copiesMakingSaid, { done: quarterOf(ready, wanted) }) : line}
      </p>
    </div>
  )
}

/**
 * The failure in words and, for secretaries, Compile again (which also makes again the [copiesFailed] copies that could
 * not be made); a refusal is said here, never in a toast.
 */
function Failure({
  status: s,
  state,
  copiesFailed,
  meetingId,
}: {
  status: BookStatusResponse
  state: BookState
  copiesFailed: number
  meetingId: string
}) {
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
        {FAILED.has(state)
          ? reasons(intl, s).map((r) => (
              <p key={r} className="text-status-danger-fg">
                {r}
              </p>
            ))
          : null}
        {copiesFailed ? (
          <p className="text-status-danger-fg">{intl.formatMessage(bkv.copiesFailed, { count: copiesFailed })}</p>
        ) : null}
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

/**
 * "What changed in revision n" (E02 T4, design §6), a disclosure read once it is opened: who got a new version of their
 * book and how many did not, then each group of readers who moved to the same book with its changed lines ("Item 5 ·
 * Term loan: paper replaced"; titles only where the server gives them), the lines gone (counted) and a change of the
 * meeting's details. An officer recused from an item gets the numbers only.
 */
function BookChanges({ meetingId, revision }: { meetingId: string; revision: number }) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  const changes = useBookChanges(meetingId, revision, open)
  return (
    <details
      className="group text-sm"
      onToggle={(event) => {
        setOpen(event.currentTarget.open)
      }}
    >
      <summary className={`${BUTTON} flex w-fit cursor-pointer items-center gap-1.5 py-1 font-medium`}>
        {intl.formatMessage(bkv.changesTitle, { revision })}
        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-1 flex flex-col gap-2">
        {changes.isPending ? (
          <p role="status" className="text-muted-foreground">
            {intl.formatMessage(bk.changesReading)}
          </p>
        ) : changes.isError ? (
          <SectionError
            title={intl.formatMessage(bk.changesFailed)}
            error={changes.error}
            onRetry={() => void changes.refetch()}
          />
        ) : (
          <ChangesOf changes={changes.data} />
        )}
      </div>
    </details>
  )
}

/** The changes of a revision, as [BookChanges] says them. */
function ChangesOf({ changes }: { changes: BookChangesResponse }) {
  const intl = useIntl()
  const groups = changes.groups ?? []
  return (
    <>
      <p>
        {intl.formatMessage(bkv.changesWho, {
          changed: changes.newVersionFor ?? 0,
          unchanged: changes.unchanged ?? 0,
        })}
      </p>
      {changes.countsOnly ? <p className="text-muted-foreground">{intl.formatMessage(bk.changesCountsOnly)}</p> : null}
      {groups.length ? (
        <ul className="flex flex-col gap-2">
          {groups.map((group) => {
            const items = group.items ?? []
            return (
              <li key={`${group.fromBookId ?? 'first'}-${group.toBookId ?? ''}`} className="flex flex-col gap-0.5">
                <p className="font-medium">
                  {group.fromBookId
                    ? intl.formatMessage(bkv.changesGroup, {
                        readers: group.readers ?? 0,
                        items: group.itemsChanged ?? 0,
                      })
                    : intl.formatMessage(bkv.changesFirst, { readers: group.readers ?? 0 })}
                </p>
                {items.length || group.removed || group.details ? (
                  <ul className="flex list-disc flex-col gap-0.5 ps-6 text-text-2">
                    {items.map((item, index) => (
                      <li key={`${item.number ?? ''}-${String(index)}`}>
                        {item.title
                          ? intl.formatMessage(bkv.changeLineTitled, {
                              number: item.number ?? '',
                              title: item.title,
                              changes: flagWords(intl, item),
                            })
                          : intl.formatMessage(bkv.changeLine, {
                              number: item.number ?? '',
                              changes: flagWords(intl, item),
                            })}
                      </li>
                    ))}
                    {group.removed ? <li>{intl.formatMessage(bkv.changesRemoved, { count: group.removed })}</li> : null}
                    {group.details ? <li>{intl.formatMessage(bk.changesDetails)}</li> : null}
                  </ul>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </>
  )
}

/** "See someone's book": a person of the meeting's audience, checked with the server before the viewer opens. */
function SeeSomeone({
  meeting,
  confirm,
  onOpen,
  onClose,
}: {
  meeting: CommitteeMeeting
  /** Their book without a name (no copy made yet) needs the officer's step-up first; false when it was cancelled. */
  confirm: (bookId: string, as: string) => Promise<boolean>
  onOpen: (userId: string) => void
  onClose: () => void
}) {
  const intl = useIntl()
  const audience = useAudience(meeting)
  const form = useAppForm({ defaultValues: { person: '' } })
  const submit = async ({ person }: { person: string }): Promise<string | undefined> => {
    try {
      const { data } = await getBookAs({ path: { meetingId: meeting.id, userId: person }, throwOnError: true })
      const copyReady = data.copy?.state === 'READY' && Boolean(data.copy.copyId)
      // Cancelled: the dialog stays as it was, nothing said.
      if (data.state === 'READY' && !copyReady && data.bookId && !(await confirm(data.bookId, person))) return undefined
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
function useAudience(meeting: CommitteeMeeting, enabled = true) {
  const members = useQuery({ ...listForumMembersOptions({ path: { forumId: meeting.forumId } }), enabled })
  const draft = useQuery({ ...getAgendaDraftOptions({ path: { meetingId: meeting.id } }), enabled, retry: false })
  return useMemo(
    () => (enabled ? audienceOf(members.data, meeting.guests, draft.data?.sections) : []),
    [enabled, members.data, meeting.guests, draft.data?.sections],
  )
}

/** Books whose step-up a button just confirmed (M4): the viewer opening them does not ask again (once). */
const justConfirmed = new Set<string>()
const confirmedKey = (meetingId: string, bookId: string, as?: string) => `${meetingId}:${bookId}:${as ?? ''}`

/**
 * The book open in the viewer, from the address: `?book=` a version by its id (the book without a reader's name, said in the title: what Open the book opens while the
 * officer's copy is being made, or for an officer who reads no book), `?as=` someone's book now (their copy once it is
 * made, "Copy for {name}"). Opening pushes the address (so Back closes it) and closing goes back; a book opened from a
 * link or a reload closes by replacing the address. Focus then returns to the button that opens that kind of book.
 * The officer's own copy (`?copy=mine`, E03 T5) opens in the readers' book viewer (`MyBook`), the meeting page's for
 * everyone; Open the book still gets the focus back when it closes. The book without a name (no watermark) asks for the
 * officer's step-up before it opens (PR #409 M4): from its button before the address changes; from the address as it
 * opens, a cancelled step-up closing the viewer.
 */
function useBookViewer(
  meeting: CommitteeMeeting,
  openRef: RefObject<HTMLButtonElement | null>,
  seeRef: RefObject<HTMLButtonElement | null>,
) {
  const intl = useIntl()
  const router = useRouter()
  const navigate = useNavigate({ from: '/meetings/$meetingId' })
  const search = useSearch({ from: '/_shell/_signedIn/meetings/$meetingId' })
  const pushed = useRef(false)
  const last = useRef<'book' | 'as' | undefined>(undefined)
  const withStepUp = useWithStepUp()
  const shown = search.book || search.copy ? 'book' : search.as ? 'as' : undefined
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
  // What was opened as someone (their copy, or their book while it is not made), for the title.
  const [openedAs, setOpenedAs] = useState<{ as: string; what: OpenedAs }>()
  const open = (to: { book: string } | { copy: string } | { as: string }) => {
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
  /** The step-up for a book without a name (M4), from a button: true once confirmed (and not asked again as it opens). */
  const confirm = async (bookId: string, as?: string) => {
    const ok = await confirmBook(withStepUp, meeting.id, bookId, as)
    if (ok) justConfirmed.add(confirmedKey(meeting.id, bookId, as))
    return ok
  }
  const openBook = (bookId: string) => {
    void confirm(bookId).then((ok) => {
      if (ok) open({ book: bookId })
    })
  }
  const name = meetingName(meeting)
  // Opened from the address (a link, a reload, Try again): the step-up is asked here; cancelled, the viewer closes.
  // A new function each render is fine: the viewer reads the latest one when it asks.
  const confirmed = async (bookId: string, as?: string) => {
    if (justConfirmed.delete(confirmedKey(meeting.id, bookId, as))) return true
    const ok = await confirmBook(withStepUp, meeting.id, bookId, as)
    if (!ok) close()
    return ok
  }
  const book = search.book
  const as = search.as
  const opening: () => Promise<Opening> = book
    ? async () =>
        (await confirmed(book))
          ? { state: 'ready', url: bookUrl(meeting.id, book) }
          : new Promise<Opening>(() => undefined)
    : as
      ? () =>
          openAs(
            meeting.id,
            as,
            (what) => {
              setOpenedAs({ as, what })
            },
            (bookId) => confirmed(bookId, as),
          )()
      : () => Promise.resolve<Opening>({ state: 'notAvailable' })
  const title = () => {
    if (search.book) return intl.formatMessage(bkv.viewerTitlePlain, { meeting: name })
    if (!search.as || !audience) return intl.formatMessage(bkv.viewerTitle, { meeting: name })
    const what = openedAs?.as === search.as ? openedAs.what : undefined
    if (what === 'copy') return intl.formatMessage(bkv.viewerTitleCopyFor, { meeting: name, name: audience })
    if (what === 'book') return intl.formatMessage(bkv.viewerTitleAsPlain, { meeting: name, name: audience })
    return intl.formatMessage(bkv.viewerTitleAs, { meeting: name, name: audience })
  }
  const element =
    search.book || search.as ? (
      <DocViewer
        key={search.book ?? `as:${search.as ?? ''}`}
        use="book"
        title={title()}
        open={opening}
        onClose={close}
      />
    ) : null
  return { open, openBook, confirm, element }
}
