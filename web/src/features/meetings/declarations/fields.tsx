// The committee room's text fields on the kit's parts (redesign E02 T6c, ui/form): `field.TextareaField` and
// `field.TextField` with these control classes, inside a `form.AppField`, so the error, the marking and the focus on a
// failed submit are the kit's. Owner feedback 2026-12-19: the room's own copies of those parts are gone; what is left is
// the look (16 px on touch screens, a text area that grows with its text).
import { cn } from '@/lib/utils'

/** A text area's control classes: 16 px on touch screens, growing with its text from `rows` lines. */
export function noteControl(rows = 2): string {
  return cn('field-sizing-content touch:text-base', rows >= 4 ? 'min-h-24' : rows > 2 ? 'min-h-20' : 'min-h-16')
}

/** A one-line field's control classes: 16 px on touch screens. */
export const lineControl = 'touch:text-base'
