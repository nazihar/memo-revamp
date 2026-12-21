import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import * as generated from '@/api/generated/@tanstack/react-query.gen'
import { clearSessionEnded, useSessionEnded } from '@/components/shell/signed-out'
import { API_ORIGIN, server } from '@/test/msw'
import { LIVE_QUERY_IDS } from './hints'
import { LiveContext, LiveStore, useLive, useLiveInterval, useLiveMeeting } from './live'
import { LiveProvider } from './LiveProvider'

afterEach(() => {
  clearSessionEnded()
})

function withStore(store: LiveStore) {
  return ({ children }: { children: ReactNode }) => <LiveContext value={store}>{children}</LiveContext>
}

describe('useLiveInterval', () => {
  it('keeps the old interval outside the frame (no live client)', () => {
    const { result } = renderHook(() => useLiveInterval(15_000))
    expect(result.current).toBe(15_000)
  })

  it('stops polling only while live, and for a meeting only once the stream holds its topic', () => {
    const store = new LiveStore()
    const { result } = renderHook(
      () => [useLiveInterval(60_000), useLiveInterval(15_000, 'm1'), useLiveInterval(5_000, 'm2')],
      { wrapper: withStore(store) },
    )
    expect(result.current).toEqual([60_000, 15_000, 5_000])
    for (const state of ['connecting', 'polling', 'idle', 'off'] as const) {
      act(() => {
        store.publish({ state, topics: [] })
      })
      expect(result.current).toEqual([60_000, 15_000, 5_000])
    }
    act(() => {
      store.publish({ state: 'live', topics: ['user'] })
    })
    expect(result.current).toEqual([false, 15_000, 5_000])
    act(() => {
      store.publish({ state: 'live', topics: ['user', 'meeting'], meetingId: 'm1' })
    })
    expect(result.current).toEqual([false, false, 5_000])
  })
})

describe('useLiveMeeting', () => {
  it('asks for the meeting while mounted, the last one entered first', () => {
    const store = new LiveStore()
    const first = renderHook(
      () => {
        useLiveMeeting('m1')
      },
      { wrapper: withStore(store) },
    )
    expect(store.meeting).toBe('m1')
    const second = renderHook(
      () => {
        useLiveMeeting('m2')
      },
      { wrapper: withStore(store) },
    )
    expect(store.meeting).toBe('m2')
    second.unmount()
    expect(store.meeting).toBe('m1')
    first.unmount()
    expect(store.meeting).toBeUndefined()
  })
})

describe('the query ids hints name', () => {
  it('are operations of the generated client', () => {
    const exported = new Set(Object.keys(generated))
    for (const id of LIVE_QUERY_IDS) expect(exported, id).toContain(`${id}QueryKey`)
  })
})

function State() {
  const live = useLive()
  const ended = useSessionEnded()
  return (
    <p>
      {live.state}
      {ended ? ' ended' : ''}
    </p>
  )
}

function renderProvider(userId: string | undefined) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <LiveProvider userId={userId}>
        <State />
      </LiveProvider>
    </QueryClientProvider>,
  )
}

describe('LiveProvider', () => {
  it('opens nothing while signed out', async () => {
    let asked = 0
    server.use(
      http.get(`${API_ORIGIN}/api/v1/live`, () => {
        asked++
        return new HttpResponse(null, { status: 404 })
      }),
    )
    renderProvider(undefined)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.getByText('off')).toBeInTheDocument()
    expect(asked).toBe(0)
  })

  it('polls, as before, where live updates are switched off (404)', async () => {
    renderProvider('u1')
    expect(await screen.findByText('polling')).toBeInTheDocument()
  })

  it('shows "You were signed out" when the stream is refused with session-ended', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/v1/live`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:session-ended', status: 401, reason: 'SESSION_ENDED' },
          { status: 401 },
        ),
      ),
    )
    renderProvider('u1')
    await waitFor(() => {
      expect(screen.getByText('off ended')).toBeInTheDocument()
    })
  })
})
