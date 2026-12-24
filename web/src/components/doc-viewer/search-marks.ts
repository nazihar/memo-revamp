/**
 * The search's words marked on the pages (Phase 5 E03 T6, board B3), with the CSS Custom Highlight API: no element is
 * added to the text layer, only ranges over PDF.js's own spans, painted by `::highlight(book-search)`. Browsers without
 * the API (Firefox before 140, Safari before 17.2) still move to the page; the words are simply not marked.
 *
 * The words are matched as the server's search matches them (E03 T4, `SearchScan`): each character decomposed (NFKD),
 * its combining and enclosing marks dropped (accents, Arabic vowel marks), format characters and the tatweel dropped,
 * upper- then lower-cased, and every run of white space one space. A line break in the text layer counts as a space.
 */

/** The name the stylesheet paints (`doc-viewer.css`). */
export const SEARCH_HIGHLIGHT = 'book-search'

const TATWEEL = 0x0640
const SPACE = /[\s\p{Zs}]/u
const FORMAT = /\p{Cf}/u
const MARKS = /[\p{Mn}\p{Me}]/gu

/** One character (a code point) folded: '' when it is dropped, ' ' for white space. */
function foldChar(ch: string): string {
  const cp = ch.codePointAt(0) ?? 0
  if (cp < 0x80) return SPACE.test(ch) ? ' ' : ch.toLowerCase()
  if (SPACE.test(ch)) return ' '
  if (cp === TATWEEL || FORMAT.test(ch)) return ''
  const bare = ch
    .normalize('NFKD')
    .replace(MARKS, '')
    .replace(/[\s\p{Zs}]/gu, ' ')
  return bare.toUpperCase().toLowerCase()
}

/** [text] folded as the server folds a search, trimmed. */
export function fold(text: string): string {
  let out = ''
  for (const ch of text) {
    const folded = foldChar(ch)
    for (const part of folded) {
      if (part === ' ' && (out === '' || out.endsWith(' '))) continue
      out += part
    }
  }
  return out.trimEnd()
}

/** [text] folded, with where each folded character starts and ends in it (untrimmed, so the places stay true). */
export function foldPlaces(text: string): { text: string; places: { start: number; end: number }[] } {
  let out = ''
  const places: { start: number; end: number }[] = []
  let offset = 0
  for (const ch of text) {
    for (const part of foldChar(ch)) {
      if (part === ' ' && (out === '' || out.endsWith(' '))) continue
      out += part
      places.push({ start: offset, end: offset + ch.length })
    }
    offset += ch.length
  }
  return { text: out, places }
}

/** Where a folded character came from: the text node and its offsets. */
interface Origin {
  node: Text
  start: number
  end: number
}

/** The layer's text folded, with each folded character's origin (a line break is a space of no node's). */
function foldLayer(layer: HTMLElement): { text: string; origins: (Origin | undefined)[] } {
  let text = ''
  const origins: (Origin | undefined)[] = []
  const push = (part: string, origin: Origin | undefined) => {
    if (part === ' ' && (text === '' || text.endsWith(' '))) return
    text += part
    origins.push(origin)
  }
  const walker = layer.ownerDocument.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof HTMLBRElement) {
      push(' ', undefined)
      continue
    }
    if (!(node instanceof Text)) continue
    const value = node.data
    let offset = 0
    for (const ch of value) {
      const origin = { node, start: offset, end: offset + ch.length }
      for (const part of foldChar(ch)) push(part, origin)
      offset += ch.length
    }
  }
  return { text, origins }
}

/** Every place [words] (already folded) are in [layer], as ranges over its text nodes. */
export function rangesIn(layer: HTMLElement, words: string): Range[] {
  if (!words) return []
  const { text, origins } = foldLayer(layer)
  const ranges: Range[] = []
  let from = text.indexOf(words)
  while (from >= 0) {
    const last = from + words.length - 1
    // The first and last characters that came from a node (a match never starts or ends on a line break's space).
    let s = from
    while (s <= last && !origins[s]) s += 1
    let e = last
    while (e >= s && !origins[e]) e -= 1
    const start = origins[s]
    const end = origins[e]
    if (start && end) {
      const range = layer.ownerDocument.createRange()
      range.setStart(start.node, start.start)
      range.setEnd(end.node, end.end)
      ranges.push(range)
    }
    from = text.indexOf(words, from + words.length)
  }
  return ranges
}

/** Whether this browser can mark words (the CSS Custom Highlight API). */
export function canMark(): boolean {
  return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined'
}

/** Marks [ranges] (or clears the marks when there are none). */
export function paintMarks(ranges: Range[]): void {
  if (!canMark()) return
  if (ranges.length) CSS.highlights.set(SEARCH_HIGHLIGHT, new Highlight(...ranges))
  else CSS.highlights.delete(SEARCH_HIGHLIGHT)
}
