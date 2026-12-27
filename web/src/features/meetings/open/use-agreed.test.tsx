import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { IntlProvider } from 'react-intl'
import { expect, it } from 'vitest'
import { getMeetingAgreedQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import type { AgreedResponse } from '@/api/generated/types.gen'
import { API_ORIGIN, csrfHandler, server } from '@/test/msw'
import { useAgreed, useWriteAgreed } from './use-agreed'

const agreed = (version: number, showOnMemo: boolean): AgreedResponse => ({
  meetingId: 'm1',
  canWrite: true,
  items: [
    {
      itemId: 'i1',
      text: 'Move in March.',
      author: { id: 'u5', name: 'Farhana Rahman' },
      writtenAt: '2027-01-04T05:20:00Z',
      showOnMemo,
      version,
      earlier: [],
    },
  ],
})

it('keeps what was just saved when a reload that began before it answers late', async () => {
  let reads = 0
  let answer: () => void = () => undefined
  const late = new Promise<void>((resolve) => {
    answer = resolve
  })
  server.use(
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/meetings/m1/agreed`, async () => {
      reads += 1
      if (reads > 1) await late
      return HttpResponse.json(agreed(1, false))
    }),
    http.put(`${API_ORIGIN}/api/v1/meetings/m1/items/i1/agreed`, () => HttpResponse.json(agreed(2, true))),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en">{children}</IntlProvider>
    </QueryClientProvider>
  )
  const { result } = renderHook(() => ({ read: useAgreed('m1', true), write: useWriteAgreed('m1') }), { wrapper })
  await waitFor(() => {
    expect(result.current.read.isSuccess).toBe(true)
  })

  // The live hint of the save before it asks for a reload.
  const reload = queryClient.invalidateQueries({ queryKey: getMeetingAgreedQueryKey({ path: { meetingId: 'm1' } }) })
  await waitFor(() => {
    expect(reads).toBe(2)
  })
  expect(await result.current.write('i1', { showOnMemo: true })).toBeUndefined()
  answer()
  await reload
  await waitFor(() => {
    expect(queryClient.isFetching()).toBe(0)
  })
  expect(result.current.read.byItem.get('i1')).toMatchObject({ showOnMemo: true, version: 2 })
})
