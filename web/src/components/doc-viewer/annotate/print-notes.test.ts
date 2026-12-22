import { afterEach, describe, expect, it, vi } from 'vitest'
import { drawMarks, notesPage, notesPrint, type Picture } from './print-notes'
import { PRIVATE, type Mark } from './use-annotations'

/**
 * Print with my notes, the composition (Phase 5 E04 T6, board A6, design §4): which marks a print carries and how they
 * are numbered, what is drawn into a page's image (highlights multiplied under the words, drawings in their ink, each
 * note's number in a circle), and the last page, "My notes", built as text only. The canvas is a recording fake (jsdom
 * has none).
 */

const mark = (over: Partial<Mark> & Pick<Mark, 'id' | 'type' | 'page'>): Mark => ({
  colour: 'YELLOW',
  shared: false,
  audience: PRIVATE,
  ...over,
})

const MARKS: Mark[] = [
  mark({ id: 'a3', type: 'NOTE', page: 14, colour: 'GREEN', point: [9000, 500], text: 'Check the limit.' }),
  mark({
    id: 'a1',
    type: 'HIGHLIGHT',
    page: 14,
    rects: [[1000, 2000, 3000, 200]],
    quote: 'Security cover: 104%',
    text: 'Ask when the valuation was done.',
  }),
  mark({ id: 'a2', type: 'HIGHLIGHT', page: 14, rects: [[1000, 3000, 2000, 200]], quote: 'No note on this one' }),
  mark({
    id: 'a4',
    type: 'INK',
    page: 15,
    colour: 'BLUE',
    strokes: [{ width: 30, points: [0, 0, 5000, 5000, 10000, 0] }],
  }),
  mark({ id: 'a5', type: 'NOTE', page: 30, text: 'Outside the print.' }),
]

describe('notesPrint', () => {
  it('takes the marks on the pages printed, by page, and numbers those with words in page order', () => {
    const plan = notesPrint(MARKS, 12, 20)
    expect([...plan.byPage.keys()]).toEqual([14, 15])
    expect(plan.byPage.get(14)?.map((m) => m.id)).toEqual(['a1', 'a2', 'a3'])
    expect(Object.fromEntries(plan.numbers)).toEqual({ a1: 1, a3: 2 })
    expect(plan.lines).toEqual([
      { n: 1, page: 14, text: 'Ask when the valuation was done.', quote: 'Security cover: 104%' },
      { n: 2, page: 14, text: 'Check the limit.', quote: undefined },
    ])
  })

  it('has nothing for pages without marks', () => {
    const plan = notesPrint(MARKS, 1, 10)
    expect(plan.byPage.size).toBe(0)
    expect(plan.lines).toEqual([])
  })
})

/** A canvas context that notes what was drawn. */
function recordingContext() {
  const calls: unknown[][] = []
  const at =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args])
    }
  const state: Record<string, unknown> = {}
  const ctx = new Proxy(state, {
    get: (target, key: string) => {
      if (key in target) return target[key]
      return at(key)
    },
    set: (target, key: string, value: unknown) => {
      target[key] = value
      calls.push([`set ${key}`, value])
      return true
    },
  })
  return { ctx, calls }
}

const picture: Picture = { width: 1000, height: 1414, source: {} as CanvasImageSource }

describe('drawMarks', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('draws the highlights multiplied under the words, the drawings in their ink and the notes’ numbers', async () => {
    const { ctx, calls } = recordingContext()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,BBBB')
    const plan = notesPrint(MARKS, 14, 15)
    const url = await drawMarks('data:image/jpeg;base64,AAAA', plan.byPage.get(14) ?? [], plan.numbers, () =>
      Promise.resolve(picture),
    )
    expect(url).toBe('data:image/jpeg;base64,BBBB')
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.85)
    const names = calls.map((c) => c[0])
    // The page first, then the highlights in multiply, back to normal for the rest.
    expect(calls[0]).toEqual(['drawImage', picture.source, 0, 0, 1000, 1414])
    const multiply = names.indexOf('set globalCompositeOperation')
    expect(calls[multiply]).toEqual(['set globalCompositeOperation', 'multiply'])
    const rects = calls.filter((c) => c[0] === 'fillRect')
    expect(rects).toEqual([
      ['fillRect', 100, 282.8, 300, 28.28],
      ['fillRect', 100, 424.2, 200, 28.28],
    ])
    expect(names.lastIndexOf('fillRect')).toBeLessThan(names.lastIndexOf('set globalCompositeOperation'))
    // Two numbers, in circles, by the highlight's first line and the note's point.
    expect(calls.filter((c) => c[0] === 'fillText')).toEqual([
      ['fillText', '1', 100, 282.8],
      ['fillText', '2', 900, 70.7],
    ])
    expect(calls.filter((c) => c[0] === 'arc')).toHaveLength(2)
  })

  it('strokes a drawing through its points in its ink, its width scaled to the page', async () => {
    const { ctx, calls } = recordingContext()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,CCCC')
    const plan = notesPrint(MARKS, 15, 15)
    await drawMarks('data:x', plan.byPage.get(15) ?? [], plan.numbers, () => Promise.resolve(picture))
    expect(calls).toContainEqual(['set strokeStyle', '#2563eb'])
    expect(calls).toContainEqual(['set lineWidth', 3])
    expect(calls).toContainEqual(['moveTo', 0, 0])
    expect(calls).toContainEqual(['quadraticCurveTo', 500, 707, 750, 353.5])
    expect(calls).toContainEqual(['lineTo', 1000, 0])
    expect(calls.some((c) => c[0] === 'fillText')).toBe(false)
  })

  it('leaves a page without marks, or without a canvas, as it was', async () => {
    const load = vi.fn(() => Promise.resolve(picture))
    expect(await drawMarks('data:same', [], new Map(), load)).toBe('data:same')
    expect(load).not.toHaveBeenCalled()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const plan = notesPrint(MARKS, 14, 14)
    expect(await drawMarks('data:same', plan.byPage.get(14) ?? [], plan.numbers, load)).toBe('data:same')
  })
})

describe('notesPage', () => {
  it('is “My notes” with the book’s line and the notes as text, never as markup', () => {
    const page = notesPage(document, 'My notes', 'Board book · MCC 12/2026 · revision 2', [
      '1 · page 14 · “Security cover”: Ask <b>when</b>.',
      '2 · page 14 · Check the limit.',
    ])
    expect(page).toHaveClass('book-print-notes')
    expect(page.querySelector('h1')).toHaveTextContent('My notes')
    expect(page.querySelector('.book-print-notes-head')).toHaveTextContent('Board book · MCC 12/2026 · revision 2')
    expect([...page.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      '1 · page 14 · “Security cover”: Ask <b>when</b>.',
      '2 · page 14 · Check the limit.',
    ])
    expect(page.querySelector('b')).toBeNull()
  })
})
