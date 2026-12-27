import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye } from 'lucide-react'
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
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
import { UnsavedChangesGuard } from '@/components/page/FormPage'
import { PageTitle } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { useCloseQuestion } from '@/components/ui/close-question'
import { ComboboxSelect } from '@/components/ui/combobox'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { FormRefusal, required, useAppForm, useFormSubmit, type Refusal } from '@/components/ui/form'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { BESIDE_QUERY, useMediaQuery, usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { meetingName, whenLine } from '../shared'
import { AgendaDnd } from './AgendaDnd'
import { AgendaList } from './AgendaList'
import { audienceOf } from './audience'
import { bm } from './builder-messages'
import { bo, bov } from './open-messages'
import { LatePapers } from './Chair'
import type { Draft } from './draft'
import { itemOf } from './edits'
import { ItemPanel } from './ItemPanel'
import { ap, apt, apv } from './messages'
import { PreviewDialog } from './Preview'
import { agendaFieldProblems, agendaRefusal } from './problems'
import { useMove, usePlacing } from './hooks'
import { SaveLine, UndoButton } from './SaveLine'
import { MainStepButton, Steps, useStepActions } from './Steps'
import { Tray } from './Tray'
import { AgendaContext, focusRow, useAgenda, useAgendaChange, type AgendaContextValue } from './useAgenda'
import { BuilderContext, useBuilder, useChanges, useUnsaved } from './useBuilder'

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
  const members = useQuery({
    ...listForumMembersOptions({ path: { forumId: meeting.forumId ?? '' } }),
    enabled: Boolean(meeting.forumId),
  })
  // The meeting's declarations, for the quorum warnings on the rows (E04 §1.8, T7).
  const register = useQuery({
    ...getMeetingDeclarationRegisterOptions({ path: { meetingId: meeting.id } }),
    enabled: draft.started && Boolean(meeting.forumId),
  })
  const { change: send } = useAgendaChange(meeting.id)
  const [announcement, setAnnouncement] = useState('')
  const [openId, setOpenId] = useState<string>()
  const [freshId, setFresh] = useState<string>()
  const { setUnsaved, unsaved, unsavedInItem } = useUnsaved()

  const audience = useMemo(
    () => audienceOf(members.data, meeting.guests, draft.sections, meeting.organiser),
    [members.data, meeting.guests, draft.sections, meeting.organiser],
  )

  const announce = useCallback((text: string) => {
    // A repeated sentence is said again: clear first, then set.
    setAnnouncement('')
    window.setTimeout(() => {
      setAnnouncement(text)
    }, 50)
  }, [])
  const { change, saving, undo } = useChanges(send, announce)
  // Opening another item, or none, over a text that cannot be saved (an empty title) asks first.
  const wanted = useRef<string>(undefined)
  const leave = useCloseQuestion(
    () => unsavedInItem,
    () => {
      setOpenId(wanted.current)
    },
  )
  const openSheet = (itemId: string) => {
    wanted.current = itemId
    if (openId && openId !== itemId) leave.close()
    else setOpenId(itemId)
    setFresh(undefined)
  }
  const closeItem = () => {
    wanted.current = undefined
    leave.close()
    if (openId && !unsavedInItem) focusRow(openId, true)
  }
  // An item taken off meanwhile (Undo, someone else) closes with its row.
  const open = openId && itemOf(draft, openId) ? openId : undefined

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
      <BuilderContext.Provider value={{ openId: open, freshId, setFresh, saving, undo, setUnsaved }}>
        <p role="status" aria-live="polite" className="sr-only">
          {announcement}
        </p>
        {draft.started ? (
          <BuilderBody {...(open ? { openId: open } : {})} closing={leave.question} onClose={closeItem} />
        ) : (
          <StartChooser />
        )}
        <UnsavedChangesGuard when={unsaved} />
      </BuilderContext.Provider>
    </AgendaContext.Provider>
  )
}

/**
 * The way back to the meeting, then "Agenda: MCC 12/2026", and under it the committee, the date and times and the
 * place. [children] go at the end: whether all is saved, Undo and the preview.
 */
function Header({ children }: { children?: ReactNode }) {
  const intl = useIntl()
  const terms = useTerms()
  const { meeting } = useAgenda()
  const name = meetingName(meeting)
  const meta = [
    ...(meeting.forumId
      ? [name === meeting.forumName ? undefined : meeting.forumName]
      : [intl.formatMessage(bov.noCommittee, terms), intl.formatMessage(bo.byYou)]),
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
          <PageTitle id="agenda-title" dir="auto">
            {intl.formatMessage(apv.pageTitle, { name })}
          </PageTitle>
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
      path: { forumId: meeting.forumId ?? '' },
      query: { status: ['DRAFT', 'SCHEDULED', 'IN_PROGRESS', 'HELD', 'MINUTES_APPROVED', 'CLOSED'] },
    }),
    enabled: draft.canEdit && Boolean(meeting.forumId),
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

/**
 * The builder (feature updates, item 30; boards `docs/design/web-ui/feature-updates/agenda.mjs`): the steps at the top,
 * the agenda, and beside it the open item or, with none open, the papers waiting for a meeting. Changes save by
 * themselves; Undo takes them back.
 */
function BuilderBody({ openId, closing, onClose }: { openId?: string; closing: ReactNode; onClose: () => void }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const phone = usePhone()
  const beside = useMediaQuery(BESIDE_QUERY)
  const { meeting, draft, canAdd, editable } = useAgenda()
  const { undo } = useBuilder()
  const { move, refusal: moveRefusal } = useMove()
  const placing = usePlacing()
  const step = useStepActions()
  const [previewing, setPreviewing] = useState(false)

  const placeDropped = (submissionId: string, target: { sectionId: string; position: number | null }) => {
    const waiting = queryClient.getQueryData<SubmissionResponse[]>(
      listReadySubmissionsQueryKey({
        path: { forumId: meeting.forumId ?? '' },
        query: { on: meeting.localStartsAt.slice(0, 10) },
      }),
    )
    const submission = waiting?.find((s) => s.id === submissionId)
    if (submission) placing.ask(submission, target)
  }

  // The preview is the secretaries' while the agenda can change; without a committee everyone invited sees the same.
  const canPreview = Boolean(meeting.forumId) && draft.canEdit && draft.changes !== 'NONE'
  const preview = () => {
    setPreviewing(true)
  }
  const bar = phone && (canPreview || step.actions.length > 0)
  const panel = openId ? (
    <ItemPanel
      itemId={openId}
      inline={beside}
      question={closing}
      onMove={(body) => void move(body)}
      onClose={onClose}
    />
  ) : null
  // Papers wait for a committee's meeting only.
  const tray =
    canAdd && meeting.forumId ? (
      <aside className="rounded-lg border bg-card p-4">
        <Tray
          ask={(s) => {
            placing.ask(s)
          }}
        />
      </aside>
    ) : null

  const side = beside && panel ? panel : tray
  const refusals = [step.refusal, moveRefusal, placing.refusal].filter((r): r is string => r !== undefined)
  return (
    <section aria-labelledby="agenda-title" className={cn('flex flex-col gap-4', bar && 'pb-20')}>
      <Header>
        {canAdd || canPreview ? (
          <div
            role="toolbar"
            aria-label={intl.formatMessage(bm.actions)}
            className="flex shrink-0 flex-wrap items-center gap-2"
          >
            {canAdd ? <SaveLine /> : null}
            {editable && !phone ? <UndoButton /> : null}
            {canPreview && !phone ? (
              <Button variant="outline" onClick={preview}>
                <Eye aria-hidden="true" />
                {intl.formatMessage(bm.previewAs)}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Header>
      <Steps step={step} />
      <CopyReport />
      <LatePapers />
      {/* A refused step, move or placement (a drag, a button): the kit's alert (owner feedback 2026-12-19). */}
      <FormRefusal sentences={refusals} />
      {/* Beside the agenda: the open item, or else the papers waiting for a meeting. */}
      <AgendaDnd draft={draft} onMove={(body) => void move(body)} onPlace={placeDropped}>
        <div
          className={side ? 'grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]' : 'flex flex-col'}
        >
          <div className="flex min-w-0 flex-col rounded-lg border bg-card">
            <AgendaList onMove={(body) => void move(body)} />
          </div>
          {/* Beside the agenda it stays in view below the sticky top bar (3.5rem), and scrolls on its own. */}
          {side ? (
            <div className="min-w-0 xl:sticky xl:top-18 xl:max-h-[calc(100dvh-5.5rem)] xl:overflow-y-auto">{side}</div>
          ) : null}
        </div>
      </AgendaDnd>
      {beside ? null : panel}
      {bar ? (
        <div
          role="toolbar"
          aria-label={intl.formatMessage(bm.nextStep)}
          // Fixed to the bottom like the memo's decision bar; index.css keeps what the browser scrolls to above it.
          data-slot="decision-bar"
          className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-end gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
        >
          <MainStepButton step={step} />
          <ResponsiveMenu label={intl.formatMessage(bm.moreActions)} size="icon-lg" outline>
            {step.actions.slice(1).map((action) => (
              <ResponsiveMenuItem
                key={action}
                onSelect={() => {
                  step.run(action)
                }}
              >
                {step.words(action)}
              </ResponsiveMenuItem>
            ))}
            {canPreview ? (
              <ResponsiveMenuItem onSelect={preview}>{intl.formatMessage(bm.previewAs)}</ResponsiveMenuItem>
            ) : null}
            {editable ? (
              <ResponsiveMenuItem disabled={!undo} onSelect={() => void undo?.()}>
                {intl.formatMessage(bm.undo)}
              </ResponsiveMenuItem>
            ) : null}
          </ResponsiveMenu>
        </div>
      ) : null}
      {placing.dialog}
      {step.dialog}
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
