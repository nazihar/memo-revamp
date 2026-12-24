/** Running text in a full-width page: about 80 characters a line (feature updates, item 7). */
export const TEXT_WIDTH = 'max-w-[42rem]'

/** A form's single fields in a full-width page, so a code or a name is not a box across the screen (item 7). */
export const FIELD_WIDTH = 'max-w-[32rem]'

/**
 * A long form in a full-width page: two columns side by side on wide screens, one under the other below that (item 7).
 * Each child is a `FORM_COLUMN`; group what belongs together in one, so it reads down and not across.
 */
export const FORM_COLUMNS = 'grid items-start gap-x-10 gap-y-5 xl:grid-cols-2'

/** One column of [FORM_COLUMNS]. The second column's first section drops its top line once it stands at the top. */
export const FORM_COLUMN =
  'flex min-w-0 flex-col gap-5 xl:[&>.border-t:first-child]:border-t-0 xl:[&>.border-t:first-child]:pt-0'
