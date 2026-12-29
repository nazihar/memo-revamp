import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getMemoTypeFormOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { focusFirstError } from '@/components/ui/form'
import { useToast } from '@/components/ui/toast-context'
import { MemoOrigins } from '@/features/actions/ActionLinks'
import { usePhone } from '@/lib/use-media-query'
import { useDoaPreview } from '../doa-preview'
import { DoaPreviewDialog } from '../DoaPreviewDialog'
import { EditMemoDialog } from '../EditMemoDialog'
import { mm } from '../memo-messages'
import { MemoHeader } from '../page/MemoHeader'
import type { MemoPageApi } from '../page/MemoReadPage'
import { isAuthor } from '../page/memo-page-state'
import type { MemoSearch } from '../page/memo-search'
import { useRouteDraft } from '../route-draft'
import { SignatureNote } from '../signatures/SignatureNote'
import { focusProblem } from '../submit/focus-problem'
import { attachmentsMissing, useSubmitCheck, type SubmitProblem } from '../submit/submit-check'
import { sbm } from '../submit/submit-messages'
import { SubmitProblems } from '../submit/SubmitProblems'
import { ApproversStep } from './ApproversStep'
import { AttachmentsStep } from './AttachmentsStep'
import { CopiedFrom } from './CopiedFrom'
import { DetailsStep } from './DetailsStep'
import { DocumentStep } from './DocumentStep'
import { drm } from './draft-messages'
import { MoreOptions } from './MoreOptions'
import { firstHolder, readiness, type ReadinessLine } from './readiness'
import { SubmitPanel } from './SubmitPanel'

type StepKey = ReadinessLine['key']

/**
 * The draft (design §10.1, the `Draft` and `DraftPhone` boards, redrawn 2026-12-13): three numbered steps, the type's
 * details (left out when the type has none), the document, the attachments (only when the type asks for some) and the
 * approvers, one open at a time: the one the author
 * opened, else the first still to do. Then "More options", closed. Beside them the submit panel with the steps left
 * and Submit for approval, which, pressed early, opens the first step still to do and says what it needs there (what only
 * the server knows is asked before the form opens); on phones it is a bar at the bottom.
 * The details come first because the template is filled from them (ADR-0048, amended: a new memo has no document).
 * The steps read the memo, the type's fields, the DoA preview and the route's unsaved changes.
 */
export function DraftPage({ view, search, api }: { view: MemoView; search: MemoSearch; api: MemoPageApi }) {
  const intl = useIntl()
  const toast = useToast()
  const phone = usePhone()
  const [editing, setEditing] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  /** The step the author opened; undefined: the first still to do; null: none. */
  const [chosen, setChosen] = useState<StepKey | null>()
  /** Submit was pressed while required details were missing: the details step says so under each field. */
  const [detailsChecked, setDetailsChecked] = useState(false)
  const allowed = new Set(view.allowedActions)
  // "Who approves this?" is the initiator's (the API answers 404 to anyone else); the submit is theirs too.
  const initiator = allowed.has('SUBMIT')
  const author = isAuthor(view, api.me)
  const form = useQuery(getMemoTypeFormOptions({ path: { id: view.type.id } }))
  const fields = form.data?.fields
  const doa = useDoaPreview(view.id, view.version, initiator && allowed.has('EDIT_ROUTE'))
  const routeSaved = (saved: MemoView) => {
    toast.show(intl.formatMessage(mm.routeSaved), 'success')
    api.replace(saved)
    // The approvers are the last step: once saved, every step is closed.
    setChosen(null)
  }
  const route = useRouteDraft(view, routeSaved, api.onProblem)
  const lines = readiness(intl, { view, fields, doa: doa.data, phone, route })
  const line = (key: StepKey) => lines.find((l) => l.key === key)
  const open: StepKey | null = chosen === undefined ? (lines.find((l) => !l.done && !l.advisory)?.key ?? null) : chosen
  const toggle = (key: StepKey) => () => {
    setChosen(open === key ? null : key)
  }
  /** A step finished (saved, filled, uploaded): the next one still to do opens, else none. */
  function advance(from: StepKey) {
    const after = lines.slice(lines.findIndex((l) => l.key === from) + 1)
    setChosen(after.find((l) => !l.done && !l.advisory)?.key ?? null)
  }
  const number = (key: StepKey) => lines.findIndex((l) => l.key === key) + 1
  /**
   * Submit pressed early: the step it opened gets the focus once it shows; the details step's first field with
   * "Required." under it, when there is one (the kit's focus to the first error).
   */
  const focusOn = (key: StepKey) => {
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-step="${key}"]`)
      el?.scrollIntoView({ block: 'start', behavior: 'smooth' })
      if (!el || !focusFirstError(el)) el?.focus({ preventScroll: true })
    })
  }

  /** The problems that have a step on this page; the others are said above the steps. */
  const stepOf = (p: SubmitProblem): StepKey | undefined => (p.place === 'other' ? undefined : line(p.place)?.key)
  const check = useSubmitCheck({
    view,
    fields: fields ?? [],
    onReady: () => {
      api.openDialog('submit')
    },
    onFound: (problems) => {
      const first = problems.some((p) => stepOf(p) === undefined)
        ? undefined
        : lines.find((l) => problems.some((p) => p.place === l.key))?.key
      if (first === undefined) {
        focusProblem()
        return
      }
      setChosen(first)
      focusOn(first)
    },
  })
  const unplaced = check.problems.filter((p) => stepOf(p) === undefined).map((p) => p.message)
  /** Submit pressed while the page itself knows a step is not done: what it needs, in words. */
  const unfinished = (l: ReadinessLine): string =>
    l.key === 'document'
      ? intl.formatMessage(sbm.document)
      : l.key === 'attachments'
        ? attachmentsMissing(intl, view)
        : l.key === 'approvers' && route.entries.length === 0 && !route.dirty
          ? intl.formatMessage(sbm.approvers)
          : l.text

  const details = line('details')
  const attachments = line('attachments')
  const approvers = line('approvers')
  const panel = author
    ? {
        lines,
        firstHolder: firstHolder(intl, view),
        canSubmit: allowed.has('SUBMIT'),
        canDiscard: allowed.has('DISCARD'),
        onSubmit: () => {
          void check.run()
        },
        checking: check.checking,
        onUnfinished: (pressed: ReadinessLine) => {
          // Pressed before the type's fields have come: the details step may not be there a moment later, so the
          // author goes to the first step known to be unfinished.
          const known =
            fields === undefined ? lines.find((o) => !o.done && !o.advisory && o.key !== 'details') : undefined
          const l = known ?? pressed
          // Every step still to do says what it needs, so the author sees it all at once.
          const rest = lines.filter((o) => !o.done && !o.advisory && o.key !== 'details')
          check.mark(rest.map((o) => ({ place: o.key, message: unfinished(o) })))
          // Each missing detail says "Required." under its own field.
          if (pressed.key === 'details') setDetailsChecked(true)
          setChosen(l.key)
          focusOn(l.key)
        },
        onDiscard: () => {
          api.openDialog('discard')
        },
      }
    : null

  return (
    <section aria-labelledby="memo-title" className={phone && panel ? 'pb-24' : undefined}>
      <MemoHeader
        view={view}
        from={search.from}
        draft={{
          onRename: allowed.has('EDIT')
            ? () => {
                setEditing(true)
              }
            : undefined,
        }}
      />
      <MemoOrigins labels={view.followsUp} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,20rem)]">
        <div className="flex min-w-0 flex-col gap-4">
          <CopiedFrom />
          <SubmitProblems messages={unplaced} />
          <ol aria-label={intl.formatMessage(drm.stepsLabel)} className="flex flex-col gap-3">
            {details ? (
              <DetailsStep
                n={number('details')}
                view={view}
                fields={fields}
                open={open === 'details'}
                checked={detailsChecked}
                problems={check.at('details')}
                onToggle={toggle('details')}
                onSaved={(saved) => {
                  api.replace(saved)
                  advance('details')
                }}
              />
            ) : null}
            <DocumentStep
              n={number('document')}
              view={view}
              hasDetails={details !== undefined}
              open={open === 'document'}
              problems={check.at('document')}
              onToggle={toggle('document')}
              onReplace={(next) => {
                api.replace(next)
                advance('document')
              }}
              onUploaded={() => {
                api.refetch()
                advance('document')
              }}
              onProblem={api.onProblem}
            />
            {attachments ? (
              <AttachmentsStep
                n={number('attachments')}
                view={view}
                line={attachments}
                open={open === 'attachments'}
                problems={check.at('attachments')}
                onToggle={toggle('attachments')}
                onBusy={() => {
                  setChosen('attachments')
                }}
                onProblem={api.onProblem}
              />
            ) : null}
            {approvers ? (
              <ApproversStep
                n={number('approvers')}
                view={view}
                line={approvers}
                route={route}
                doa={doa.data}
                open={open === 'approvers'}
                problems={check.at('approvers')}
                onToggle={toggle('approvers')}
                onSaved={routeSaved}
                onProblem={api.onProblem}
                onPreview={
                  initiator
                    ? () => {
                        setPreviewing(true)
                      }
                    : undefined
                }
              />
            ) : null}
          </ol>
          <SignatureNote memo={view} />
          <MoreOptions
            view={view}
            me={api.me}
            onChanged={api.replace}
            onProblem={api.onProblem}
            footer={
              phone && panel?.canDiscard ? (
                <Button
                  variant="outline"
                  className="self-start text-destructive hover:text-destructive"
                  onClick={panel.onDiscard}
                >
                  {intl.formatMessage(mm.actionDiscard)}
                </Button>
              ) : null
            }
          />
        </div>
        {panel ? <SubmitPanel {...panel} bar={phone} /> : null}
      </div>
      {previewing ? (
        <DoaPreviewDialog
          memoId={view.id}
          version={view.version}
          onClose={() => {
            setPreviewing(false)
          }}
        />
      ) : null}
      {editing ? (
        <EditMemoDialog
          memo={view}
          basics
          onClose={() => {
            setEditing(false)
          }}
          onSaved={(saved) => {
            setEditing(false)
            api.replace(saved)
          }}
        />
      ) : null}
    </section>
  )
}
