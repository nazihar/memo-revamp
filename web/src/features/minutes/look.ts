/**
 * The minutes page's look (redesign E09 T9, the `Minutes` boards): one column at the room's reading size, each part a
 * card (a 1 px border, 10 px corners on --card; 14 px inside on phones, 16 by 18 px from 640 px) with its heading at
 * 18 px, and a part inside a card below a hairline.
 */
export const COLUMN = 'flex max-w-[54rem] flex-col gap-4 text-room'
export const CARD = 'flex flex-col gap-3 rounded-lg border bg-card p-3.5 text-card-foreground sm:px-4.5 sm:py-4'
export const CARD_TITLE = 'text-lg font-semibold'
export const INSET = 'flex flex-col gap-2 border-t pt-3'
/** A suggestion, a comment of the reader's or a correction: a smaller box inside a card. */
export const BOX = 'flex flex-col gap-2 rounded-md border p-3'
/** A refusal said on the page (Rules §6), never a toast. */
export const REFUSAL = 'rounded-md border border-status-danger-border bg-status-danger-bg p-3 text-status-danger-fg'
