import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { media } from '@/test/setup'
import { CommitteeRoomSection } from './CommitteeRoomSection'

describe('The gallery’s Committee room (redesign E09 T1)', () => {
  it('reads at the room size, says the quorum in words and passes axe', async () => {
    const { container } = renderWithProviders(<CommitteeRoomSection />)
    const room = screen.getByRole('region', { name: 'Committee room' })
    expect(within(room).getByText(/^The committee is asked/)).toHaveClass('text-room')
    expect(within(room).getByText('Quorate — 5 of 7 present, 4 needed.')).toHaveClass('text-room')
    expect(within(room).getByRole('button', { name: 'Triage P-2026-014' })).toHaveTextContent(/^Triage$/)
    expect(within(room).getByRole('table', { name: 'Committees' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('on a phone lists the committees as cards with two lines each', async () => {
    media.phone = true
    const { container } = renderWithProviders(<CommitteeRoomSection />)
    const card = within(screen.getByRole('list', { name: 'Committees' })).getAllByRole('listitem')[0]!
    expect(card.querySelector('[data-phone-line="1"]')?.textContent).toBe('ALCOManagement')
    expect(card.querySelector('[data-phone-line="2"]')?.textContent).toBe('Chair: Amina Rahman9 members')
    await expectNoA11yViolations(container)
  })
})
