// The date, date range and time fields' one box (owner feedback, 2026-12-19): the typed text and, inside the box at its
// end, the button that opens the calendar or the list of times. Before, the date picker's calendar button stood beside
// its field, two controls for one value, and the time field had none.

/** The box: room at its end for the button. */
export const pickerBoxClassName = 'relative'

/** The text field inside the box: its text stops before the button. */
export const pickerInputClassName = 'pe-8 touch:pe-10 group-data-[size=room]/field:pe-11'

/**
 * The button inside the box, at its end: the field's height, 32 px wide (40 on touch screens, 44 in the committee room's
 * size), so it is as easy to hit as the kit's icon buttons. On touch screens an invisible ::after makes it a 44 px
 * target, as the kit's checkbox does, while the field stays 40 px tall. Its focus outline sits inside the box.
 */
export const pickerButtonClassName =
  'absolute inset-y-0 end-0 flex w-8 items-center justify-center rounded-e-md text-muted-foreground hover:text-foreground focus-visible:outline-offset-[-2px] disabled:pointer-events-none disabled:opacity-60 touch:w-10 touch:after:absolute touch:after:-inset-0.5 group-data-[size=room]/field:w-11 [&_svg]:size-4 group-data-[size=room]/field:[&_svg]:size-5'
