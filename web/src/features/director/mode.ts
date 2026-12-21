import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMatches } from '@tanstack/react-router'
import { createContext, useContext } from 'react'
import {
  getMyDirectorModeOptions,
  getMyDirectorModeQueryKey,
  setMyDirectorModeMutation,
} from '@/api/generated/@tanstack/react-query.gen'
import type { DirectorMode } from '@/api/generated/types.gen'

// This module is in the frame's start-up code (`routes/_shell.tsx`, NFR P5): it imports no messages and no component.

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /**
     * The page opts in to the director frame (Phase 5 E08, design §6 D7): in director mode it shows in the frame of the
     * five places at the larger scale; every other page shows in the full frame with the band. Never an access rule.
     * `wide`: the page needs more than one column of reading (the meeting page with its book, 1040 px at the scale).
     */
    director?: boolean | 'wide'
  }
}

/** The person's own director mode (`GET /me/director-mode`, E08 T2); `no-store` on the server, cached for the tab. */
export const directorModeQuery = () => ({ ...getMyDirectorModeOptions(), staleTime: 5 * 60_000 })

/** The director mode of the signed-in person; `_signedIn`'s `beforeLoad` has it in the cache before the first render. */
export function useDirectorMode(signedIn = true) {
  return useQuery({ ...directorModeQuery(), enabled: signedIn })
}

/** Saves a choice (`PUT /me/director-mode`); the answer is the new state, so the frame switches without a reload. */
export function useChooseDirectorMode() {
  const queryClient = useQueryClient()
  return useMutation({
    ...setMyDirectorModeMutation(),
    onSuccess: (mode: DirectorMode) => {
      queryClient.setQueryData(getMyDirectorModeQueryKey(), mode)
    },
  })
}

/** Whether the deepest page shown opts in to the director frame (`staticData.director`). */
export function useRouteOptsIn(): boolean {
  return useMatches({ select: (matches) => Boolean(matches.at(-1)?.staticData.director) })
}

/** Whether the page is shown in the director frame now (the meeting page leaves out the officers' tabs there, D7). */
export const DirectorFrameContext = createContext(false)

export function useInDirectorFrame(): boolean {
  return useContext(DirectorFrameContext)
}

/** The director frame's code: preloaded by `_signedIn` when the mode is on, so the first page has no full frame first. */
export const loadDirectorFrame = () => import('./DirectorFrame')
