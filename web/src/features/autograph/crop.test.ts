import { describe, expect, it } from 'vitest'
import { moved, viewAround, widened } from './crop'

const picture = { width: 1000, height: 600 }
const frame = { left: 400, top: 200, width: 200, height: 100 }

describe('the frame around a signature', () => {
  it('moves the side or corner that is held, and no other', () => {
    expect(moved(frame, { x: -1, y: 0 }, -50, 30, picture, 20)).toEqual({
      left: 350,
      top: 200,
      width: 250,
      height: 100,
    })
    expect(moved(frame, { x: 1, y: 1 }, 10.4, -20, picture, 20)).toEqual({
      left: 400,
      top: 200,
      width: 210,
      height: 80,
    })
  })

  it('stays inside the picture', () => {
    expect(moved(frame, { x: -1, y: -1 }, -999, -999, picture, 20)).toEqual({
      left: 0,
      top: 0,
      width: 600,
      height: 300,
    })
    expect(moved(frame, { x: 1, y: 1 }, 999, 999, picture, 20)).toEqual({
      left: 400,
      top: 200,
      width: 600,
      height: 400,
    })
  })

  it('never turns over or closes', () => {
    expect(moved(frame, { x: -1, y: -1 }, 999, 999, picture, 20)).toEqual({
      left: 580,
      top: 280,
      width: 20,
      height: 20,
    })
    expect(moved(frame, { x: 1, y: 1 }, -999, -999, picture, 20)).toEqual({
      left: 400,
      top: 200,
      width: 20,
      height: 20,
    })
  })

  it('is shown with the picture around it, and with more once it reaches the edge of that', () => {
    const view = viewAround(frame, picture)
    expect(view).toEqual({ left: 340, top: 140, width: 320, height: 220 })
    expect(widened(view, { ...frame, left: 350, width: 250 }, picture)).toBe(view)
    const wide = widened(view, { ...frame, left: 340, width: 260 }, picture)
    expect(wide).toEqual({ left: 262, top: 122, width: 416, height: 256 })
    const all = { left: 0, top: 0, ...picture }
    expect(widened(all, all, picture)).toBe(all)
  })
})
