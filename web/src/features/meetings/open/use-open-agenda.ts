import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useSearch } from '@tanstack/react-router'
import { getMeetingAgendaOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingResponse } from '@/api/generated/types.gen'

/** The agenda [m]'s reader sees: the one the address asks for, or the latest. */
export function useOpenAgenda(m: MeetingResponse) {
  const search = useSearch({ from: '/_shell/_signedIn/meetings/$meetingId' })
  return useQuery({
    ...getMeetingAgendaOptions({
      path: { meetingId: m.id },
      ...(search.revision === undefined ? {} : { query: { revision: search.revision } }),
    }),
    placeholderData: keepPreviousData,
  })
}
