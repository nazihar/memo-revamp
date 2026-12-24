import type { IntlShape } from 'react-intl'
import type { DoaPreviewView, MemoField, MemoView } from '@/api/generated/types.gen'
import { doaShort, doaShortfall } from '../doa-preview'
import type { RouteItem } from '../route-entry'
import { attachmentsNeeded } from '../submit/submit-check'
import { drm, drmv } from './draft-messages'

/** One step of the draft (design §10.1, the `Draft` board): its state and the line that sums it up. */
export interface ReadinessLine {
  key: 'details' | 'document' | 'attachments' | 'approvers'
  title: string
  done: boolean
  text: string
  /**
   * Still to do, but not the author's to fix, so Submit does not stop at it: a fixed workflow's step nobody can take
   * today (a vacant position, rules not in force). The memo would wait there.
   */
  advisory?: boolean
}

/** What the checklist reads: the memo, its type's fields, the DoA preview and the route as it is being edited. */
export interface ReadinessInput {
  view: MemoView
  /** The type's fields (`GET /memo-types/{id}/form`); undefined while unknown. */
  fields: readonly MemoField[] | undefined
  /** The DoA preview of the saved route; undefined while unknown or not the reader's to see. */
  doa: DoaPreviewView | undefined
  /** A phone: the document cannot be written there. */
  phone?: boolean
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
 * The draft's steps (design §10.1, the `Draft` board): the type's details (left out when the type has no fields), the
 * document, the attachments (only while the type asks for some), the approvers. A pure function of what the page has read, so there is no new endpoint.
 */
export function readiness(
  intl: IntlShape,
  { view, fields, doa, phone = false, route }: ReadinessInput,
): ReadinessLine[] {
  const missing = missingFields(view, fields)
  const editRoute = view.allowedActions.includes('EDIT_ROUTE')
  const files = attachmentsNeeded(view)
  const hasFields = fields === undefined || fields.length > 0
  return [
    ...(hasFields
      ? [
          {
            key: 'details' as const,
            title: intl.formatMessage(drm.checkDetails),
            done: fields !== undefined && missing.length === 0,
            text:
              missing.length === 0
                ? intl.formatMessage(drm.detailsDone)
                : intl.formatMessage(drmv.detailsNeeded, {
                    fields: intl.formatList(missing.map((f) => f.label)),
                    count: missing.length,
                  }),
          },
        ]
      : []),
    {
      key: 'document',
      title: intl.formatMessage(drm.checkDocument),
      done: view.document != null,
      text: view.document
        ? intl.formatMessage(drmv.documentDone, { number: view.document.number })
        : intl.formatMessage(
            view.allowedActions.includes('FILL_FROM_TEMPLATE')
              ? drm.documentTodo
              : view.allowedActions.includes('WRITE_DOCUMENT') && !phone
                ? drm.documentWriteTodo
                : drm.documentUploadTodo,
          ),
    },
    ...(files > 0
      ? [
          {
            key: 'attachments' as const,
            title: intl.formatMessage(drm.attachments),
            done: view.counts.attachments >= files,
            text: intl.formatMessage(drmv.attachmentsAdded, {
              added: view.counts.attachments,
              needed: Math.max(files, view.counts.attachments),
            }),
          },
        ]
      : []),
    { key: 'approvers', title: intl.formatMessage(drm.checkApprovers), ...approvers() },
  ]

  function approvers(): { done: boolean; text: string; advisory?: boolean } {
    // A type whose workflow names every step has no route of the initiator's (FIXED): nothing to do here, unless a
    // step of the plan has nobody to take it today.
    if (!editRoute) {
      const stuck = view.progress.find((s) => s.state === 'PLANNED' && s.who.length === 0 && !s.forum)
      return stuck
        ? { done: false, advisory: true, text: intl.formatMessage(drmv.approversStuck, { step: stuck.title }) }
        : { done: true, text: intl.formatMessage(drm.approversFixed) }
    }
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
