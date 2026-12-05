import { describe, expect, it } from 'vitest'
import { timeZoneIds, timeZoneLabel, timeZoneOptions } from './time-zones'

describe('time zones', () => {
  it('lists the current IANA names in name order, with UTC', () => {
    const ids = timeZoneIds()
    expect(ids).toContain('UTC')
    expect(ids).toContain('Asia/Kolkata')
    expect(ids).not.toContain('Asia/Calcutta')
    expect(ids).toEqual([...ids].sort((a, b) => a.localeCompare(b, 'en')))
  })

  it('labels a zone with its offset from GMT at a given moment', () => {
    const winter = new Date('2026-01-15T12:00:00Z')
    const summer = new Date('2026-07-15T12:00:00Z')
    expect(timeZoneLabel('Asia/Dhaka', winter)).toBe('Asia/Dhaka (GMT+6)')
    expect(timeZoneLabel('Asia/Kolkata', winter)).toBe('Asia/Kolkata (GMT+5:30)')
    expect(timeZoneLabel('Europe/London', winter)).toBe('Europe/London (GMT)')
    expect(timeZoneLabel('Europe/London', summer)).toBe('Europe/London (GMT+1)')
    expect(timeZoneLabel('America/New_York', winter)).toBe('America/New_York (GMT−5)')
    expect(timeZoneLabel('Mars/Olympus')).toBe('Mars/Olympus')
  })

  it('keeps a saved zone the browser does not list', () => {
    const options = timeZoneOptions('Mars/Olympus')
    expect(options[0]).toEqual({ value: 'Mars/Olympus', label: 'Mars/Olympus' })
    expect(options.find((o) => o.value === 'Asia/Dhaka')?.label).toMatch(/^Asia\/Dhaka \(GMT\+6\)$/)
  })
})
