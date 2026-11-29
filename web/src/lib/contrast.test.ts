import { describe, expect, it } from 'vitest'
import { brandFitsPrimary, contrast } from './contrast'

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
