import type { IntlShape } from 'react-intl'
import type { DoaPreviewView, MemoField, MemoView } from '@/api/generated/types.gen'
import { doaShort, doaShortfall } from '../doa-preview'
import type { RouteItem } from '../route-entry'
import { drm, drmv } from './draft-messages'

/** One line of the readiness checklist (design §10.1). */
export interface ReadinessLine {
  key: 'basics' | 'details' | 'document' | 'approvers'
  title: string
  done: boolean
  text: string
}

/** What the checklist reads: the memo, its type's fields, the DoA preview and the route as it is being edited. */
export interface ReadinessInput {
  view: MemoView
  /** The type's fields (`GET /memo-types/{id}/form`); undefined while unknown. */
  fields: readonly MemoField[] | undefined
  /** The DoA preview of the saved route; undefined while unknown or not the reader's to see. */
  doa: DoaPreviewView | undefined
  route: { entries: readonly RouteItem[]; dirty: boolean }
}

function empty(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  )
}

/** The type's required fields the draft has no value for, in form order. */
export function missingFields(view: MemoView, fields: readonly MemoField[] | undefined): MemoField[] {
  const values = new Map(view.details.map((d) => [d.key, d.value]))
  return (fields ?? []).filter((f) => f.required && empty(values.get(f.key)))
}

/**
 * The readiness checklist (design §10.1, the `Draft` board): subject, type and classification; the details; the
 * document; the approvers. A pure function of what the page has read, so there is no new endpoint.
 */
export function readiness(intl: IntlShape, { view, fields, doa, route }: ReadinessInput): ReadinessLine[] {
  const missing = missingFields(view, fields)
  const editRoute = view.allowedActions.includes('EDIT_ROUTE')
  return [
    {
      key: 'basics',
      title: intl.formatMessage(drm.checkBasics),
      done: true,
      text: intl.formatMessage(drmv.basicsText, { type: view.type.name, classification: view.classification.name }),
    },
    {
      key: 'details',
      title: intl.formatMessage(drm.checkDetails),
      done: missing.length === 0,
      text:
        missing.length === 0
          ? intl.formatMessage(drm.detailsDone)
          : intl.formatMessage(drmv.detailsTodo, {
              fields: intl.formatList(missing.map((f) => f.label)),
              count: missing.length,
            }),
    },
    {
      key: 'document',
      title: intl.formatMessage(drm.checkDocument),
      done: view.document != null,
      text: view.document
        ? intl.formatMessage(drmv.documentDone, { number: view.document.number })
        : intl.formatMessage(drm.documentTodo),
    },
    { key: 'approvers', title: intl.formatMessage(drm.checkApprovers), ...approvers() },
  ]

  function approvers(): { done: boolean; text: string } {
    // A type whose workflow names every step has no route of the initiator's (FIXED): nothing to do here.
    if (!editRoute) return { done: true, text: intl.formatMessage(drm.approversFixed) }
    if (route.dirty) return { done: false, text: intl.formatMessage(drm.approversUnsaved) }
    if (route.entries.length === 0) return { done: false, text: intl.formatMessage(drm.approversEmpty) }
    const gap = doaShortfall(doa, route.entries)
    if (gap) return { done: false, text: intl.formatMessage(drmv.approversPosition, { position: gap.member.title }) }
    if (doaShort(doa)) return { done: false, text: intl.formatMessage(drm.approversShort) }
    const met = doa !== undefined && doa.groups.length > 0 && doa.groups.every((g) => g.covered >= g.needed)
    return {
      done: true,
      text: intl.formatMessage(drmv.approversDone, { count: route.entries.length, doa: met ? 'met' : 'none' }),
    }
  }
}

/** Who gets the memo first, from the planned route (`progress`), for "Goes to {holder} first." */
export function firstHolder(intl: IntlShape, view: MemoView): string | undefined {
  const step = view.progress[0]
  if (!step) return undefined
  return step.who.length > 0
    ? intl.formatList(
        step.who.map((p) => p.name),
        { type: 'disjunction' },
      )
    : step.title
}
