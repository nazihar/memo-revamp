/**
 * The pages a viewer has drawn now (Phase 5 E04 T5): each page near the screen with its frame, its text layer, the
 * element its marks are drawn into and its size as shown at scale 1. `DocPages` keeps it; the book viewer's
 * annotations (a lazy chunk of their own) read it, so a page drawn or released re-renders only them.
 */

export interface PageView {
  page: number
  /** The page's frame on screen: the page as shown at the zoom's scale. */
  frame: HTMLElement
  /** PDF.js's text layer, its words placed. */
  layer: HTMLElement
  /** An empty element over the text layer for the page's marks. */
  marks: HTMLElement
  /** The page as shown (crop box after `/Rotate`), at scale 1. */
  size: { width: number; height: number }
}

export class PageViews {
  private views: ReadonlyMap<number, PageView> = new Map()
  private readonly listeners = new Set<() => void>()

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** The pages drawn now, by number (a new map whenever one comes or goes). */
  snapshot = (): ReadonlyMap<number, PageView> => this.views

  /** Page [page] drawn ([view]) or released (undefined). */
  set = (page: number, view: PageView | undefined): void => {
    const had = this.views.get(page)
    if (had === view) return
    if (view && had?.frame === view.frame && had.layer === view.layer && had.marks === view.marks) {
      if (had.size.width === view.size.width && had.size.height === view.size.height) return
    }
    const next = new Map(this.views)
    if (view) next.set(page, view)
    else next.delete(page)
    this.views = next
    for (const listener of this.listeners) listener()
  }

  /** Waits (at most [ms]) until page [page] is drawn. */
  when(page: number, ms = 8000): Promise<PageView | undefined> {
    const now = this.views.get(page)
    if (now) return Promise.resolve(now)
    return new Promise((resolve) => {
      const stop = this.subscribe(() => {
        const view = this.views.get(page)
        if (!view) return
        stop()
        clearTimeout(timer)
        resolve(view)
      })
      const timer = setTimeout(() => {
        stop()
        resolve(undefined)
      }, ms)
    })
  }
}
