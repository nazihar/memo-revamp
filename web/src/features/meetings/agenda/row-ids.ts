/** The id of an item's time button on its row (or, [inPanel], beside the agenda), where "Show it" goes. */
export function timeId(itemId: string, inPanel = false): string {
  return `agenda-time-${inPanel ? 'panel-' : ''}${itemId}`
}

/** The id of the open item's heading, which takes the focus when an item is opened beside the agenda. */
export const PANEL_HEADING = 'agenda-item-heading'
