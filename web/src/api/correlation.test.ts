import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { getMyAccess } from '@/api/generated/sdk.gen'
import { API_ORIGIN, server } from '@/test/msw'
import { withCorrelationId } from './correlation'

describe('the correlation id on a failed request', () => {
  it('a thrown problem carries the request’s X-Request-Id', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/access`, () =>
        HttpResponse.json(
          { type: 'about:blank', title: 'Internal Server Error', status: 500 },
          { status: 500, headers: { 'X-Request-Id': '0b6e1f2a-3c4d-4e5f-8a9b-0c1d2e3f4a5b' } },
        ),
      ),
    )
    await expect(getMyAccess({ throwOnError: true })).rejects.toMatchObject({
      status: 500,
      correlationId: '0b6e1f2a-3c4d-4e5f-8a9b-0c1d2e3f4a5b',
    })
  })

  it('leaves anything else as it is', () => {
    const response = new Response(null, { headers: { 'X-Request-Id': 'id' } })
    expect(withCorrelationId('text', response)).toBe('text')
    const network = new TypeError('Failed to fetch')
    expect(withCorrelationId(network, undefined)).toBe(network)
    const problem = { status: 404 }
    expect(withCorrelationId(problem, new Response(null))).toBe(problem)
  })
})
