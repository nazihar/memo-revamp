import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { LeftMeetingResponse } from '@/api/generated/types.gen'
import { ToastProvider } from '@/components/ui/toast'
import { API_ORIGIN, csrfHandler, server } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import LeftMeetings from './LeftMeetings'

/** "Meetings without an organiser" on the page of someone whose account is closed (ADR-0085; memo-meeting board 7). */

const LIST = `${API_ORIGIN}/api/v1/admin/users/u1/left-meetings`
const meeting: LeftMeetingResponse = {
  meetingId: 'm1',
  startsAt: '2027-01-04T05:00:00Z',
  endsAt: '2027-01-04T06:00:00Z',
  timeZone: 'Asia/Dhaka',
  version: 3,
  people: [
    { userId: 'u7', name: 'Nasrin Akter', possible: true },
    { userId: 'u8', name: 'Imran Hossain', possible: false },
  ],
}

describe('meetings without an organiser', () => {
  it('shows the date and the people only, and passes the meeting on with If-Match', async () => {
    const user = userEvent.setup()
    const sent: unknown[] = []
    let left = [meeting]
    server.use(
      csrfHandler(),
      http.get(LIST, () => HttpResponse.json(left)),
      http.post(`${LIST}/m1/pass-on`, async ({ request }) => {
        sent.push([request.headers.get('If-Match'), await request.json()])
        left = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { container } = renderWithProviders(
      <ToastProvider>
        <LeftMeetings userId="u1" name="Omar Haddad" />
      </ToastProvider>,
    )

    const card = await screen.findByRole('region', { name: 'Meetings without an organiser (1)' })
    expect(await within(card).findByText('Nasrin Akter and Imran Hossain')).toBeInTheDocument()
    expect(card).toHaveTextContent('Mon, 4 Jan 2027')
    await expectNoA11yViolations(container)

    await user.click(within(card).getByRole('button', { name: /^Pass it on: the meeting on Mon, 4 Jan 2027/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Pass the meeting on' })
    await user.click(within(dialog).getByRole('combobox', { name: /^New organiser/ }))
    expect(await screen.findByRole('option', { name: /Imran Hossain/ })).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('option', { name: /Nasrin Akter/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Pass it on' }))
    expect(await screen.findByText('The meeting is passed on. The new organiser is told.')).toBeInTheDocument()
    expect(sent).toEqual([['"3"', { userId: 'u7' }]])
    expect(screen.queryByRole('region', { name: /^Meetings without an organiser/ })).toBeNull()
  }, 20_000)

  it('keeps a refusal on the screen when the organiser can run the meeting again', async () => {
    const user = userEvent.setup()
    let left = [meeting]
    server.use(
      csrfHandler(),
      http.get(LIST, () => HttpResponse.json(left)),
      http.post(`${LIST}/m1/pass-on`, () => {
        left = []
        return HttpResponse.json(
          { type: 'about:blank', title: 'Not Found', status: 404 },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }),
    )
    renderWithProviders(
      <ToastProvider>
        <LeftMeetings userId="u1" name="Omar Haddad" />
      </ToastProvider>,
    )
    await user.click(await screen.findByRole('button', { name: /^Pass it on: the meeting on/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Pass the meeting on' })
    await user.click(within(dialog).getByRole('combobox', { name: /^New organiser/ }))
    await user.click(await screen.findByRole('option', { name: /Nasrin Akter/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Pass it on' }))
    expect(await within(dialog).findByText(/^The meeting changed meanwhile\./)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await expect.poll(() => screen.queryByRole('region')).toBeNull()
  }, 20_000)

  it('shows nothing when there is none', async () => {
    let asked = 0
    server.use(
      http.get(LIST, () => {
        asked += 1
        return HttpResponse.json([])
      }),
    )
    renderWithProviders(<LeftMeetings userId="u1" name="Omar Haddad" />)
    await expect.poll(() => asked).toBe(1)
    await expect.poll(() => screen.queryByRole('region')).toBeNull()
  })
})
