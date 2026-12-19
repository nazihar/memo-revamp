/**
 * The two looks of a link (owner feedback 2026-12-19):
 * - `titleLink`: a row's title in a table or list, an item's name standing alone. No line until the pointer is on it;
 *   its place, weight and the row's hover say it opens.
 * - `textLink`: a secondary link: one inside a sentence, a date, a figure, a reference under a title. A light line
 *   always, darker on hover: beside words, the line is what tells it is a link (WCAG 1.4.1).
 */
export const titleLink = 'font-medium text-foreground underline-offset-4 hover:underline'

export const textLink =
  'text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground'
