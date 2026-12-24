import type { PDFDocumentProxy } from 'pdfjs-dist'
import { describe, expect, it } from 'vitest'
import { findInPdf, hitsIn, MAX_HITS } from './pdf-search'

/** A PDF whose pages hold these lines. */
function pdfOf(...pages: string[][]): PDFDocumentProxy {
  return {
    numPages: pages.length,
    getPage: (n: number) =>
      Promise.resolve({
        getTextContent: () => Promise.resolve({ items: (pages[n - 1] ?? []).map((str) => ({ str, hasEOL: true })) }),
      }),
  } as unknown as PDFDocumentProxy
}

describe('searching a memo’s document in the browser (feature updates, item 2)', () => {
  it('finds words whatever their case and accents, with the words around them as written', () => {
    expect(hitsIn('The Société Générale guarantee covers 104 %', 'societe generale')).toEqual([
      { before: 'The ', match: 'Société Générale', after: ' guarantee covers 104 %' },
    ])
  })

  it('finds words that run over a line’s end, and Arabic without its vowel marks', async () => {
    const found = await findInPdf(pdfOf(['Security cover is', '104% on the values'], ['قَرض لأجل']), 'cover is 104%')
    expect(found.hits).toEqual([{ page: 1, before: 'Security ', match: 'cover is\n104%', after: ' on the values\n' }])
    expect((await findInPdf(pdfOf(['x'], ['قَرض لأجل']), 'قرض')).hits?.map((h) => h.page)).toEqual([2])
  })

  it('stops at the most results listed and says there may be more', async () => {
    const found = await findInPdf(pdfOf(['loan '.repeat(MAX_HITS)], ['loan']), 'loan')
    expect(found.hits).toHaveLength(MAX_HITS)
    expect(found.truncated).toBe(true)
  })

  it('finds nothing for words that are not there, or that fold to nothing', () => {
    expect(hitsIn('Term loan', 'lease')).toEqual([])
    expect(hitsIn('Term loan', '\u064b\u064c')).toEqual([])
  })
})
