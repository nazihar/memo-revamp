import type { Colour } from './use-annotations'

/**
 * The six colours of a mark (design §1.1, board A1): a fill for highlights and note markers, and an ink for drawings
 * and outlines. Paper colours: the page stays white in the dark theme, so they do not change with it. Highlights are
 * drawn with `multiply` over the page, so the words keep their own colour.
 */
export const COLOURS: readonly { key: Colour; fill: string; ink: string }[] = [
  { key: 'YELLOW', fill: '#fde68a', ink: '#ca8a04' },
  { key: 'GREEN', fill: '#bbf7d0', ink: '#16a34a' },
  { key: 'BLUE', fill: '#bfdbfe', ink: '#2563eb' },
  { key: 'PINK', fill: '#fbcfe8', ink: '#db2777' },
  { key: 'RED', fill: '#fecaca', ink: '#dc2626' },
  { key: 'BLACK', fill: '#d1d5db', ink: '#111827' },
]

export function colourOf(key: Colour): { fill: string; ink: string } {
  return COLOURS.find((c) => c.key === key) ?? { fill: '#fde68a', ink: '#ca8a04' }
}

/** The tools that mark the page, and Read. */
export type Tool = 'read' | 'highlight' | 'note' | 'draw'

/** Each tool's first colour (owner's answer 3): yellow highlights, green notes, blue drawings. */
export const FIRST_COLOUR: Record<Exclude<Tool, 'read'>, Colour> = { highlight: 'YELLOW', note: 'GREEN', draw: 'BLUE' }

/** Whether [colour] may be used by [tool]: no black highlights. */
export function allowed(tool: Tool, colour: Colour): boolean {
  return !(colour === 'BLACK' && (tool === 'highlight' || tool === 'read'))
}
