import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { getMeetingAgendaQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { markAgendaSeen } from '@/api/generated/sdk.gen'
import type { MemberAgendaResponse, MemberItemResponse, MemberPaperResponse } from '@/api/generated/types.gen'
import { keepTab } from './search'

/** The latest revision's query key: consent requests answer it. */
export const latestKey = (meetingId: string) => getMeetingAgendaQueryKey({ path: { meetingId } })

interface AgendaKey {
  _id?: string
  path?: { meetingId?: string }
  query?: { revision?: number }
}

/** Whether [key] is one of [meetingId]'s agenda queries; with [revision], one that reads it (or the latest). */
export function agendaQuery(key: readonly unknown[], meetingId: string, revision?: number | null): boolean {
  const k = key[0] as AgendaKey | undefined
  if (k?._id !== 'getMeetingAgenda' || k.path?.meetingId !== meetingId) return false
  return revision === undefined || k.query?.revision === undefined || k.query.revision === revision
}

/** The paper [paperId] of [agenda], wherever it is. */
function findPaper(agenda: MemberAgendaResponse, paperId: string): MemberPaperResponse | undefined {
  const inItem = (i: MemberItemResponse): MemberPaperResponse | undefined =>
    i.papers.find((p) => p.id === paperId) ?? i.subItems.map(inItem).find(Boolean)
  return agenda.sections.flatMap((s) => s.items.map(inItem)).find(Boolean)
}

/** The agenda with [paperId] marked as opened, wherever it is. */
function withPaperOpened(current: MemberAgendaResponse, paperId: string): MemberAgendaResponse {
  const item = (i: MemberItemResponse): MemberItemResponse => ({
    ...i,
    papers: i.papers.map((p) => (p.id === paperId ? { ...p, opened: true } : p)),
    subItems: i.subItems.map(item),
  })
  return { ...current, sections: current.sections.map((s) => ({ ...s, items: s.items.map(item) })) }
}

/** Reloads "My meetings" (the cards' "changes since you last looked"). */
function refreshMine(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (query) => (query.queryKey[0] as { _id?: string } | undefined)?._id === 'listMyMeetings',
  })
}

/** Marks the revision shown as seen, once it is on screen (it only ever moves forward). */
export function useMarkSeen(meetingId: string, data: MemberAgendaResponse | undefined) {
  const queryClient = useQueryClient()
  const posted = useRef(0)
  const shown = data && !data.preview ? (data.revision ?? 0) : 0
  const lastSeen = data?.lastSeenRevision ?? 0
  useEffect(() => {
    if (!shown || shown <= lastSeen || shown <= posted.current) return
    posted.current = shown
    markAgendaSeen({ path: { meetingId }, body: { revision: shown }, throwOnError: true }).then(
      () => refreshMine(queryClient),
      () => {
        posted.current = 0
      },
    )
  }, [meetingId, shown, lastSeen, queryClient])
}

/**
 * The paper open in the viewer. It is in the address (`?paper=`), so Back closes the viewer: closing goes back when this
 * page opened it, and replaces the address when a link or a reload did. When the paper leaves the address, however it
 * left, focus returns to its button. [missing]: the address names a paper this agenda does not show the reader.
 */
export function useOpenPaper(meetingId: string, data: MemberAgendaResponse | undefined) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const navigate = useNavigate({ from: '/meetings/$meetingId' })
  const search = useSearch({ from: '/_shell/_signedIn/meetings/$meetingId' })
  const pushed = useRef(false)
  const lastPaper = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (search.paper) {
      lastPaper.current = search.paper
      return
    }
    pushed.current = false
    const id = lastPaper.current
    lastPaper.current = undefined
    if (id) document.querySelector<HTMLElement>(`[data-paper-id="${id}"]`)?.focus()
  }, [search.paper])

  /** The address without the paper: the revision stays only when it is an earlier one. */
  const reading = data?.revision != null && data.revision !== data.latestRevision ? data.revision : undefined
  const paper = data && search.paper ? findPaper(data, search.paper) : undefined
  return {
    paper,
    missing: search.paper !== undefined && paper === undefined,
    open: (p: MemberPaperResponse) => {
      pushed.current = true
      void navigate({
        search: { ...keepTab(search), paper: p.id, ...(data?.revision != null ? { revision: data.revision } : {}) },
      })
    },
    close: () => {
      if (pushed.current) {
        pushed.current = false
        router.history.back()
      } else {
        void navigate({
          search: { ...keepTab(search), ...(reading === undefined ? {} : { revision: reading }) },
          replace: true,
        })
      }
    },
    markOpened: (paperId: string) => {
      queryClient.setQueriesData<MemberAgendaResponse>(
        { predicate: (query) => agendaQuery(query.queryKey, meetingId) },
        (current) => (current ? withPaperOpened(current, paperId) : current),
      )
    },
  }
}
