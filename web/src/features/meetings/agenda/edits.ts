import {
  addAgendaItem,
  addAgendaPaper,
  addAgendaSection,
  moveAgendaRow,
  removeAgendaItem,
  removeAgendaPaper,
  removeAgendaSection,
  updateAgendaItem,
  updateAgendaSection,
} from '@/api/generated/sdk.gen'
import type {
  AgendaItemChangeRequest,
  AgendaItemRequest,
  AgendaMoveRequest,
  SectionRequest,
} from '@/api/generated/types.gen'
import { newIdempotencyKey } from '@/lib/idempotency'
import { allItems, itemChange, locate, sectionChange, type Draft, type Item, type Section } from './draft'
import type { Call, ChangeOptions } from './useAgenda'

/** A change ready to send: the call, and how to take it back. */
export type Edit = [Call, ChangeOptions]

export const itemOf = (draft: Pick<Draft, 'sections'>, id: string): Item | undefined =>
  allItems(draft).find((i) => i.id === id)
const sectionOf = (draft: Pick<Draft, 'sections'>, id: string): Section | undefined =>
  draft.sections.find((s) => s.id === id)

/** The one entry of [after] that is not in [before]. */
function added<T extends { id: string }>(before: T[], after: T[]): T | undefined {
  const known = new Set(before.map((x) => x.id))
  return after.find((x) => !known.has(x.id))
}

export const addedItem = (before: Pick<Draft, 'sections'>, after: Draft): Item | undefined =>
  added(allItems(before), allItems(after))

function pick<T extends object>(whole: T, keys: string[]): Partial<T> {
  return Object.fromEntries(Object.entries(whole).filter(([k]) => keys.includes(k))) as Partial<T>
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Changes some of an item's fields. The server takes the whole item, so the rest comes from the draft as it is when the
 * change goes. Undo puts back only these fields. When someone else changed the agenda meanwhile, it goes again if they
 * left these fields alone.
 */
export function editItem(
  meetingId: string,
  itemId: string,
  overrides: Partial<AgendaItemChangeRequest>,
  label: string,
  key?: string,
): Edit {
  const keys = Object.keys(overrides)
  const send =
    (values: Partial<AgendaItemChangeRequest>): Call =>
    (headers, draft) => {
      const item = itemOf(draft, itemId)
      return item
        ? updateAgendaItem({
            path: { meetingId, itemId },
            headers,
            body: itemChange(item, values),
            throwOnError: true,
          })
        : undefined
    }
  const fields = (draft: Draft) => {
    const item = itemOf(draft, itemId)
    return item ? pick(itemChange(item), keys) : undefined
  }
  return [
    send(overrides),
    {
      undo: (before) => {
        const was = fields(before)
        return was ? { label, call: send(was), ...(key === undefined ? {} : { key }) } : undefined
      },
      again: (before, latest) => same(fields(before), fields(latest)),
    },
  ]
}

/** Moves an item or a section; Undo puts it back where it was. */
export function moveRow(meetingId: string, body: AgendaMoveRequest, label: string): Edit {
  const send =
    (move: AgendaMoveRequest): Call =>
    (headers) =>
      moveAgendaRow({ path: { meetingId }, headers, body: move, throwOnError: true })
  return [
    send(body),
    {
      undo: (before) => {
        if (body.sectionId) {
          const at = before.sections.findIndex((s) => s.id === body.sectionId)
          return at < 0 ? undefined : { label, call: send({ sectionId: body.sectionId, toPosition: at }) }
        }
        const itemId = body.itemId ?? ''
        const at = locate(before, itemId)
        if (!at) return undefined
        return {
          label,
          call: send({
            itemId,
            toSectionId: at.section.id,
            toParentId: at.parent?.id ?? null,
            toPosition: at.index,
          }),
        }
      },
    },
  ]
}

/** Adds an item, a break, a waiting paper or a sub-item; Undo takes it off again. */
export function addItem(meetingId: string, body: AgendaItemRequest, label: string): Edit {
  // One key for the change, however often it is sent.
  const key = newIdempotencyKey()
  return [
    (headers) =>
      addAgendaItem({
        path: { meetingId },
        headers: { ...headers, 'Idempotency-Key': key },
        body,
        throwOnError: true,
      }),
    {
      undo: (before, after) => {
        const itemId = addedItem(before, after)?.id
        return itemId
          ? {
              label,
              call: (headers, draft) =>
                itemOf(draft, itemId)
                  ? removeAgendaItem({ path: { meetingId, itemId }, headers, throwOnError: true })
                  : undefined,
            }
          : undefined
      },
      // The place asked for is a section and its end, whatever else changed.
      again: () => body.position == null,
    },
  ]
}

/** Puts an uploaded or left-out file on an item; Undo takes it off. */
export function addPaper(meetingId: string, itemId: string, fileId: string, label: string): Edit {
  const key = newIdempotencyKey()
  return [
    (headers) =>
      addAgendaPaper({
        path: { meetingId, itemId },
        headers: { ...headers, 'Idempotency-Key': key },
        body: { fileId },
        throwOnError: true,
      }),
    {
      undo: (before, after) => {
        const paperId = added(itemOf(before, itemId)?.papers ?? [], itemOf(after, itemId)?.papers ?? [])?.id
        return paperId
          ? {
              label,
              call: (headers, draft) =>
                itemOf(draft, itemId)?.papers.some((p) => p.id === paperId)
                  ? removeAgendaPaper({ path: { meetingId, paperId }, headers, throwOnError: true })
                  : undefined,
            }
          : undefined
      },
      again: () => true,
    },
  ]
}

/** Adds a section at the end; Undo removes it while it is empty. */
export function addSection(meetingId: string, body: SectionRequest, label: string): Edit {
  const key = newIdempotencyKey()
  return [
    (headers) =>
      addAgendaSection({
        path: { meetingId },
        headers: { ...headers, 'Idempotency-Key': key },
        body,
        throwOnError: true,
      }),
    {
      undo: (before, after) => {
        const sectionId = added(before.sections, after.sections)?.id
        return sectionId
          ? {
              label,
              call: (headers, draft) =>
                sectionOf(draft, sectionId)
                  ? removeAgendaSection({ path: { meetingId, sectionId }, headers, throwOnError: true })
                  : undefined,
            }
          : undefined
      },
    },
  ]
}

/**
 * Changes a section's title or settings; Undo puts them back. Only one section takes the waiting papers, so giving them
 * to this one is undone by giving them back to the section that had them.
 */
export function editSection(
  meetingId: string,
  sectionId: string,
  overrides: Partial<SectionRequest>,
  label: string,
): Edit {
  const send =
    (id: string, values: Partial<SectionRequest>): Call =>
    (headers, draft) => {
      const section = sectionOf(draft, id)
      return section
        ? updateAgendaSection({
            path: { meetingId, sectionId: id },
            headers,
            body: sectionChange(section, values),
            throwOnError: true,
          })
        : undefined
    }
  return [
    send(sectionId, overrides),
    {
      undo: (before) => {
        const section = sectionOf(before, sectionId)
        if (!section) return undefined
        const receiver = before.sections.find((s) => s.receivesSubmissions)
        if (overrides.receivesSubmissions && receiver && receiver.id !== sectionId) {
          return { label, call: send(receiver.id, { receivesSubmissions: true }) }
        }
        return { label, call: send(sectionId, pick(sectionChange(section), Object.keys(overrides))) }
      },
    },
  ]
}
