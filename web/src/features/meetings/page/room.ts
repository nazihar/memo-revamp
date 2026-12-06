/**
 * The meeting page's shared look (redesign E09 T5, the `Meeting` boards), for the parts other tasks put on it (the
 * attendance and quorum of T6, the decisions and declarations of T7, the minutes' card of T9). The column is already at
 * the room's size (`text-room`, 17 px from 640 px); a part sets only what differs.
 */

/** A section's heading (the board's 18 px, semibold). */
export const ROOM_HEADING = 'text-lg font-semibold'

/** A card in the column: "Will you attend?", "Declarations of interest", "At the meeting". */
export const ROOM_CARD = 'flex flex-col gap-3 rounded-[10px] border bg-card p-4 text-card-foreground sm:px-[18px]'

/** A note in the column ("The agenda changed on …"): 14 px on the subtle surface (the boards' --subtle is the sidebar's colour). */
export const ROOM_NOTE = 'flex gap-2 rounded-lg border bg-sidebar px-3 py-2.5 text-sm'

/** A warning in the column ("for the old time", an earlier revision): 14 px in the warning colours. */
export const ROOM_WARN =
  'flex gap-2 rounded-lg border border-status-warn-border bg-status-warn-bg px-3 py-2.5 text-sm text-status-warn-fg'
