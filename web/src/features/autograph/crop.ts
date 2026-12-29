import type { Box } from './ink'

/** Moving the frame around a signature in its picture. All sizes are the picture's own points. */

export interface Size {
  width: number
  height: number
}

/** The side or corner that moves: -1 the left or top one, 1 the right or bottom one, 0 neither. */
export interface Grip {
  x: -1 | 0 | 1
  y: -1 | 0 | 1
}

export const sameBox = (a: Box, b: Box) =>
  a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height

const between = (value: number, least: number, most: number) => Math.round(Math.min(most, Math.max(least, value)))

/** [box] with the sides [grip] holds moved by [dx] and [dy]: inside [picture], and never smaller than [least]. */
export function moved(box: Box, grip: Grip, dx: number, dy: number, picture: Size, least: number): Box {
  let { left, top } = box
  let right = left + box.width
  let bottom = top + box.height
  if (grip.x < 0) left = between(left + dx, 0, Math.max(0, right - least))
  if (grip.x > 0) right = between(right + dx, Math.min(picture.width, left + least), picture.width)
  if (grip.y < 0) top = between(top + dy, 0, Math.max(0, bottom - least))
  if (grip.y > 0) bottom = between(bottom + dy, Math.min(picture.height, top + least), picture.height)
  return { left, top, width: right - left, height: bottom - top }
}

/** The part of [picture] that is shown around [frame], so a small signature in a large photo can be seen and framed. */
export function viewAround(frame: Box, picture: Size): Box {
  const room = Math.ceil(Math.max(frame.width, frame.height) * 0.3)
  const left = Math.max(0, frame.left - room)
  const top = Math.max(0, frame.top - room)
  return {
    left,
    top,
    width: Math.min(picture.width, frame.left + frame.width + room) - left,
    height: Math.min(picture.height, frame.top + frame.height + room) - top,
  }
}

/** [view] with more of [picture] once [frame] was moved to its edge; it never shows less than before. */
export function widened(view: Box, frame: Box, picture: Size): Box {
  const right = view.left + view.width
  const bottom = view.top + view.height
  const atEdge =
    (frame.left <= view.left && view.left > 0) ||
    (frame.top <= view.top && view.top > 0) ||
    (frame.left + frame.width >= right && right < picture.width) ||
    (frame.top + frame.height >= bottom && bottom < picture.height)
  if (!atEdge) return view
  const more = viewAround(frame, picture)
  const left = Math.min(view.left, more.left)
  const top = Math.min(view.top, more.top)
  return {
    left,
    top,
    width: Math.max(right, more.left + more.width) - left,
    height: Math.max(bottom, more.top + more.height) - top,
  }
}
