import { describe, expect, it } from 'vitest'
import { daysBetween, dueTone } from './due'

const now = new Date(2026, 10, 27, 10, 0) // a Friday
const at = (day: number, hour = 17) => new Date(2026, 10, day, hour).toISOString()

describe('dueTone', () => {
  it('is red once overdue, also on the day itself', () => {
    expect(dueTone(at(26), null, now)).toBe('overdue')
    expect(dueTone(at(27, 9), null, now)).toBe('overdue')
  })

  it('is amber today and tomorrow, and neutral later, when the server does not say what is soon', () => {
    expect(dueTone(at(27), undefined, now)).toBe('warn')
    expect(dueTone(at(28), null, now)).toBe('warn')
    expect(dueTone(at(29), null, now)).toBe('neutral')
  })

  it('follows the server’s end of the next working day over a weekend', () => {
    expect(dueTone(at(30), new Date(2026, 11, 1).toISOString(), now)).toBe('warn')
    expect(dueTone(at(28), new Date(2026, 10, 28).toISOString(), now)).toBe('neutral')
  })
})

describe('daysBetween', () => {
  it('counts calendar days, not 24 hours', () => {
    expect(daysBetween(new Date(2026, 10, 27, 23, 59), new Date(2026, 10, 28, 0, 1))).toBe(1)
    expect(daysBetween(new Date(2026, 10, 28, 1), new Date(2026, 10, 27, 23))).toBe(-1)
  })
})
