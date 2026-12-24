import { useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { checkMemoSubmit } from '@/api/generated/sdk.gen'
import type { FieldProblem, MemoField, MemoView } from '@/api/generated/types.gen'
import { routeEntryLabel } from '../route-entry'
import { sbm, sbmv } from './submit-messages'

/** The part of the memo a problem is said beside; `other` has none of its own, so it is said above them all. */
export type SubmitPlace = 'details' | 'document' | 'attachments' | 'approvers' | 'other'

export interface SubmitProblem {
  place: SubmitPlace
  message: string
}

/** How many attachments the memo's type asks for; none when it asks for nothing. */
export function attachmentsNeeded(view: MemoView): number {
  const rules = view.attachmentRules
  return rules?.required ? Math.max(rules.min, 1) : 0
}

/** "This memo type needs at least 3 attachments before you submit. 1 is added." */
export function attachmentsMissing(intl: IntlShape, view: MemoView): string {
  return intl.formatMessage(sbmv.attachments, { needed: attachmentsNeeded(view), added: view.counts.attachments })
}

/** A problem with one approver names them: "Farhana Rahman: This person cannot sign in at the moment." */
export function routeProblem(intl: IntlShape, view: MemoView, problem: { field: string; message: string }): string {
  const index = /^route\[(\d+)]/.exec(problem.field)?.[1]
  const entry = index === undefined ? undefined : view.route[Number(index)]
  return entry
    ? intl.formatMessage(sbmv.named, { name: routeEntryLabel(intl, entry), problem: problem.message })
    : problem.message
}

/** One of the server's problems in words, and the part of the memo it is about. */
function placed(
  intl: IntlShape,
  view: MemoView,
  fields: readonly Pick<MemoField, 'key' | 'label'>[],
  problem: FieldProblem,
): SubmitProblem {
  const { field = '', code, message = '' } = problem
  if (field === 'document')
    return {
      place: 'document',
      message: intl.formatMessage(code === 'BEING_EDITED' ? sbm.documentOpen : sbm.document),
    }
  if (field === 'attachments')
    return {
      place: 'attachments',
      message:
        code === 'BEING_EDITED'
          ? intl.formatMessage(sbm.attachmentOpen)
          : code === 'ATTACHMENTS_REQUIRED' && view.attachmentRules
            ? attachmentsMissing(intl, view)
            : message,
    }
  if (field.startsWith('route'))
    return {
      place: 'approvers',
      message: code === 'empty' ? intl.formatMessage(sbm.approvers) : routeProblem(intl, view, { field, message }),
    }
  if (field === 'typeId') return { place: 'other', message: intl.formatMessage(sbm.typeOff) }
  if (field === 'originUnit') return { place: 'other', message: intl.formatMessage(sbm.noUnit) }
  if (field.startsWith('metadata.')) {
    const label = fields.find((f) => f.key === field.slice('metadata.'.length))?.label
    return {
      place: 'details',
      message: label ? intl.formatMessage(sbmv.named, { name: label, problem: message }) : message,
    }
  }
  return { place: 'other', message }
}

/** What a problem was said about: once any of it changes, the message is out of date and goes. */
function stampOf(view: MemoView): string {
  return [view.id, view.version, view.document?.versionId, view.counts.attachments].join('/')
}

/**
 * The check before the submit form opens (owner's update 13), for Submit for approval and Resubmit alike: [run] asks the
 * server what it would refuse now; with nothing, [onReady] opens the form, else [onFound] takes the author to the first
 * problem, each said beside its part ([problems], and [at] for one part) until that part changes. [mark] says those the
 * page knows by itself. A check that cannot be made opens the form: sending checks everything again.
 */
export function useSubmitCheck({
  view,
  fields,
  onReady,
  onFound,
}: {
  view: MemoView
  fields: readonly Pick<MemoField, 'key' | 'label'>[]
  onReady: () => void
  onFound: (problems: readonly SubmitProblem[]) => void
}) {
  const intl = useIntl()
  const [found, setFound] = useState<{ stamp: string; problems: readonly SubmitProblem[] }>()
  const [checking, setChecking] = useState(false)
  const stamp = stampOf(view)
  const problems = found?.stamp === stamp ? found.problems : []
  const mark = (next: readonly SubmitProblem[]) => {
    setFound({ stamp, problems: next })
  }
  const run = async () => {
    if (checking) return
    setChecking(true)
    const { data } = await checkMemoSubmit({ path: { id: view.id } })
    const next = data?.problems.map((p) => placed(intl, view, fields, p)) ?? []
    setChecking(false)
    if (next.length > 0) {
      mark(next)
      onFound(next)
    } else {
      setFound(undefined)
      onReady()
    }
  }
  return {
    checking,
    problems,
    at: (place: SubmitPlace) => problems.filter((p) => p.place === place).map((p) => p.message),
    mark,
    run,
  }
}
