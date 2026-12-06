import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadText } from './download-text'

describe('downloadText (redesign E06 T1)', () => {
  // jsdom has no object URLs: stand-ins the spies below replace.
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', { value: () => '', configurable: true, writable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: () => undefined, configurable: true, writable: true })
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('clicks a download link to a text Blob and revokes its URL at once, leaving nothing in the page', async () => {
    let blob: Blob | undefined
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blob = b as Blob
      return 'blob:memo/1'
    })
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const clicked: HTMLAnchorElement[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this)
    })

    downloadText('memo-recovery-codes.txt', 'AAAAA-BBBBB\nCCCCC-DDDDD\n')

    expect(create).toHaveBeenCalledTimes(1)
    expect(blob?.type).toBe('text/plain;charset=utf-8')
    expect(await blob?.text()).toBe('AAAAA-BBBBB\nCCCCC-DDDDD\n')
    expect(clicked).toHaveLength(1)
    expect(clicked[0]?.download).toBe('memo-recovery-codes.txt')
    expect(clicked[0]?.href).toBe('blob:memo/1')
    expect(revoke).toHaveBeenCalledWith('blob:memo/1')
    expect(document.querySelector('a[download]')).toBeNull()
  })

  it('revokes the URL even when the click throws', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:memo/2')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => {
      downloadText('codes.txt', 'x')
    }).toThrow('blocked')
    expect(revoke).toHaveBeenCalledWith('blob:memo/2')
  })
})
