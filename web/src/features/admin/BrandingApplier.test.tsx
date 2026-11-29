import { waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { brandingHandler, server } from '@/test/msw'
import { renderRoute } from '@/test/render'

const brand = (name: string) => document.documentElement.style.getPropertyValue(name)

afterEach(() => {
  document.documentElement.style.removeProperty('--brand-light')
  document.documentElement.style.removeProperty('--brand-dark')
})

describe('BrandingApplier (ADR-0072)', () => {
  it('sets each theme’s colour when its button text keeps 4.5:1', async () => {
    server.use(brandingHandler({ colourLight: '#2f6bc0', colourDark: '#8db2ea' }))
    renderRoute('/login')

    await waitFor(() => {
      expect(brand('--brand-light')).toBe('#2f6bc0')
    })
    expect(brand('--brand-dark')).toBe('#8db2ea')
  })

  it('keeps the neutral primary for a colour below 4.5:1, theme by theme, and still shows the logo', async () => {
    // Light #767676 is 4.35:1 with #fafafa; dark #2f6bc0 is 3.78:1 with #09090b.
    server.use(brandingHandler({ colourLight: '#767676', colourDark: '#2f6bc0', logoVersion: 'v7' }))
    document.documentElement.style.setProperty('--brand-light', '#123456')
    document.documentElement.style.setProperty('--brand-dark', '#abcdef')
    // Stale values from an earlier colour are removed too.
    const { container } = renderRoute('/login')

    await waitFor(() => {
      expect(container.querySelector('img[src="/api/v1/branding/logo?v=v7"]')).not.toBeNull()
    })
    await waitFor(() => {
      expect(brand('--brand-light')).toBe('')
    })
    expect(brand('--brand-dark')).toBe('')
  })

  it('applies the colour that fits and leaves the other theme neutral', async () => {
    server.use(brandingHandler({ colourLight: '#2f6bc0', colourDark: '#2f6bc0' }))
    renderRoute('/login')

    await waitFor(() => {
      expect(brand('--brand-light')).toBe('#2f6bc0')
    })
    expect(brand('--brand-dark')).toBe('')
  })
})
