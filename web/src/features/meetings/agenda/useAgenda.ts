import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useRef } from 'react'
import { useIntl } from 'react-intl'
import { getAgendaDraftQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import type {
  ClassificationLevel,
  MeetingDeclarationRegisterResponse,
  MeetingResponse,
} from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { focusLost } from '@/components/ui/modal-layer'
import { useTerms } from '@/features/terms/terms'
import { draftIfMatch, type Draft } from './draft'
import { ap } from './messages'
import { agendaFieldProblems, agendaRefusal } from './problems'

/** The answer of a change: the new draft, or the refusal in words with the field problems. */
export type Outcome =
  | { draft: Draft; refusal?: undefined; fields?: undefined }
  | { draft?: undefined; refusal: string; fields: Record<string, string>; problem: unknown }

/**
 * One change of the draft: sent with the agenda's current version, and built from the draft as it is when its turn
 * comes (an item is saved whole, so it must carry what the change before it set). Nothing when what it changes is gone.
 */
export type Call = (headers: { 'If-Match': string }, draft: Draft) => Promise<{ data: Draft }> | undefined

/** What takes a change back (feature updates, item 30: Undo at the top of the builder). */
export interface Undo {
  /** What was done, in words: "Term loan moved". */
  label: string
  /** Changes with the same key in a row are one step: the pauses while a title is typed. */
  key?: string
  call: Call
}

export interface ChangeOptions {
  /** How to take the change back, from the draft before and after it; nothing when it cannot be. */
  undo?: (before: Draft, after: Draft) => Undo | undefined
  /**
   * When someone else changed the agenda meanwhile (412): whether to send the change again on the latest one. For a
   * change of one field that nobody else touched, so what was typed is not refused for somebody's other change.
   */
  again?: (before: Draft, latest: Draft) => boolean
}

export type Change = (call: Call, options?: ChangeOptions) => Promise<Outcome>

/** Queries that read what a builder change can alter: the tray, the publish preview, the preview, the queue. */
const RELATED = new Set([
  'listReadySubmissions',
  'previewAgendaPublication',
  'previewAgendaAs',
  'listForumSubmissions',
  'getForumSubmission',
  'listMemoForumSubmissions',
])

/**
 * Changes of the draft agenda (design E03 §3): every call sends the agenda's current version as If-Match and answers
 * the whole draft, which replaces the one shown. They go one after another, in the order they were made: two at once
 * would carry the same version and the second be refused. A stale version (412, someone else changed it) reloads the
 * draft and says so; any other refusal comes back in words.
 */
export function useAgendaChange(meetingId: string) {
  const intl = useIntl()
  const terms = useTerms()
  const queryClient = useQueryClient()
  const turn = useRef<Promise<unknown>>(Promise.resolve())
  const key = getAgendaDraftQueryKey({ path: { meetingId } })

  const current = () => queryClient.getQueryData<Draft>(key)

  const send = async (call: Call, again?: ChangeOptions['again']): Promise<Outcome> => {
    const draft = current()
    try {
      const sent = call(draftIfMatch(draft ?? { version: 0 }), draft ?? ({ sections: [] } as unknown as Draft))
      if (!sent) return { refusal: intl.formatMessage(ap.notFound), fields: {}, problem: undefined }
      const { data } = await sent
      queryClient.setQueryData(key, data)
      void queryClient.invalidateQueries({
        predicate: (q) => RELATED.has((q.queryKey[0] as { _id?: string } | undefined)?._id ?? ''),
      })
      return { draft: data }
    } catch (problem) {
      if (isProblem(problem) && (problem.status === 412 || problem.status === 409)) {
        await queryClient.invalidateQueries({ queryKey: key })
        const latest = current()
        if (problem.status === 412 && draft && latest && again?.(draft, latest)) return send(call)
      }
      return {
        refusal: agendaRefusal(intl, terms, problem, draft),
        fields: agendaFieldProblems(intl, terms, problem),
        problem,
      }
    }
  }

  const change: Change = (call, options) => {
    const mine = turn.current.then(() => send(call, options?.again))
    turn.current = mine
    return mine
  }

  return { change, current }
}

/** A person who may be named in a restriction, a preview or a presenter list: someone in the meeting's audience. */
export interface Person {
  id: string
  name: string
}

/** What every part of the builder reads: the meeting, the draft, what may change, the audience and the levels. */
export interface AgendaContextValue {
  meeting: MeetingResponse
  draft: Draft
  /** Sections, items, moves, details: a secretary while the meeting has not started. */
  editable: boolean
  /** Items and papers may be added (also while the meeting is in progress, as tabled). */
  canAdd: boolean
  audience: Person[]
  levels: ClassificationLevel[]
  change: Change
  /** Says [text] in the page's live region (moves, additions). */
  announce: (text: string) => void
  /** Opens the item's side sheet on a tab. */
  openSheet: (itemId: string, tab?: SheetTab) => void
  /** The meeting's declarations (E04 T7), for the quorum warnings on the rows; absent until read. */
  register?: MeetingDeclarationRegisterResponse | undefined
}

export type SheetTab = 'details' | 'papers' | 'access'

export const AgendaContext = createContext<AgendaContextValue | null>(null)

export function useAgenda(): AgendaContextValue {
  const value = useContext(AgendaContext)
  if (!value) throw new Error('useAgenda must be used inside the agenda builder')
  return value
}

/** The id of an item's button in the list (its title), where focus returns after a change. */
export function menuId(itemId: string): string {
  return `agenda-menu-${itemId}`
}

/**
 * Puts focus on the item's button once the changed row has rendered; [onlyIfLost] leaves focus that is still somewhere
 * (the Move up button beside the agenda, the handle being dragged) alone.
 */
export function focusRow(itemId: string, onlyIfLost = false): void {
  window.setTimeout(() => {
    if (!onlyIfLost || focusLost()) document.getElementById(menuId(itemId))?.focus()
  }, 0)
}
