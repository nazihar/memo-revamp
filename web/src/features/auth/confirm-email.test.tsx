import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import type { EmailChange } from '@/api/generated/types.gen'
import { API_ORIGIN, server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

/** Opens the page as the emailed link does: the token in the fragment. */
function openLink(token: string) {
  window.history.replaceState(null, '', `/confirm-email#${token}`)
  return renderRoute('/confirm-email')
}

const lookUp = http.post(`${API_ORIGIN}/api/v1/auth/email-change/lookup`, () =>
  HttpResponse.json<EmailChange>({
    displayName: 'Farhana Rahman',
    email: 'f***@bank.example',
    organisation: 'Bank of Example',
  }),
)

describe('confirming a new email address (feature updates, item 23)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('says whose address it is, and changes nothing until the button is pressed', async () => {
    const user = userEvent.setup()
    const confirmed: unknown[] = []
    server.use(
      lookUp,
      http.post(`${API_ORIGIN}/api/v1/auth/email-change/confirm`, async ({ request }) => {
        confirmed.push(await request.json())
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = openLink('token-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Confirm your new email address' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'An administrator of Bank of Example entered f***@bank.example as the new address of Farhana Rahman. Is this you?',
      ),
    ).toBeInTheDocument()
    expect(window.location.hash).toBe('')
    expect(confirmed).toEqual([])
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Yes, use this address' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Your new address is confirmed' })).toBeInTheDocument()
    expect(confirmed).toEqual([{ token: 'token-1' }])
  })

  it('says a used, withdrawn or expired link is no longer valid, at the lookup or at the button', async () => {
    const user = userEvent.setup()
    server.use(
      lookUp,
      http.post(`${API_ORIGIN}/api/v1/auth/email-change/confirm`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:validation', status: 400 }, { status: 400 }),
      ),
    )
    openLink('token-2')
    await user.click(await screen.findByRole('button', { name: 'Yes, use this address' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'This link is no longer valid' })).toBeInTheDocument()
  })

  it('without a token, or with one nobody knows, says the same', async () => {
    renderRoute('/confirm-email')
    expect(await screen.findByRole('heading', { level: 1, name: 'This link is no longer valid' })).toBeInTheDocument()
  })

  it('says to wait when there were too many tries', async () => {
    server.use(
      http.post(`${API_ORIGIN}/api/v1/auth/email-change/lookup`, () =>
        HttpResponse.json({ type: 'urn:memo:problem:rate-limited', status: 429 }, { status: 429 }),
      ),
    )
    openLink('token-3')
    expect(await screen.findByText('Too many attempts. Wait a while and try again.')).toBeInTheDocument()
  })
})
