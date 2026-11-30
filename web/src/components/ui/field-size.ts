import { createContext } from 'react'

/**
 * A field's size (redesign E02 T7): `default`, or `room` for the committee room (Rules §11: the meeting, minutes and
 * attendance pages and the `large` dialogs), where the label and the control take 16 px text and the control is 44 px
 * tall, as the room's buttons are.
 */
export type FieldSize = 'default' | 'room'

/** The size a `Field` takes when it sets none. A `large` FormDialog provides `room` to the fields inside it. */
export const FieldSizeContext = createContext<FieldSize>('default')

/**
 * What a control adds to take the room size inside a `Field` of that size (the field's box is `group/field` with
 * `data-size`): the Input, Textarea, Select and Combobox triggers, the date and time fields.
 */
export const roomTextClassName = 'group-data-[size=room]/field:text-base'

/** The room's 16 px text and 44 px height (not for a Textarea, whose height is its rows). */
export const roomControlClassName = `${roomTextClassName} group-data-[size=room]/field:min-h-11`
