import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Clock3, Lock } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { getAgendaDraftQueryKey, previewAgendaPublicationOptions } from '@/api/generated/@tanstack/react-query.gen'
import { askChairToAgree, sendMeetingInvitation } from '@/api/generated/sdk.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { focusLost } from '@/components/ui/modal-layer'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { ifMatch, refreshMeetings } from '../shared'
import { bm, bmv } from './builder-messages'
import { AgreeDialog, CommentsDialog, RecordAgreementDialog, SendCommentsDialog } from './Chair'
import { countItems, longDuration, withoutTime, type Draft } from './draft'
import { ap } from './messages'
import { bo, bov } from './open-messages'
import { agendaRefusal } from './problems'
import { PublishDialog } from './PublishDialog'
import { timeId } from './row-ids'
import { actionsOf, isEmpty, latestComment, stageOf, stepsOf, type StepAction, type StepState } from './agendaSteps'
import { menuId, useAgenda } from './useAgenda'

const STRIP = 'agenda-steps'
/** Between two sentences. */
const SPACE = ' '

/** "14 Jan, 4:20 PM": when the chair was asked, agreed, or the agenda was published. */
const moment = (intl: IntlShape, at: string) =>
  intl.formatDate(at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** The words of a step's button; a second time of asking, and changes after publishing, have their own. */
function actionWords(intl: IntlShape, draft: Draft, action: StepAction, open: boolean): string {
  switch (action) {
    case 'ask':
      return intl.formatMessage(stageOf(draft) === 'commented' ? bm.askAgain : bm.askChair)
    case 'record':
      return intl.formatMessage(bm.alreadyAgreed)
    case 'agree':
      return intl.formatMessage(ap.agreeAgenda)
    case 'comment':
      return intl.formatMessage(ap.sendComments)
    case 'publish':
      if (open) return intl.formatMessage(draft.currentRevision > 0 ? bo.sendChanges : bo.send)
      return intl.formatMessage(draft.currentRevision > 0 ? bm.publishChanges : bm.publish)
  }
}

/** The steps' actions, wherever their buttons are: in the strip, or in a phone's bottom bar and its menu. */
export interface StepActions {
  actions: StepAction[]
  words: (action: StepAction) => string
  run: (action: StepAction) => void
  busy: boolean
  refusal: string | undefined
  dialog: ReactNode
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook renders this file's dialogs
export function useStepActions(): StepActions {
  const intl = useIntl()
  const terms = useTerms()
  const toast = useToast()
  const { meeting, draft, change, announce } = useAgenda()
  const queryClient = useQueryClient()
  const withoutCommittee = !meeting.forumId
  const [open, setOpen] = useState<StepAction>()
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string>()
  const close = () => {
    setOpen(undefined)
  }
  const ask = async () => {
    if (busy) return
    setBusy(true)
    const key = newIdempotencyKey()
    const out = await change((headers) =>
      askChairToAgree({
        path: { meetingId: meeting.id },
        headers: { ...headers, 'Idempotency-Key': key },
        throwOnError: true,
      }),
    )
    setBusy(false)
    if (!out.draft) {
      setRefusal(out.refusal)
      announce(out.refusal)
      return
    }
    toast.show(intl.formatMessage(bm.chairAsked), 'success')
    announce(intl.formatMessage(bm.chairAsked))
  }
  /** Without a committee the first time sends the invitation: the meeting is scheduled with its agenda, in one step. */
  const send = async () => {
    if (busy) return
    setBusy(true)
    try {
      await sendMeetingInvitation({ path: { meetingId: meeting.id }, headers: ifMatch(meeting), throwOnError: true })
      toast.show(intl.formatMessage(bo.sentDone), 'success')
      announce(intl.formatMessage(bo.sentDone))
    } catch (problem) {
      const words =
        isProblem(problem) && problem.reason === 'NOBODY_INVITED'
          ? intl.formatMessage(bo.inviteFirst)
          : agendaRefusal(intl, terms, problem)
      setRefusal(words)
      announce(words)
    }
    await Promise.all([
      refreshMeetings(queryClient),
      queryClient.invalidateQueries({ queryKey: getAgendaDraftQueryKey({ path: { meetingId: meeting.id } }) }),
    ])
    setBusy(false)
  }
  return {
    actions: actionsOf(draft),
    words: (action) => actionWords(intl, draft, action, withoutCommittee),
    run: (action) => {
      setRefusal(undefined)
      if (action === 'ask') void ask()
      else if (withoutCommittee && action === 'publish' && draft.currentRevision === 0) void send()
      else setOpen(action)
    },
    busy,
    refusal,
    dialog:
      open === 'record' ? (
        <RecordAgreementDialog onClose={close} />
      ) : open === 'agree' ? (
        <AgreeDialog onRefused={setRefusal} onClose={close} />
      ) : open === 'comment' ? (
        <SendCommentsDialog onClose={close} />
      ) : open === 'publish' ? (
        <PublishDialog onClose={close} />
      ) : null,
  }
}

/**
 * The steps from a draft to the members' agenda (feature updates, item 30): build it, the chair agrees, publish it. Each
 * says what is left and holds its own button. On a phone, only the step it stands at, with the button in the bottom bar.
 * Once the meeting has started or is over, one line says what can still change.
 */
export function Steps({ step }: { step: StepActions }) {
  const intl = useIntl()
  const { draft, meeting } = useAgenda()
  const open = !meeting.forumId
  const phone = usePhone()
  const stage = stageOf(draft)
  // A button that goes with its step (Ask the chair) leaves the focus nowhere: the steps take it.
  const strip = useRef<HTMLElement>(null)
  const seen = useRef(stage)
  useEffect(() => {
    if (seen.current === stage) return
    seen.current = stage
    const timer = window.setTimeout(() => {
      if (focusLost()) strip.current?.focus()
    }, 50)
    return () => {
      window.clearTimeout(timer)
    }
  }, [stage])

  if (draft.changes !== 'ANY') return <Notice step={step} />
  const steps = stepsOf(draft, open)
  const current = steps.findIndex((s) => s.state === 'now')
  const at = current < 0 ? steps.length - 1 : current
  const now = steps[at]
  if (phone && now) {
    const name = {
      build: bm.buildLower,
      agree: bm.agreeLower,
      publish:
        stage === 'published' ? (open ? bo.sentLower : bm.publishedLower) : open ? bo.sendLower : bm.publishLower,
    }[now.key]
    return (
      <section
        ref={strip}
        id={STRIP}
        tabIndex={-1}
        aria-label={intl.formatMessage(bm.steps)}
        className="flex flex-col gap-1 rounded-lg border border-info-border bg-info-bg p-3 text-sm outline-none"
      >
        <h2 className="text-sm font-semibold">
          {intl.formatMessage(bmv.stepOf, { step: at + 1, count: steps.length, name: intl.formatMessage(name) })}
        </h2>
        <StepLine of={now.key} />
      </section>
    )
  }
  return (
    <section ref={strip} id={STRIP} tabIndex={-1} aria-label={intl.formatMessage(bm.steps)} className="outline-none">
      <ol
        className={cn(
          'grid grid-cols-1 rounded-lg border border-info-border bg-info-bg',
          steps.length === 3 ? 'lg:grid-cols-[1fr_1.15fr_1fr]' : 'lg:grid-cols-2',
        )}
      >
        {steps.map((s, i) => (
          <li
            key={s.key}
            aria-current={s.state === 'now' ? 'step' : undefined}
            className="flex gap-3 border-info-border px-4 py-3 not-first:border-t lg:not-first:border-s lg:not-first:border-t-0"
          >
            <StepMark number={i + 1} state={s.state} />
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1 text-sm">
              <h2 className="text-sm leading-6 font-semibold">
                <StepTitle of={s.key} />
              </h2>
              <StepLine of={s.key} />
              <StepButtons of={s.key} step={step} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

function StepMark({ number, state }: { number: number; state: StepState }) {
  const intl = useIntl()
  return (
    <span
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
        state === 'done' && 'border-status-ok-border bg-status-ok-bg text-status-ok-fg',
        state === 'now' && 'border-submit bg-submit text-on-fill',
        state === 'next' && 'border-border-strong bg-card text-text-2',
      )}
    >
      {state === 'done' ? (
        <>
          <Check aria-hidden="true" className="size-3.5" />
          <span className="sr-only">{intl.formatMessage(bm.stateDone)}</span>
        </>
      ) : (
        <span aria-hidden="true">{number}</span>
      )}
    </span>
  )
}

function StepTitle({ of }: { of: 'build' | 'agree' | 'publish' }) {
  const intl = useIntl()
  const { draft, meeting } = useAgenda()
  const open = !meeting.forumId
  const stage = stageOf(draft)
  if (of === 'build') return intl.formatMessage(bm.build)
  if (of === 'agree') return intl.formatMessage(draft.canAgree && stage === 'asked' ? bm.waitingForYou : bm.agree)
  if (stage === 'published') return intl.formatMessage(open ? bo.sent : bm.published)
  if (stage === 'changed') return draft.canEdit ? <Unseen /> : intl.formatMessage(bm.changesReader)
  return intl.formatMessage(open ? bo.send : bm.publish)
}

/** "Members don’t see 2 changes yet", counted as the publish dialog lists them. */
function Unseen() {
  const intl = useIntl()
  const { meeting } = useAgenda()
  const preview = useQuery(previewAgendaPublicationOptions({ path: { meetingId: meeting.id } }))
  const count = preview.data?.changes.length ?? 0
  if (!meeting.forumId) return count ? intl.formatMessage(bov.unseen, { count }) : intl.formatMessage(bo.someChanges)
  return count ? intl.formatMessage(bmv.unseen, { count }) : intl.formatMessage(bm.someChanges)
}

/** What a step still needs, or how it ended. */
function StepLine({ of }: { of: 'build' | 'agree' | 'publish' }) {
  if (of === 'build') return <BuildLine />
  if (of === 'agree') return <AgreeLine />
  return <PublishLine />
}

function BuildLine() {
  const intl = useIntl()
  const { draft, meeting } = useAgenda()
  const stage = stageOf(draft)
  const comment = latestComment(draft)
  if (stage === 'commented' && comment) {
    return (
      <>
        <p dir="auto" className="line-clamp-3 whitespace-pre-line">
          {intl.formatMessage(bmv.comment, { chair: comment.by?.name ?? '', text: comment.text })}
        </p>
        <ReadComments />
      </>
    )
  }
  if (isEmpty(draft)) return <p>{intl.formatMessage(bm.noItems)}</p>
  // Without a committee times are optional: nothing is missing without them.
  const missing = draft.canEdit && meeting.forumId ? withoutTime(draft) : []
  const first = missing[0]
  if (first && stage !== 'published') {
    return (
      <p>
        {intl.formatMessage(bmv.missingTime, { count: missing.length })}
        {SPACE}
        <TextButton
          onClick={() => {
            const target = document.getElementById(timeId(first.id)) ?? document.getElementById(menuId(first.id))
            // jsdom has no scrollIntoView.
            if (target && 'scrollIntoView' in target) target.scrollIntoView({ block: 'center' })
            target?.focus()
          }}
        >
          {intl.formatMessage(missing.length === 1 ? bm.showIt : bm.showFirst)}
        </TextButton>
      </p>
    )
  }
  if (!draft.canEdit && stage === 'building') return <p>{intl.formatMessage(bm.secretaryBuilds)}</p>
  const count = countItems(draft)
  return (
    <p>
      {draft.totalMinutes
        ? intl.formatMessage(bmv.itemsAndTime, { count, time: longDuration(intl.locale, draft.totalMinutes) })
        : intl.formatMessage(bmv.itemsOnly, { count })}
    </p>
  )
}

function AgreeLine() {
  const intl = useIntl()
  const { draft } = useAgenda()
  const stage = stageOf(draft)
  const agreed = draft.chairAgreement
  const asked = draft.chairRequest
  const line = agreed
    ? agreed.onBehalfBy
      ? intl.formatMessage(bmv.agreedRecorded, {
          chair: agreed.by?.name ?? '',
          secretary: agreed.onBehalfBy.name,
          when: moment(intl, agreed.at),
        })
      : intl.formatMessage(bmv.agreedOn, { chair: agreed.by?.name ?? '', when: moment(intl, agreed.at) })
    : stage === 'asked' && asked && !draft.canAgree
      ? intl.formatMessage(bmv.askedOn, { chair: asked.of.name, when: moment(intl, asked.at) })
      : stage === 'building' && draft.canAgree && !draft.canEdit
        ? intl.formatMessage(bm.notAskedYet)
        : undefined
  return (
    <>
      {line ? <p>{line}</p> : null}
      {draft.chairComments.length && stage !== 'commented' ? <ReadComments /> : null}
    </>
  )
}

function PublishLine() {
  const intl = useIntl()
  const { draft, meeting } = useAgenda()
  const open = !meeting.forumId
  const stage = stageOf(draft)
  if (stage === 'published') {
    const current = draft.revisions.find((r) => r.number === draft.currentRevision)
    if (!current) return null
    return <p>{intl.formatMessage(open ? bov.sentOn : bmv.publishedOn, { when: moment(intl, current.publishedAt) })}</p>
  }
  if (stage === 'changed') return draft.canEdit ? null : <p>{intl.formatMessage(bm.changesReaderLine)}</p>
  if (open) return <p className="text-text-2">{intl.formatMessage(bov.to, { count: meeting.guests.length })}</p>
  if (stage === 'ready') return draft.canEdit ? null : <p>{intl.formatMessage(bm.secretaryNext)}</p>
  return (
    <p className="text-text-2">
      {intl.formatMessage(
        !draft.chairAgreementRequired
          ? bm.whenReady
          : stage === 'asked' && draft.canAgree
            ? bm.secretaryNext
            : bm.afterChair,
      )}
    </p>
  )
}

const HOLDS: Record<StepAction, 'agree' | 'publish'> = {
  ask: 'agree',
  record: 'agree',
  agree: 'agree',
  comment: 'agree',
  publish: 'publish',
}

/** The buttons of a step; the first of all is the filled one, the next thing to do. */
function StepButtons({ of, step }: { of: 'build' | 'agree' | 'publish'; step: StepActions }) {
  const { draft } = useAgenda()
  // Without a step for the chair, their comments sit with publishing.
  const chair = stepsOf(draft).some((s) => s.key === 'agree')
  const mine = step.actions.filter((a) => (chair ? HOLDS[a] : 'publish') === of)
  if (!mine.length) return null
  return (
    <div className="mt-1 flex flex-wrap gap-2">
      {mine.map((action) => (
        <Button
          key={action}
          variant={isMain(step, action, draft) ? 'default' : 'outline'}
          disabled={step.busy && (action === 'ask' || action === 'publish')}
          onClick={() => {
            step.run(action)
          }}
        >
          {step.words(action)}
        </Button>
      ))}
    </div>
  )
}

/** Whether the action is the page's filled button: the next thing to do, not a way round it or a remark. */
function isMain(step: StepActions, action: StepAction, draft: Draft): boolean {
  if (action !== step.actions[0] || action === 'record' || action === 'comment') return false
  // The chair may agree before being asked; the page does not press them to.
  return action !== 'agree' || stageOf(draft) === 'asked'
}

function TextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="inline-flex min-h-6 cursor-pointer items-center underline underline-offset-4 touch:min-h-11"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function ReadComments() {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  return (
    <>
      <TextButton
        onClick={() => {
          setOpen(true)
        }}
      >
        {intl.formatMessage(bm.readAll)}
      </TextButton>
      {open ? (
        <CommentsDialog
          onClose={() => {
            setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}

/** Once the meeting has started, only items and papers are added; once it is over, nothing changes. */
function Notice({ step }: { step: StepActions }) {
  const intl = useIntl()
  const phone = usePhone()
  const { draft } = useAgenda()
  const over = draft.changes === 'NONE'
  const Icon = over ? Lock : Clock3
  const publish = !phone && step.actions.includes('publish')
  return (
    <section
      id={STRIP}
      aria-label={intl.formatMessage(bm.steps)}
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm',
        over ? 'bg-sidebar' : 'border-info-border bg-info-bg',
      )}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <div className="min-w-0 flex-[1_1_16rem]">
        <h2 className="text-sm font-semibold">{intl.formatMessage(over ? bm.closedTitle : bm.inProgressTitle)}</h2>
        <p>{intl.formatMessage(over ? bm.closedLine : draft.canEdit ? bm.inProgressLine : bm.inProgressReader)}</p>
        {draft.chairComments.length ? <ReadComments /> : null}
      </div>
      {publish ? (
        <Button
          onClick={() => {
            step.run('publish')
          }}
        >
          {step.words('publish')}
        </Button>
      ) : null}
    </section>
  )
}

/** A phone's bottom bar: the next thing to do, filled. */
export function MainStepButton({ step }: { step: StepActions }) {
  const { draft } = useAgenda()
  const action = step.actions[0]
  if (!action) return null
  return (
    <Button
      size="room"
      className="flex-1"
      variant={isMain(step, action, draft) ? 'default' : 'outline'}
      disabled={step.busy}
      onClick={() => {
        step.run(action)
      }}
    >
      {step.words(action)}
    </Button>
  )
}
