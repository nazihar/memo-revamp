import {
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  type ColumnDef,
  type RowData,
} from '@tanstack/react-table'

/** Features of every list table (TanStack Table v9 registers features explicitly). */
export const dataTableFeatures = tableFeatures({ rowSortingFeature, rowSelectionFeature })
export type DataTableFeatures = typeof dataTableFeatures

/**
 * Where a column goes in the phone card (below 640 px, Rules §6):
 * - `title`: the first line, two lines at most; its link (or the element marked `data-row-open`) opens the row;
 * - `meta`: the second line, the values joined by "·" (a column with no role is meta too);
 * - `badge`: at the end of the card, beside the title;
 * - `actions`: the row's ⋯ menu or buttons, last;
 * - `hidden`: not on phones;
 * - `{ line: n }` (redesign E09 T1): a line of its own under the meta line, joined by "·" with the other columns of
 *   line n, lines in the order of n ("ALCO · Management committee", then "Chair: Amina Rahman · 9 members"), so a card
 *   reads as lines without new desktop columns.
 * With no `title` column, the first column with no role (or `meta`) is the title.
 */
export type PhoneRole = 'title' | 'meta' | 'badge' | 'actions' | 'hidden'

/** A phone line's number, for `DataTableColumn.phone`. */
export interface PhoneLine {
  line: number
}

export type DataTableColumn<T extends RowData> = ColumnDef<DataTableFeatures, T> & {
  phone?: PhoneRole | PhoneLine
  /**
   * On a card, the header goes before the value ("Attempts: 1"; feature updates, item 21): for a value that says
   * nothing without its column header, such as a number, a date or "Off". The header must be plain text.
   */
  phoneLabel?: boolean
  /**
   * The column that names each row (a person in an attendance list): its cells are row headers (`<th scope="row">`),
   * so a screen reader says the row's name with each of its cells, and tests find the row by it (`rowheader`).
   */
  rowHeader?: boolean
  /**
   * The column that takes the room the others leave (the Memo column of My tasks and Team, which have many columns;
   * redesign E04 T14): its cells never widen the table, so a long subject truncates in its cell instead of pushing the
   * last columns out of view. It keeps at least 12 rem.
   */
  grow?: boolean
}

/**
 * A row's background (redesign E04 T4): `selected` is the checked rows' tint (`--hover` at 60 %, 4.8:1 under muted
 * text), for a row the page marks as its current one; `muted` is a quieter row (`--muted` at half).
 */
export type RowState = 'selected' | 'muted'
