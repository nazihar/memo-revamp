import { describe, expect, it } from 'vitest'
import { BRAND_CHECKS, brandFitsPrimary, contrast, PRIMARY_TEXT } from './contrast'

describe('brand colour on the primary (ADR-0072)', () => {
  it('applies a light colour at 4.5:1 or more with the light primary text', () => {
    expect(contrast('#2f6bc0', '#fafafa')).toBeGreaterThanOrEqual(4.5)
    expect(brandFitsPrimary('#2f6bc0', 'light')).toBe(true)
  })

  it('keeps the neutral light primary below 4.5:1, even for a colour the old check against white allowed', () => {
    // #767676 is 4.54:1 on white but 4.35:1 on #fafafa.
    expect(contrast('#767676', '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(brandFitsPrimary('#767676', 'light')).toBe(false)
  })

  it('applies a dark colour at 4.5:1 or more with the dark primary text', () => {
    expect(brandFitsPrimary('#8db2ea', 'dark')).toBe(true)
  })

  it('keeps the neutral dark primary below 4.5:1', () => {
    expect(contrast('#2f6bc0', '#09090b')).toBeLessThan(4.5)
    expect(brandFitsPrimary('#2f6bc0', 'dark')).toBe(false)
  })

  it('refuses anything that is not #rrggbb', () => {
    expect(brandFitsPrimary('red', 'light')).toBe(false)
    expect(brandFitsPrimary('#fff', 'dark')).toBe(false)
  })
})

describe('the Branding page checks (ADR-0072; Branding.kt checks the same)', () => {
  const failing = (colour: string, theme: 'light' | 'dark') =>
    BRAND_CHECKS[theme].filter((c) => contrast(colour, c.against) < c.minimum).map((c) => c.use)

  it('checks against the button text, the page and the card of each theme (tokens.css)', () => {
    expect(BRAND_CHECKS.light.map((c) => [c.against, c.minimum])).toEqual([
      [PRIMARY_TEXT.light, 4.5],
      ['#ffffff', 4.5],
      ['#ffffff', 3],
    ])
    expect(BRAND_CHECKS.dark.map((c) => [c.against, c.minimum])).toEqual([
      [PRIMARY_TEXT.dark, 4.5],
      ['#09090b', 4.5],
      ['#121214', 3],
    ])
  })

  it('passes the default examples and fails what the server refuses', () => {
    expect(failing('#1f4e8c', 'light')).toEqual([])
    expect(failing('#8db2ea', 'dark')).toEqual([])
    // Passed the old Ledger checks (#ffffff 4.5:1, #f6f7f9 3:1); 4.35:1 on the button text.
    expect(failing('#767676', 'light')).toEqual(['button'])
    expect(failing('#5b9bd5', 'light')).toEqual(['button', 'page', 'panel'])
    // 4.38:1 on the dark page and its button text, 4.12:1 on the dark card.
    expect(failing('#767676', 'dark')).toEqual(['button', 'page'])
  })
})
