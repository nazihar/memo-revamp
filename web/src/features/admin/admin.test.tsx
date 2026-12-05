import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { API_ORIGIN, server } from '@/test/msw'
import { renderRoute } from '@/test/render'

describe('suspended organisation', () => {
  it('shows a full-page notice instead of the app', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/v1/auth/session`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:tenant-suspended', status: 403, detail: 'This organisation is suspended.' },
          { status: 403 },
        ),
      ),
    )
    renderRoute('/')

    expect(await screen.findByRole('heading', { name: 'This organisation is suspended' })).toBeInTheDocument()
  })
})
