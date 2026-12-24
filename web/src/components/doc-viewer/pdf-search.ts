import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { BookSearchResponse } from '@/api/generated/types.gen'
import { fold, foldPlaces } from './search-marks'

/** What a search found: the shape of the server's search of a board book, so one panel shows both. */
export type Found = BookSearchResponse

/** The most results listed, as the server's search of a board book. */
export const MAX_HITS = 100
/** How much of the page's words is shown on each side of a result. */
const AROUND = 40

/** Every place [words] are in [text], in order, with the words around each. */
export function hitsIn(text: string, words: string): { before: string; match: string; after: string }[] {
  const wanted = fold(words)
  if (!wanted) return []
  const { text: folded, places } = foldPlaces(text)
  const hits: { before: string; match: string; after: string }[] = []
  for (let from = folded.indexOf(wanted); from >= 0; from = folded.indexOf(wanted, from + wanted.length)) {
    const start = places[from]?.start ?? 0
    const end = places[from + wanted.length - 1]?.end ?? start
    hits.push({
      before: text.slice(Math.max(0, start - AROUND), start),
      match: text.slice(start, end),
      after: text.slice(end, end + AROUND),
    })
  }
  return hits
}

/**
 * Looks for [words] in the PDF's own text, page by page, matched as the words are marked on the pages (`search-marks`):
 * a memo's document has no search on the server, and its words are already here. Stops at [MAX_HITS].
 */
export async function findInPdf(pdf: PDFDocumentProxy, words: string): Promise<Found> {
  const hits: NonNullable<Found['hits']> = []
  for (let page = 1; page <= pdf.numPages; page += 1) {
    const content = await (await pdf.getPage(page)).getTextContent()
    // As the text layer has it: a line's end counts as a space.
    const text = content.items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('')
    for (const hit of hitsIn(text, words)) {
      if (hits.length === MAX_HITS) return { hits, total: hits.length, truncated: true }
      hits.push({ page, ...hit })
    }
  }
  return { hits, total: hits.length, truncated: false }
}
