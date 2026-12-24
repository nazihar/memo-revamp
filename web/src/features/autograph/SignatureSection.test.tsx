import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { MySignature } from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { SignatureSection } from './SignatureSection'

const show = () =>
  renderWithProviders(
    <ToastProvider>
      <SignatureSection />
    </ToastProvider>,
  )

describe('My security’s signature (ADR-0084, the "Saving your signature" board)', () => {
  it('says none is added yet, and asks for one before saving', async () => {
    const user = userEvent.setup()
    server.use(sessionHandler(signedInSession()))
    show()
    const card = await screen.findByRole('region', { name: 'Your signature' })
    expect(await within(card).findByText(/^Not added yet\. Some memo types need one/)).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Add your signature' }))

    const dialog = await screen.findByRole('dialog', { name: 'Your signature' })
    expect(within(dialog).getByRole('img', { name: /^Space to sign in/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Clear' })).toBeDisabled()
    expect(dialog).toHaveTextContent('Only you can add or use it.')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Draw your signature, or upload a picture of it.',
    )

    await user.click(within(dialog).getByRole('tab', { name: 'Upload a picture' }))
    // The words about the way they left are gone with it.
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText('Choose a picture')).toHaveAccessibleDescription(/dark ink on white paper/)
    await user.upload(
      within(dialog).getByLabelText('Choose a picture'),
      new File(['not a picture'], 'signature.png', { type: 'image/png' }),
    )
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This file is not a picture that can be read.')
    await expectNoA11yViolations(document.body)
  })

  it('shows the saved one, and removes it after asking', async () => {
    const user = userEvent.setup()
    let mine: MySignature = { id: 's1', name: 'Nadia Karim', addedAt: '2026-12-24T10:00:00Z' }
    let removed = 0
    server.use(
      http.get(`${API_ORIGIN}/api/v1/me/signature`, () => HttpResponse.json(mine)),
      http.delete(`${API_ORIGIN}/api/v1/me/signature`, () => {
        removed++
        mine = { name: 'Nadia Karim' }
        return new HttpResponse(null, { status: 204 })
      }),
    )
    show()
    const card = await screen.findByRole('region', { name: 'Your signature' })
    expect(await within(card).findByRole('img', { name: 'Signature of Nadia Karim' })).toHaveAttribute(
      'src',
      '/api/v1/me/signature/picture?v=s1',
    )
    expect(card).toHaveTextContent('Added on 24 Dec 2026. Documents already signed keep the signature')
    expect(within(card).getByRole('button', { name: 'Change' })).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Remove' }))
    const ask = await screen.findByRole('alertdialog', { name: 'Remove your signature?' })
    expect(removed).toBe(0)
    await user.click(within(ask).getByRole('button', { name: 'Remove' }))
    await waitFor(() => {
      expect(removed).toBe(1)
    })
    expect(await within(card).findByRole('button', { name: 'Add your signature' })).toBeInTheDocument()
  })
})
