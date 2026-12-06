import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { CopyDownloadSection } from './CopyDownloadSection'

describe('The gallery’s Copy and download (redesign E06 T1)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('copies the codes and the key, downloads the codes as text, and passes axe', async () => {
    const user = userEvent.setup()
    Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:memo/codes', configurable: true })
    const revoke = vi.fn()
    Object.defineProperty(URL, 'revokeObjectURL', { value: revoke, configurable: true })
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const { container } = renderWithProviders(<CopyDownloadSection />)
    const section = screen.getByRole('region', { name: 'Copy and download' })
    const codes = within(section).getByRole('list', { name: 'Recovery codes' })
    expect(within(codes).getAllByRole('listitem')).toHaveLength(10)

    await user.click(within(section).getByRole('button', { name: 'Copy all' }))
    expect((await navigator.clipboard.readText()).split('\n')).toHaveLength(10)
    await waitFor(() => {
      expect(within(section).getAllByRole('status')[0]).toHaveTextContent('Copied.')
    })

    await user.click(within(section).getByRole('button', { name: 'Copy the key' }))
    expect(await navigator.clipboard.readText()).toBe('JBSWY3DPEHPK3PXP')

    await user.click(within(section).getByRole('button', { name: 'Download as text' }))
    expect(clicked).toHaveBeenCalledTimes(1)
    expect(revoke).toHaveBeenCalledWith('blob:memo/codes')

    await expectNoA11yViolations(container)
  })
})
