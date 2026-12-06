import { describe, expect, it } from 'vitest'
import { day, instant, lastSevenDays, period, periodProblem } from './audit-period'

describe('audit period (redesign E08 decision 9, moved from the organisation Audit)', () => {
  it('reads a picker day as the start of that local day, and the To day as its whole day', () => {
    expect(instant('2026-12-05')).toBe(new Date(2026, 11, 5).toISOString())
    expect(instant('2026-12-05', true)).toBe(new Date(2026, 11, 6).toISOString())
    expect(instant('5 Dec')).toBeUndefined()
    expect(instant('')).toBeUndefined()
  })

  it('writes a day in local time and opens on the last seven days', () => {
    expect(day(new Date(2026, 11, 5, 23, 30))).toBe('2026-12-05')
    expect(lastSevenDays(new Date(2026, 11, 8, 10, 0))).toEqual({ from: '2026-12-01', to: '2026-12-08' })
  })

  it('fills an empty To with today and an empty From with the week before To', () => {
    expect(period('', '2026-12-08')).toEqual({ from: '2026-12-02', to: '2026-12-08' })
    expect(period('2026-11-01', '2026-12-08')).toEqual({ from: '2026-11-01', to: '2026-12-08' })
    expect(period('', '').to).toBe(day(new Date()))
  })

  it('refuses a From after To and more than a year, as the server does', () => {
    expect(periodProblem('2026-12-09', '2026-12-08')).toBe('afterTo')
    expect(periodProblem('2026-12-08', '2026-12-08')).toBeUndefined()
    expect(periodProblem('2025-12-08', '2026-12-08')).toBeUndefined()
    expect(periodProblem('2025-12-01', '2026-12-08')).toBe('tooLong')
    expect(periodProblem('', '2026-12-08')).toBeUndefined()
  })
})
