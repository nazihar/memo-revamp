import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, Clock3, Eye, Lock, Pencil, Send, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getAgendaDraftOptions,
  getAgendaDraftQueryKey,
  getMeetingDeclarationRegisterOptions,
  getMeetingOptions,
  listClassificationLevelsOptions,
  listForumMeetingsOptions,
  listForumMembersOptions,
  listReadySubmissionsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { startAgenda } from '@/api/generated/sdk.gen'
import type { MeetingResponse, SubmissionResponse } from '@/api/generated/types.gen'
import { BackLink } from '@/components/page/BackLink'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { FormRefusal, required, useAppForm, useFormSubmit, type Refusal } from '@/components/ui/form'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { meetingName, whenLine } from '../shared'
import { AgendaDnd } from './AgendaDnd'
import { AgendaList } from './AgendaList'
import { bm, bmv } from './builder-messages'
import { ChairPanel, LatePapers, RecordAgreementDialog } from './Chair'
import { duration, timeIn, type Draft } from './draft'
import { ItemSheet } from './ItemSheet'
import { ap, apt, apv } from './messages'
import { PreviewDialog } from './Preview'
import { agendaFieldProblems, agendaRefusal } from './problems'
import { PublishDialog } from './PublishDialog'
import { useMove, usePlacing } from './hooks'
import { Tray } from './Tray'
import {
  AgendaContext,
  useAgenda,
  useAgendaChange,
  type AgendaContextValue,
  type Person,
  type SheetTab,
} from './useAgenda'
import { PageTitle } from '@/components/page/PageHeader'

/**
 * `/meetings/$meetingId/agenda`: the agenda builder (flow O) for the committee's secretaries, read by its chair (flow
 * Q). Before the agenda is started it offers the committee's standard agenda or a copy of an earlier meeting (O1).
 */
export function AgendaBuilderPage({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  const meeting = useQuery(getMeetingOptions({ path: { meetingId } }))
  const draft = useQuery(getAgendaDraftOptions({ path: { meetingId } }))
  if (meeting.isPending || draft.isPending) return <LoadingState />
  if (meeting.isError || draft.isError) {
    return (
      <ErrorState
        title={draft.isError ? intl.formatMessage(ap.notOfficer) : undefined}
        error={meeting.error ?? draft.error}
        onRetry={() => void Promise.all([meeting.refetch(), draft.refetch()])}
      />
    )
  }
  return <Builder meeting={meeting.data} draft={draft.data} />
}

function Builder({ meeting, draft }: { meeting: MeetingResponse; draft: Draft }) {
  const levels = useQuery(listClassificationLevelsOptions())
  const members = useQuery(listForumMembersOptions({ path: { forumId: meeting.forumId } }))
  // The meeting's declarations, for the quorum warnings on the rows (E04 §1.8, T7).
  const register = useQuery({
    ...getMeetingDeclarationRegisterOptions({ path: { meetingId: meeting.id } }),
    enabled: draft.started,
  })
  const { change } = useAgendaChange(meeting.id)
  const [announcement, setAnnouncement] = useState('')
  const [sheet, setSheet] = useState<{ itemId: string; tab: SheetTab }>()

  const audience = useMemo(() => {
    const people = new Map<string, Person>()
    for (const m of members.data ?? []) {
      if (m.person && m.state === 'IN_OFFICE') people.set(m.person.id, { id: m.person.id, name: m.person.name })
    }
    for (const g of meeting.guests) people.set(g.userId, { id: g.userId, name: g.name })
    for (const s of draft.sections) {
      for (const i of s.items.flatMap((x) => [x, ...x.subItems])) {
        for (const a of i.attendees) people.set(a.id, a)
      }
    }
    return [...people.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [members.data, meeting.guests, draft.sections])

  const announce = useCallback((text: string) => {
    // A repeated sentence is said again: clear first, then set.
    setAnnouncement('')
    window.setTimeout(() => {
      setAnnouncement(text)
    }, 50)
  }, [])
  const openSheet = useCallback((itemId: string, tab: SheetTab = 'details') => {
    setSheet({ itemId, tab })
  }, [])

  const value: AgendaContextValue = {
    meeting,
    draft,
    editable: draft.canEdit && draft.changes === 'ANY',
    canAdd: draft.canEdit && draft.changes !== 'NONE',
    audience,
    levels: levels.data ?? [],
    change,
    announce,
    openSheet,
    register: register.data,
  }

  return (
    <AgendaContext.Provider value={value}>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {draft.started ? <BuilderBody /> : <StartChooser />}
      {sheet ? (
        <ItemSheet
          key={`${sheet.itemId}-${sheet.tab}`}
          itemId={sheet.itemId}
          tab={sheet.tab}
          onClose={() => {
            setSheet(undefined)
          }}
        />
      ) : null}
    </AgendaContext.Provider>
  )
}

/** The agenda's state beside the title (the `Agenda` board): a word, and its tone. */
function agendaState(intl: IntlShape, draft: Draft): { tone: 'ok' | 'warn' | 'info' | 'neutral'; label: string } {
  if (!draft.started) return { tone: 'neutral', label: intl.formatMessage(bm.notStarted) }
  if (draft.changes === 'NONE') return { tone: 'neutral', label: intl.formatMessage(bm.closed) }
  if (draft.changes === 'TABLED_ONLY') return { tone: 'info', label: intl.formatMessage(bm.inProgress) }
  if (!draft.currentRevision) return { tone: 'neutral', label: intl.formatMessage(bm.notPublished) }
  if (draft.dirty) return { tone: 'warn', label: intl.formatMessage(bm.changes) }
  return { tone: 'ok', label: intl.formatMessage(bmv.published, { revision: draft.currentRevision }) }
}

/**
 * The way back to the meeting, then "Agenda: MCC 12/2026" with the agenda's state beside it, and under it the
 * committee, the date and times and the place (the `Agenda` board, 2026-12-16). [children] go at the end: Preview and
 * Publish on wider screens.
 */
function Header({ children }: { children?: ReactNode }) {
  const intl = useIntl()
  const { meeting, draft } = useAgenda()
  const state = agendaState(intl, draft)
  const name = meetingName(meeting)
  const meta = [
    name === meeting.forumName ? undefined : meeting.forumName,
    whenLine(intl, meeting),
    meeting.location,
  ].filter((part): part is string => Boolean(part))
  return (
    <div className="flex flex-col gap-2">
      <BackLink to={`/meetings/${meeting.id}`} className="self-start">
        {intl.formatMessage(ap.backToMeeting)}
      </BackLink>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <PageTitle id="agenda-title" dir="auto">
              {intl.formatMessage(apv.pageTitle, { name })}
            </PageTitle>
            <Badge tone={state.tone}>{state.label}</Badge>
          </div>
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-meta text-muted-foreground">
            {meta.map((part, i) => (
              <span key={part} className="contents">
                {i > 0 ? <span aria-hidden="true" className="before:content-['·']" /> : null}
                <span dir="auto">{part}</span>
              </span>
            ))}
          </p>
        </div>
        {children}
      </div>
    </div>
  )
}

/**
 * O1: "How would you like to start?" — the committee's standard agenda, or a copy of an earlier meeting. The kit's form
 * (owner feedback 2026-12-19): the meeting to copy is required while copying, and a refusal shows in "Not done".
 */
function StartChooser() {
  const intl = useIntl()
  const terms = useTerms()
  const queryClient = useQueryClient()
  const { meeting, draft } = useAgenda()
  const earlier = useQuery({
    ...listForumMeetingsOptions({
      path: { forumId: meeting.forumId },
      query: { status: ['DRAFT', 'SCHEDULED', 'IN_PROGRESS', 'HELD', 'MINUTES_APPROVED', 'CLOSED'] },
    }),
    enabled: draft.canEdit,
  })
  const others = (earlier.data?.items ?? [])
    .filter((m) => m.id !== meeting.id)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
  const form = useAppForm<{ from: 'TEMPLATE' | 'MEETING'; meetingId: string }>({
    defaultValues: { from: 'TEMPLATE', meetingId: '' },
  })
  const { ref, submit, busy, notDone } = useFormSubmit(form)
  const from = useSelector(form.store, (s) => s.values.from)
  // The latest earlier meeting until another is chosen.
  const chosen = (value: string) => (value === '' ? others[0]?.id : value) ?? ''
  const standard = (draft.template?.sections ?? []).flatMap((s) => [s.title, ...(s.items ?? []).map((i) => i.title)])

  const start = async (values: { from: 'TEMPLATE' | 'MEETING'; meetingId: string }): Promise<Refusal | undefined> => {
    try {
      const { data } = await startAgenda({
        path: { meetingId: meeting.id },
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body:
          values.from === 'TEMPLATE'
            ? { from: values.from }
            : { from: values.from, meetingId: chosen(values.meetingId) },
        throwOnError: true,
      })
      queryClient.setQueryData(getAgendaDraftQueryKey({ path: { meetingId: meeting.id } }), data)
      return undefined
    } catch (problem) {
      await queryClient.invalidateQueries({ queryKey: getAgendaDraftQueryKey({ path: { meetingId: meeting.id } }) })
      const fields = agendaFieldProblems(intl, terms, problem)
      return fields.meetingId ? { fields: { meetingId: fields.meetingId } } : agendaRefusal(intl, terms, problem)
    }
  }

  return (
    <section aria-labelledby="agenda-title" className="flex flex-col gap-5">
      <Header />
      {!draft.canEdit ? (
        <p>{intl.formatMessage(ap.notStartedYet)}</p>
      ) : (
        <form
          ref={ref}
          noValidate
          className="flex max-w-2xl flex-col gap-4 rounded-lg border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault()
            void submit(start)
          }}
        >
          <form.AppField name="from">
            {(field) => (
              // Two choices, one always chosen: neither required nor optional.
              <field.RadioField
                label={intl.formatMessage(ap.howToStart)}
                labelClassName="mb-1 text-base font-semibold"
                listClassName="gap-3"
                options={[
                  {
                    value: 'TEMPLATE',
                    label: <span className="font-medium">{intl.formatMessage(apt.fromTemplate, terms)}</span>,
                    detail: standard.length ? standard.join(' · ') : undefined,
                  },
                  {
                    value: 'MEETING',
                    label: <span className="font-medium">{intl.formatMessage(ap.fromMeeting)}</span>,
                    detail: intl.formatMessage(others.length ? ap.fromMeetingHint : ap.noEarlier),
                    disabled: !others.length,
                  },
                ]}
                after={
                  from === 'MEETING' ? (
                    <form.AppField
                      name="meetingId"
                      validators={{
                        onDynamic: ({ value, fieldApi }) =>
                          fieldApi.form.getFieldValue('from') === 'MEETING'
                            ? required({ value: chosen(value) })
                            : undefined,
                      }}
                    >
                      {(meetingField) => (
                        <meetingField.CustomField
                          label={intl.formatMessage(ap.copyFrom)}
                          required
                          className="ms-7 mt-1"
                        >
                          {(p) => (
                            <ComboboxSelect
                              {...p}
                              className="w-80 max-w-full"
                              value={chosen(meetingField.state.value) || null}
                              onValueChange={(next) => {
                                if (next !== null) meetingField.handleChange(next)
                              }}
                              options={others.map((m) => ({
                                value: m.id,
                                label: intl.formatMessage(apv.meetingOption, {
                                  name: meetingName(m),
                                  date: intl.formatDate(m.startsAt, { dateStyle: 'medium', timeZone: m.timeZone }),
                                }),
                              }))}
                              searchLabel={intl.formatMessage(ap.searchMeetings)}
                              emptyText={intl.formatMessage(ap.noMeetingsFound)}
                            />
                          )}
                        </meetingField.CustomField>
                      )}
                    </form.AppField>
                  ) : null
                }
              />
            )}
          </form.AppField>
          <FormRefusal sentences={notDone} />
          <div>
            <Button type="submit" disabled={busy}>
              {intl.formatMessage(ap.start)}
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}

function BuilderBody() {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const phone = usePhone()
  const { meeting, draft, canAdd } = useAgenda()
  const { move, refusal: moveRefusal } = useMove()
  const placing = usePlacing()
  const [publishing, setPublishing] = useState(false)
  const [previewing, setPreviewing] = useState(false)

  const placeDropped = (submissionId: string, target: { sectionId: string; position: number | null }) => {
    const tray = queryClient.getQueryData<SubmissionResponse[]>(
      listReadySubmissionsQueryKey({
        path: { forumId: meeting.forumId },
        query: { on: meeting.localStartsAt.slice(0, 10) },
      }),
    )
    const submission = tray?.find((s) => s.id === submissionId)
    if (submission) placing.ask(submission, target)
  }

  // Preview and Publish are the secretaries' while the agenda can change; Publish only when there is something new.
  const tools = draft.canEdit && draft.changes !== 'NONE'
  const canPublish = tools && (!draft.currentRevision || draft.dirty)
  const publish = canPublish ? (
    <Button
      size={phone ? 'room' : 'default'}
      className={phone ? 'flex-1' : undefined}
      onClick={() => {
        setPublishing(true)
      }}
    >
      <Send aria-hidden="true" />
      {intl.formatMessage(apv.publishRevision, { revision: draft.currentRevision + 1 })}
    </Button>
  ) : null
  const preview = (
    <Button
      variant="outline"
      size={phone ? 'room' : 'default'}
      className={phone && !canPublish ? 'flex-1' : undefined}
      onClick={() => {
        setPreviewing(true)
      }}
    >
      <Eye aria-hidden="true" />
      {intl.formatMessage(ap.preview)}
    </Button>
  )
  const tray = canAdd ? (
    // The tray sticks below the sticky top bar (3.5rem), not under it.
    <aside className="rounded-lg border bg-card p-3.5 lg:sticky lg:top-18">
      <Tray
        ask={(s) => {
          placing.ask(s)
        }}
      />
    </aside>
  ) : null

  const refusal = moveRefusal ?? placing.refusal
  return (
    <section aria-labelledby="agenda-title" className={cn('flex flex-col gap-5', phone && tools && 'pb-20')}>
      <Header>
        {tools && !phone ? (
          <div role="toolbar" aria-label={intl.formatMessage(bm.actions)} className="flex shrink-0 flex-wrap gap-2">
            {preview}
            {publish}
          </div>
        ) : null}
      </Header>
      <Banner />
      <CopyReport />
      <ChairPanel />
      <LatePapers />
      {/* A refused move or placement (a drag, a menu, "Add to agenda"): the kit's alert (owner feedback 2026-12-19). */}
      <FormRefusal sentences={refusal ? [refusal] : []} />
      <AgendaDnd draft={draft} onMove={(body) => void move(body)} onPlace={placeDropped}>
        {/* One column on phones and narrow screens, Ready for an agenda first on phones; beside the agenda from 1024 px. */}
        <div
          className={canAdd ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]' : 'flex flex-col'}
        >
          {phone ? tray : null}
          <div className="flex min-w-0 flex-col rounded-lg border bg-card">
            <AgendaList onMove={(body) => void move(body)} />
            <TotalLine />
          </div>
          {phone ? null : tray}
        </div>
      </AgendaDnd>
      {phone && tools ? (
        <div
          role="toolbar"
          aria-label={intl.formatMessage(bm.actions)}
          // Fixed to the bottom like the memo's decision bar; index.css keeps what the browser scrolls to above it.
          data-slot="decision-bar"
          className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
        >
          {publish}
          {preview}
        </div>
      ) : null}
      {placing.dialog}
      {publishing ? (
        <PublishDialog
          onClose={() => {
            setPublishing(false)
          }}
        />
      ) : null}
      {previewing ? (
        <PreviewDialog
          onClose={() => {
            setPreviewing(false)
          }}
        />
      ) : null}
    </section>
  )
}

type Tone = 'info' | 'warn' | 'ok' | 'neutral'
const BOX: Record<Tone, string> = {
  info: 'border-info-border bg-info-bg',
  warn: 'border-status-warn-border bg-status-warn-bg',
  ok: 'border-status-ok-border bg-status-ok-bg',
  neutral: 'border-border bg-sidebar',
}
const TEXT: Record<Tone, string> = {
  info: 'text-info-fg',
  warn: 'text-status-warn-fg',
  ok: 'text-status-ok-fg',
  neutral: 'text-text-2',
}
const EDGE: Record<Tone, string> = {
  info: 'border-info-border',
  warn: 'border-status-warn-border',
  ok: 'border-status-ok-border',
  neutral: 'border-border',
}

/**
 * Where the agenda stands and what happens next, in the reader's words (the `Agenda` board, 2026-12-16): waiting for
 * the chair's agreement (with Record the chair's agreement for the secretaries), not published yet, changes the
 * members do not see yet, published, the meeting in progress, or closed. Under it: papers due, the chair's agreement,
 * and what the members read.
 */
function Banner() {
  const intl = useIntl()
  const { draft } = useAgenda()
  const [recording, setRecording] = useState(false)
  const secretary = draft.canEdit
  const revision = draft.currentRevision
  const awaiting = draft.chairAgreementRequired && !draft.chairAgreement && !revision
  const model: { tone: Tone; icon: LucideIcon; title: string; line: string; record?: boolean } =
    draft.changes === 'NONE'
      ? {
          tone: 'neutral',
          icon: Lock,
          title: intl.formatMessage(bm.closedTitle),
          line: intl.formatMessage(bm.closedLine),
        }
      : draft.changes === 'TABLED_ONLY'
        ? {
            tone: 'info',
            icon: Clock3,
            title: intl.formatMessage(bm.inProgressTitle),
            line: intl.formatMessage(secretary ? bm.inProgressLine : bm.inProgressReader),
          }
        : awaiting
          ? draft.canAgree
            ? {
                tone: 'info',
                icon: Clock3,
                title: intl.formatMessage(bm.waitingYou),
                line: intl.formatMessage(bm.waitingYouLine),
              }
            : {
                tone: 'info',
                icon: Clock3,
                title: intl.formatMessage(bm.waitingChair),
                line: intl.formatMessage(bm.waitingChairLine),
                record: secretary,
              }
          : !revision
            ? {
                tone: 'info',
                icon: Clock3,
                title: intl.formatMessage(bm.notPublished),
                line: intl.formatMessage(secretary ? bm.unpublishedLine : bm.unpublishedReader),
              }
            : draft.dirty
              ? {
                  tone: 'warn',
                  icon: Pencil,
                  title: intl.formatMessage(secretary ? bm.changesTitle : bm.changesReader),
                  line: secretary
                    ? intl.formatMessage(bmv.changesLine, { revision, next: revision + 1 })
                    : intl.formatMessage(bmv.changesReaderLine, { revision }),
                }
              : {
                  tone: 'ok',
                  icon: CircleCheck,
                  title: intl.formatMessage(bmv.published, { revision }),
                  line: intl.formatMessage(bm.cleanLine),
                }
  const Icon = model.icon
  return (
    <section
      aria-label={intl.formatMessage(bm.whereItStands)}
      className={cn('flex flex-col gap-2.5 rounded-lg border px-4 py-3.5 max-sm:p-3', BOX[model.tone])}
    >
      <div className="flex flex-wrap items-start gap-3.5 max-sm:gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-md border bg-card max-sm:size-8',
            EDGE[model.tone],
            TEXT[model.tone],
          )}
        >
          <Icon className="size-[18px] max-sm:size-4" />
        </span>
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
          <p className="text-base leading-[22px] font-semibold max-sm:text-sm max-sm:leading-5">{model.title}</p>
          <p className="text-sm text-text-2">{model.line}</p>
        </div>
        {model.record ? (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:w-full"
            onClick={() => {
              setRecording(true)
            }}
          >
            {intl.formatMessage(ap.recordAgreement)}
          </Button>
        ) : null}
      </div>
      <Facts edge={EDGE[model.tone]} />
      {recording ? (
        <RecordAgreementDialog
          onClose={() => {
            setRecording(false)
          }}
        />
      ) : null}
    </section>
  )
}

/** Papers due (published on time, or what happens to late papers), the chair's agreement, and what members read. */
function Facts({ edge }: { edge: string }) {
  const intl = useIntl()
  const { draft } = useAgenda()
  const facts: { label: string; value: string }[] = []
  if (draft.paperDeadline) {
    const date = intl.formatDate(`${draft.paperDeadline}T12:00:00Z`, { dateStyle: 'medium', timeZone: 'UTC' })
    const first = draft.revisions.find((r) => r.number === 1)
    const onTime = first ? first.publishedAt.slice(0, 10) <= draft.paperDeadline : false
    facts.push({
      label: intl.formatMessage(bm.factDue),
      value: onTime
        ? intl.formatMessage(bmv.dueOnTime, { date })
        : draft.deadlinePassed
          ? intl.formatMessage(bmv[`due${draft.lateMode}`], { date })
          : date,
    })
  }
  const a = draft.chairAgreement
  if (a || draft.chairAgreementRequired) {
    const when = a ? intl.formatDate(a.at, { dateStyle: 'medium', timeStyle: 'short' }) : ''
    facts.push({
      label: intl.formatMessage(bm.factAgreement),
      value: !a
        ? intl.formatMessage(bm.notYet)
        : a.onBehalfBy
          ? intl.formatMessage(bmv.agreementOnBehalf, { chair: a.by?.name ?? '', when, secretary: a.onBehalfBy.name })
          : intl.formatMessage(bmv.agreement, { chair: a.by?.name ?? '', when }),
    })
  }
  const current = draft.revisions.find((r) => r.number === draft.currentRevision)
  facts.push({
    label: intl.formatMessage(bm.factMembers),
    value: current
      ? intl.formatMessage(bmv.revision, {
          revision: current.number,
          date: intl.formatDate(current.publishedAt, { dateStyle: 'medium' }),
        })
      : intl.formatMessage(bm.nothingYet),
  })
  return (
    <ul
      aria-label={intl.formatMessage(bm.facts)}
      className={cn('flex flex-wrap gap-x-5 gap-y-1.5 border-t pt-2.5 text-meta text-text-2', edge)}
    >
      {facts.map((f) => (
        <li key={f.label}>
          <span className="font-semibold text-foreground">{f.label}</span> {f.value}
        </li>
      ))}
    </ul>
  )
}

/** After a copy: restrictions that named people not on this meeting, and items left out (design E03 §1.7). */
function CopyReport() {
  const intl = useIntl()
  const { draft } = useAgenda()
  const copied = draft.copied
  if (!copied || (!copied.dropped.length && !copied.skipped.length)) return null
  return (
    <div role="status" className="flex flex-col gap-1 rounded-md border p-3 text-sm">
      {copied.dropped.length ? (
        <p>
          {intl.formatMessage(apv.copyDropped, {
            count: copied.dropped.length,
            names: intl.formatList(copied.dropped.map((p) => p.name)),
          })}
        </p>
      ) : null}
      {copied.skipped.length ? (
        <p>
          {intl.formatMessage(apv.copySkipped, {
            count: copied.skipped.length,
            titles: intl.formatList(copied.skipped),
          })}
        </p>
      ) : null}
    </div>
  )
}

/** "Total 1 h 30 min · ends 11:30 · planned end 13:00 ✓", or the overrun in words. */
function TotalLine() {
  const intl = useIntl()
  const { draft } = useAgenda()
  const ends = timeIn(intl.locale, draft.plannedEndsAt, draft.timeZone)
  const planned = timeIn(intl.locale, draft.endsAt, draft.timeZone)
  const over = Math.round((Date.parse(draft.plannedEndsAt) - Date.parse(draft.endsAt)) / 60_000)
  return (
    <p
      className={
        draft.overrun
          ? 'm-3 flex items-center gap-2 rounded-md border border-status-warn-fg/40 bg-status-warn-bg p-3 text-status-warn-fg'
          : 'flex items-center gap-2 p-3 text-sm'
      }
    >
      {draft.overrun ? (
        <>
          <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
          {intl.formatMessage(apv.overrun, { ends, minutes: over, total: duration(intl.locale, draft.totalMinutes) })}
        </>
      ) : (
        <>
          {intl.formatMessage(apv.total, { total: duration(intl.locale, draft.totalMinutes), ends, planned })}
          <CircleCheck aria-hidden="true" className="size-4 text-status-ok-fg" />
        </>
      )}
    </p>
  )
}
