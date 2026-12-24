// The versioned-editor shell (redesign E07 T1, Rules §9 "Versions and review", design §4): one frame for the memo type
// editor, the workflow builder, the delegation of authority and the committee type editor. The page gives its title, its
// facts, its own buttons and its tabs; the shell gives the rest:
// - the header (feature updates, item 19: the meeting page's, `RecordHeader`): the version's state as the one badge
//   beside the title, the page's facts and the version's own ("Submitted by …", "Approved by …"), and at the top end the
//   version picker, the page's buttons and, last and filled, what the state asks for: New draft on a published version,
//   Send back and Approve and publish on one in review (dialogs, the remark required only to send back; approving goes
//   through step-up);
// - a sent-back draft's remark in amber, the read-only note (Rules §9 "Read-only"), "Fix these before saving:";
// - the action bar that sticks to the bottom, only while a draft is being edited: Save and Submit for review;
// - the refusals: "Not done" in the bar, or under the header when there is no bar, field problems under their fields (`useVersionProblems`), a concurrent change
//   reloaded (or kept, for the builder), a cancelled step-up saying nothing;
// - the page's own checks (`check`, owner feedback 2026-12-19): run on Save before anything is sent, then again on every
//   change once Save was pressed, their problems under their fields like the server's; Save moves focus to the first
//   field with a problem on the shown tab, and the "Fix these before saving:" list names them all (some may be on other
//   tabs);
// - the unsaved-changes guard, and `ReadOnlyProvider` around the page's tabs.
import { CircleAlert, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useIntl } from 'react-intl'
import { isProblem, problemType, PROBLEM } from '@/api/http'
import { UnsavedChangesGuard } from '@/components/page/FormPage'
import { RecordHeader } from '@/components/page/RecordHeader'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/ui/confirm'
import { all, atMost, focusFirstError, formMessages, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { useWithStepUp } from '@/features/auth/step-up-context'
import { cn } from '@/lib/utils'
import { adminKitMessages as m, adminKitValues as mv } from './admin-kit-messages'
import { ReadOnlyNote, ReadOnlyProvider } from './read-only'
import { openVersionOf, versionDate, versionEditable, type VersionInfo, type VersionState } from './version-model'
import { VersionPicker, VersionStateBadge } from './VersionPicker'
import { ProblemsContext, type VersionProblems } from './version-problems'

/**
 * Keeps the toasts above the sticky action bar while it shows: both sit at the bottom end, so a "Saved." would cover
 * Submit for review (and, hovered, stay there). The bar's height goes to `--toast-lift`, which the toast viewport adds
 * to its offset.
 */
function useToastsAbove(bar: RefObject<HTMLElement | null>, shown: boolean) {
  useEffect(() => {
    const element = bar.current
    if (!shown || !element || typeof ResizeObserver === 'undefined') return
    const root = document.documentElement
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--toast-lift', `${String(Math.ceil(element.getBoundingClientRect().height))}px`)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--toast-lift')
    }
  }, [bar, shown])
}

/** Reasons every versioned API gives, in the same words everywhere (Rules §7). */
const SHARED_REASONS = { SAME_PERSON: m.samePerson, DRAFT_EXISTS: m.draftExists, WRONG_STATE: m.movedOn } as const

/** What a page says about the thing it edits, in the shell's header. */
export interface VersionedHeader {
  title: ReactNode
  titleId: string
  /** Facts before the version's own: the code, "Switched off". */
  facts?: readonly ReactNode[]
  /** The page's own buttons, outlined. */
  actions?: ReactNode
}

export interface VersionedEditorProps {
  /** Every version, newest first, for the picker. */
  versions: readonly { number: number; state: VersionState }[]
  /** The version shown, as its API gives it. */
  version: VersionInfo
  /** Show another version (the page writes it to the address). */
  onSelect: (number: number) => void
  /** May change drafts, submit them and start new ones. */
  canManage: boolean
  /** May publish or send back a version in review. */
  canApprove: boolean
  /** The signed-in person's id: their own submission is someone else's to review (four eyes). */
  me?: string | undefined
  /** The page's part of the header: the title and its id, facts, and buttons of its own (Switch off). */
  header: VersionedHeader
  /** False on a page that lists its versions in a table (the delegation of authority on desktop): it gives the number as a fact. */
  picker?: boolean
  /** Under the header, before the version's notes: that table. */
  above?: ReactNode
  /** After the state in its badge ("Published · in force"). */
  stateSuffix?: string
  /** Why nothing here can change whatever the state (a built-in workflow); replaces the state's note. */
  locked?: ReactNode
  /** More lines under the version's own: the date it takes effect, the committees that use it, the memos on it. */
  notes?: ReactNode
  /** The page's form has changes not saved. */
  dirty: boolean
  onSave?: () => Promise<unknown>
  onSubmit?: () => Promise<unknown>
  /** Publish; the shell runs it through step-up. */
  onApprove?: (remark: string | undefined) => Promise<unknown>
  onSendBack?: (remark: string) => Promise<unknown>
  /** Start a draft from the published version; the page then shows it. */
  onNewDraft?: () => Promise<unknown>
  /** After an action worked, and after a concurrent change: read the versions again. */
  onChanged: () => unknown
  /** Drop the page's edits (after a save, and when a concurrent change is reloaded). */
  onReset?: () => void
  /**
   * A concurrent change (412, or a conflict without a reason): `reload` (the default) drops the edits and shows the
   * saved version; `keep` keeps them on screen with `conflictActions` (the builder's Reload and Copy).
   */
  conflict?: 'reload' | 'keep'
  conflictActions?: ReactNode
  /** The page's own refusals by reason ("LAST_ACTIVE": "Keep at least one memo type in use."). */
  reasons?: Readonly<Record<string, string>>
  /**
   * The page's own checks of the shown draft (owner feedback 2026-12-19), by field name as `useVersionProblems` gives
   * them: run on Save before anything is sent (a problem stops the save), then on every change once Save was pressed.
   */
  check?: () => VersionProblems
  /** A field's label for "Fix these before saving:" ("Code"); the field's name when absent. */
  fieldLabel?: (field: string) => string | undefined
  /** The approve dialog's sentence, when the page knows more ("It takes effect on 1 Dec 2026…"). */
  approveLead?: string
  /** More buttons in a draft's bar (the builder's Check and Import). */
  draftActions?: ReactNode
  /** More buttons in a published version's header (Export, Retire). */
  publishedActions?: ReactNode
  /** The page's tabs: read-only unless the shown version is a draft the viewer may change. */
  children: ReactNode
  className?: string
}

type Dialog = 'approve' | 'sendBack' | undefined

/** The version shown, its review, and the bar of actions for its state (Rules §9). */
export function VersionedEditor({
  versions,
  version,
  onSelect,
  canManage,
  canApprove,
  me,
  header,
  picker = true,
  above,
  stateSuffix,
  locked,
  notes,
  dirty,
  onSave,
  onSubmit,
  onApprove,
  onSendBack,
  onNewDraft,
  onChanged,
  onReset,
  conflict = 'reload',
  conflictActions,
  reasons,
  check,
  fieldLabel,
  approveLead,
  draftActions,
  publishedActions,
  children,
  className,
}: VersionedEditorProps) {
  const intl = useIntl()
  const toast = useToast()
  const withStepUp = useWithStepUp()
  const [busy, setBusy] = useState(false)
  const [alert, setAlert] = useState<{ text: string; conflict?: boolean }>()
  const [problems, setProblems] = useState<VersionProblems>({})
  // Save was pressed on this version: the page's checks run on every change from then on.
  const [checked, setChecked] = useState(false)
  const [focusRequest, setFocusRequest] = useState(0)
  const sectionRef = useRef<HTMLElement>(null)
  const [dialog, setDialog] = useState<Dialog>()
  const [confirm, confirmDialog] = useConfirm()
  const barRef = useRef<HTMLDivElement>(null)

  const { state } = version
  const editable = versionEditable(state, canManage, Boolean(locked))
  const ownSubmission = state === 'IN_REVIEW' && me !== undefined && version.submittedBy?.id === me
  const open = openVersionOf(versions)

  // Another version shown: its problems are not this one's.
  const [shownVersion, setShownVersion] = useState(version.number)
  if (shownVersion !== version.number) {
    setShownVersion(version.number)
    setProblems({})
    setChecked(false)
  }

  // After the render that shows the problems: focus the first field with one on the shown tab.
  useEffect(() => {
    if (focusRequest && sectionRef.current) focusFirstError(sectionRef.current)
  }, [focusRequest])

  /** A thrown error in words: the bar's alert, the problems by field, or nothing for a cancelled step-up. */
  const refusal = (error: unknown): { text?: string; fields?: VersionProblems; conflict?: boolean } => {
    if (problemType(error) === PROBLEM.stepUpRequired) return {}
    const problem = isProblem(error) ? error : undefined
    const reason = problem?.reason
    if (reason && reasons?.[reason]) return { text: reasons[reason] }
    if (reason && reason in SHARED_REASONS) {
      return { text: intl.formatMessage(SHARED_REASONS[reason as keyof typeof SHARED_REASONS]) }
    }
    if (problem?.errors?.length) {
      return { fields: Object.fromEntries(problem.errors.map((e) => [e.field, e.message])) }
    }
    if (problem?.status === 412 || problem?.type === PROBLEM.conflict) {
      // Kept work is still on screen: the page's `conflictActions` say what can be done with it.
      return { text: intl.formatMessage(conflict === 'keep' ? m.conflictKept : m.conflict), conflict: true }
    }
    return { text: intl.formatMessage(m.failed) }
  }

  /** Runs an action from the bar; true when it worked. */
  const run = async (call: () => Promise<unknown>, done: string): Promise<boolean> => {
    setBusy(true)
    setAlert(undefined)
    try {
      await call()
      setProblems({})
      toast.show(done)
      onReset?.()
      await onChanged()
      return true
    } catch (error) {
      const r = refusal(error)
      if (r.fields) {
        setProblems(r.fields)
        setFocusRequest((n) => n + 1)
      }
      if (r.text) setAlert({ text: r.text, ...(r.conflict ? { conflict: true } : {}) })
      if (r.conflict) {
        if (conflict === 'reload') onReset?.()
        await onChanged()
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  const save = onSave
    ? () => {
        setChecked(true)
        const found = check?.() ?? {}
        if (Object.keys(found).length > 0) {
          // Nothing is sent; the problems show under their fields and in the list.
          setAlert(undefined)
          setFocusRequest((n) => n + 1)
          return
        }
        void run(onSave, intl.formatMessage(m.saved))
      }
    : undefined
  const submit = onSubmit
    ? () => {
        if (dirty) {
          // Rules §6: the button stays enabled and says what is missing.
          setAlert({ text: intl.formatMessage(m.saveFirst) })
          return
        }
        confirm({
          title: intl.formatMessage(m.submitTitle),
          description: intl.formatMessage(m.submitText),
          confirmLabel: intl.formatMessage(m.submitConfirm),
          tone: 'submit',
          onConfirm: () => void run(onSubmit, intl.formatMessage(m.submitted)),
        })
      }
    : undefined
  const newDraft = onNewDraft ? () => void run(onNewDraft, intl.formatMessage(m.done)) : undefined

  // The version's own line.
  const who = (p: VersionInfo['submittedBy']) => p?.name
  const ownLine = (() => {
    if (state === 'IN_REVIEW' && version.submittedBy && version.submittedAt) {
      return intl.formatMessage(mv.submittedBy, {
        name: version.submittedBy.name,
        date: versionDate(intl, version.submittedAt),
      })
    }
    if (state === 'DRAFT' && version.createdBy && version.createdAt && !version.reviewRemark) {
      return intl.formatMessage(mv.startedBy, {
        name: version.createdBy.name,
        date: versionDate(intl, version.createdAt),
      })
    }
    if ((state === 'PUBLISHED' || state === 'RETIRED') && version.publishedAt) {
      const name = who(version.reviewedBy)
      const date = versionDate(intl, version.publishedAt)
      return name
        ? intl.formatMessage(mv.publishedOn, { name, date })
        : intl.formatMessage(mv.publishedOnNoName, { date })
    }
    return undefined
  })()

  // Why nothing can change, when it cannot.
  const readOnly = (() => {
    if (editable) return undefined
    if (locked) return locked
    if (state === 'IN_REVIEW') return intl.formatMessage(m.readOnlyInReview)
    if (state === 'PUBLISHED') return intl.formatMessage(m.readOnlyPublished)
    if (state === 'RETIRED') return intl.formatMessage(m.readOnlyRetired)
    return intl.formatMessage(m.readOnlyNoPermission)
  })()

  // The page's own problems first (re-checked as the draft changes), then the server's for fields the page does not check.
  const own = checked && check ? check() : {}
  const shownProblems: VersionProblems = { ...problems, ...own }
  const problemList = Object.entries(shownProblems)

  // The bar: a note on the start side, the actions on the end side.
  const bar = (() => {
    if (state === 'DRAFT' && editable) {
      return {
        note: dirty ? intl.formatMessage(m.unsaved) : intl.formatMessage(m.draftNote),
        warn: dirty,
        actions: (
          <>
            {draftActions}
            {save ? (
              <Button variant="outline" disabled={busy} onClick={save}>
                {intl.formatMessage(m.save)}
              </Button>
            ) : null}
            {submit ? (
              <Button variant="submit" disabled={busy} onClick={submit}>
                {intl.formatMessage(m.submit)}
              </Button>
            ) : null}
          </>
        ),
      }
    }
    return undefined
  })()

  // What the state asks for, at the header's end, and what it means beside the read-only note.
  const other = state === 'PUBLISHED' && open !== undefined && open !== version.number ? open : undefined
  const reviews = state === 'IN_REVIEW' && canApprove && !ownSubmission && Boolean(onApprove ?? onSendBack)
  const stateNote =
    state === 'IN_REVIEW'
      ? intl.formatMessage(reviews ? m.reviewNote : ownSubmission ? m.selfReview : m.waitingForReview)
      : other !== undefined
        ? intl.formatMessage(mv.otherOpen, { number: other })
        : undefined
  const stateActions = reviews ? (
    <>
      {onSendBack ? (
        <Button
          // Each in the colour of the state it leads to (owner feedback 2026-12-19): Send back amber, Approve
          // and publish green.
          variant="return"
          disabled={busy}
          onClick={() => {
            setDialog('sendBack')
          }}
        >
          {intl.formatMessage(m.sendBack)}
        </Button>
      ) : null}
      {onApprove ? (
        <Button
          variant="approve"
          disabled={busy}
          onClick={() => {
            setDialog('approve')
          }}
        >
          {intl.formatMessage(m.approve)}
        </Button>
      ) : null}
    </>
  ) : state === 'PUBLISHED' ? (
    <>
      {publishedActions}
      {other !== undefined ? (
        <Button
          variant="outline"
          onClick={() => {
            onSelect(other)
          }}
        >
          {intl.formatMessage(mv.openVersion, { number: other })}
        </Button>
      ) : canManage && !locked && newDraft ? (
        <Button disabled={busy} onClick={newDraft}>
          {intl.formatMessage(m.newDraft)}
        </Button>
      ) : null}
    </>
  ) : null
  const refused = alert ? (
    <Alert variant="destructive">
      <TriangleAlert aria-hidden="true" />
      <AlertTitle>{intl.formatMessage(formMessages.notDone)}</AlertTitle>
      <AlertDescription>{alert.text}</AlertDescription>
      {alert.conflict && conflict === 'keep' && conflictActions ? (
        <div className="col-start-2 mt-2 flex flex-wrap gap-2">{conflictActions}</div>
      ) : null}
    </Alert>
  ) : null

  useToastsAbove(barRef, Boolean(bar))

  return (
    <section
      ref={sectionRef}
      aria-label={intl.formatMessage(m.versionPanel)}
      data-slot="versioned-editor"
      className={cn('flex flex-col gap-4', className)}
    >
      <RecordHeader
        title={header.title}
        titleId={header.titleId}
        status={
          <VersionStateBadge number={version.number} state={state} {...(stateSuffix ? { suffix: stateSuffix } : {})} />
        }
        facts={[...(header.facts ?? []), ownLine]}
        actions={
          <>
            {picker ? <VersionPicker versions={versions} selected={version.number} onSelect={onSelect} /> : null}
            {header.actions}
            {stateActions}
          </>
        }
      />
      {bar ? null : refused}
      {above}
      {notes}
      {state === 'DRAFT' && version.reviewRemark ? (
        <Alert role={undefined} className="border-status-warn-border bg-status-warn-bg text-status-warn-fg">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>
            {version.reviewedBy && version.reviewedAt
              ? intl.formatMessage(mv.sentBackBy, {
                  name: version.reviewedBy.name,
                  date: versionDate(intl, version.reviewedAt),
                })
              : intl.formatMessage(m.sendBack)}
          </AlertTitle>
          <AlertDescription className="whitespace-pre-line text-status-warn-fg">
            {version.reviewRemark}
          </AlertDescription>
        </Alert>
      ) : null}
      {readOnly ? (
        <ReadOnlyNote>
          {other === undefined ? readOnly : null} {stateNote}
        </ReadOnlyNote>
      ) : null}
      {problemList.length > 0 ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>{intl.formatMessage(m.fixThese)}</AlertTitle>
          <AlertDescription>
            <ul className="list-disc ps-5">
              {problemList.map(([field, message]) => {
                const label = fieldLabel?.(field)
                return <li key={field}>{label ? intl.formatMessage(mv.fieldProblem, { label, message }) : message}</li>
              })}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <ProblemsContext.Provider value={shownProblems}>
        <ReadOnlyProvider editable={editable}>{children}</ReadOnlyProvider>
      </ProblemsContext.Provider>

      {bar ? (
        <div
          ref={barRef}
          data-slot="version-action-bar"
          className="sticky bottom-0 z-10 -mx-1 flex [@media(max-height:30rem)]:static flex-col gap-2.5 rounded-lg border bg-card px-4 py-3 shadow-[0_-4px_16px_rgb(0_0_0/0.06)] max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0"
        >
          {refused}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className={cn('min-w-0 flex-1 text-sm', bar.warn ? 'text-status-warn-fg' : 'text-muted-foreground')}>
              {bar.note}
            </p>
            <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:flex-col-reverse max-sm:[&>*]:w-full">
              {bar.actions}
            </div>
          </div>
        </div>
      ) : null}

      <UnsavedChangesGuard when={dirty && !busy} />

      {confirmDialog}
      {dialog === 'approve' && onApprove ? (
        <ReviewDialog
          kind="approve"
          number={version.number}
          lead={approveLead ?? intl.formatMessage(m.approveLead)}
          onClose={() => {
            setDialog(undefined)
          }}
          onSubmit={async (remark) => {
            await withStepUp(() => onApprove(remark || undefined))
          }}
          refusal={refusal}
          onDone={async () => {
            setDialog(undefined)
            setAlert(undefined)
            toast.show(intl.formatMessage(m.done))
            onReset?.()
            await onChanged()
          }}
        />
      ) : null}
      {dialog === 'sendBack' && onSendBack ? (
        <ReviewDialog
          kind="sendBack"
          number={version.number}
          lead={intl.formatMessage(m.sendBackLead)}
          onClose={() => {
            setDialog(undefined)
          }}
          onSubmit={(remark) => onSendBack(remark)}
          refusal={refusal}
          onDone={async () => {
            setDialog(undefined)
            setAlert(undefined)
            toast.show(intl.formatMessage(m.done))
            onReset?.()
            await onChanged()
          }}
        />
      ) : null}
    </section>
  )
}

/** Approve and publish, or Send back: a remark, required only to send back (Rules §9), refusals inside the dialog. */
function ReviewDialog({
  kind,
  number,
  lead,
  onSubmit,
  refusal,
  onDone,
  onClose,
}: {
  kind: 'approve' | 'sendBack'
  number: number
  lead: string
  onSubmit: (remark: string) => Promise<unknown>
  refusal: (error: unknown) => { text?: string; fields?: VersionProblems }
  onDone: () => Promise<void>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { remark: '' } })
  const sendBack = kind === 'sendBack'
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(sendBack ? mv.sendBackTitle : mv.approveTitle, { number })}
      description={lead}
      submitLabel={intl.formatMessage(sendBack ? m.sendBack : m.approve)}
      tone={sendBack ? 'return' : 'approve'}
      onSubmit={async ({ remark }) => {
        try {
          await onSubmit(remark.trim())
        } catch (error) {
          // A cancelled step-up says nothing; the dialog stays open with the remark.
          if (problemType(error) === PROBLEM.stepUpRequired) return undefined
          const r = refusal(error)
          return r.text ?? Object.values(r.fields ?? {}).join(' ')
        }
        await onDone()
        return undefined
      }}
      onClose={onClose}
    >
      <form.AppField name="remark" validators={{ onDynamic: sendBack ? all(required, atMost(4000)) : atMost(4000) }}>
        {(field) => (
          <field.TextareaField label={intl.formatMessage(m.remark)} required={sendBack} optional={!sendBack} rows={3} />
        )}
      </form.AppField>
    </FormDialog>
  )
}
