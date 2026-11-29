import { describe, expect, it } from 'vitest'
import { dateOfIsoDay, formatIsoDay, isIsoDay, parseTypedDay } from './day'

describe('days', () => {
  it('writes a day day-first in English and with the Arabic month name in Arabic', () => {
    expect(formatIsoDay('en', '2026-11-28')).toBe('28 Nov 2026')
    expect(formatIsoDay('en-US', '2026-01-05')).toBe('5 Jan 2026')
    expect(formatIsoDay('ar', '2026-11-28')).toMatch(/نوفمبر/)
  })

  it('reads typed days, day first', () => {
    expect(parseTypedDay('28/11/2026', 'en')).toBe('2026-11-28')
    expect(parseTypedDay(' 3-4-2027 ', 'en')).toBe('2027-04-03')
    expect(parseTypedDay('3.4.2027', 'en')).toBe('2027-04-03')
    expect(parseTypedDay('2026-11-28', 'en')).toBe('2026-11-28')
    expect(parseTypedDay('28 Nov 2026', 'en')).toBe('2026-11-28')
    expect(parseTypedDay('28 november, 2026', 'en')).toBe('2026-11-28')
    expect(parseTypedDay('٢٨/١١/٢٠٢٦', 'ar')).toBe('2026-11-28')
    expect(parseTypedDay(formatIsoDay('ar', '2026-11-28'), 'ar')).toBe('2026-11-28')
  })

  it('refuses what is not a day', () => {
    for (const text of ['', '31/02/2026', '29/02/2027', '13/13/2026', '28 Foo 2026', 'tomorrow', '28/11/26']) {
      expect(parseTypedDay(text, 'en')).toBeNull()
    }
    expect(parseTypedDay('29/02/2028', 'en')).toBe('2028-02-29')
  })

  it('checks and converts ISO days', () => {
    expect(isIsoDay('2026-11-28')).toBe(true)
    expect(isIsoDay('2026-02-30')).toBe(false)
    expect(isIsoDay('28/11/2026')).toBe(false)
    expect(dateOfIsoDay('2026-11-28')?.getDate()).toBe(28)
    expect(dateOfIsoDay('nope')).toBeUndefined()
  })
})
