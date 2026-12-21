import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'

/**
 * The live channel's state in the page (E07 design §1.2, ADR-0079), as the screens see it:
 * - `connecting`: a stream is being opened (or reopened after `bye`, an error, or a move to another meeting);
 * - `live`: the stream said `hello`, and hints arrive as things change;
 * - `polling`: live updates are off, blocked by a proxy, or failing: the screens poll as they did before E07;
 * - `idle`: the tab has been hidden a while and its stream is closed;
 * - `off`: no live client (signed out, the session ended, or a page outside the app's frame).
 * In every state but `live` the screens keep their old intervals ([useLiveInterval]).
 */
export type LiveState = 'connecting' | 'live' | 'polling' | 'idle' | 'off'

export interface LiveSnapshot {
  state: LiveState
  /** The meeting whose topic the open stream holds (`hello.topics` has `meeting`). */
  meetingId?: string
  /** The topic types of the open stream's `hello`: `user`, and `meeting`, `officers` on a meeting's page. */
  topics: readonly string[]
}

const OFF: LiveSnapshot = { state: 'off', topics: [] }

/**
 * What the page shares with its live client: the state it publishes, and the meetings the page is showing (the stream
 * reopens with `?meeting=` for the last one entered). The client itself (`client.ts`) is loaded only once signed in, so
 * the frame's start-up script carries only this.
 */
export class LiveStore {
  private snapshot: LiveSnapshot = OFF
  private readonly listeners = new Set<() => void>()
  private readonly meetings: string[] = []
  private readonly meetingListeners = new Set<() => void>()

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): LiveSnapshot => this.snapshot

  /** Publishes [next] (the client's), telling the screens only when something they read changed. */
  publish(next: LiveSnapshot): void {
    const now = this.snapshot
    if (
      now.state === next.state &&
      now.meetingId === next.meetingId &&
      now.topics.length === next.topics.length &&
      now.topics.every((t, i) => t === next.topics[i])
    ) {
      return
    }
    this.snapshot = next
    this.listeners.forEach((listener) => {
      listener()
    })
  }

  /** The meeting the stream should follow: the last one a mounted page entered. */
  get meeting(): string | undefined {
    return this.meetings.at(-1)
  }

  /** A page shows [meetingId] until the returned function is called. */
  watchMeeting(meetingId: string): () => void {
    this.meetings.push(meetingId)
    this.meetingsChanged()
    return () => {
      const at = this.meetings.lastIndexOf(meetingId)
      if (at >= 0) this.meetings.splice(at, 1)
      this.meetingsChanged()
    }
  }

  /** [listener] runs when [meeting] may have changed. */
  onMeeting(listener: () => void): () => void {
    this.meetingListeners.add(listener)
    return () => {
      this.meetingListeners.delete(listener)
    }
  }

  private meetingsChanged() {
    this.meetingListeners.forEach((listener) => {
      listener()
    })
  }
}

/** The page's live store (`LiveProvider`, in the app's frame for signed-in people); none outside it. */
export const LiveContext = createContext<LiveStore | undefined>(undefined)

const noStore = () => () => undefined
const offSnapshot = () => OFF

/** The live channel's state. Outside the frame (tests of a single screen, the sign-in pages) it is `off`. */
export function useLive(): LiveSnapshot {
  const store = useContext(LiveContext)
  return useSyncExternalStore(
    store?.subscribe ?? noStore,
    store?.getSnapshot ?? offSnapshot,
    store?.getSnapshot ?? offSnapshot,
  )
}

/**
 * A query's `refetchInterval` with live updates (E07 T4): `false` while the stream is live, since a hint refetches the
 * query as soon as it changes (and a reconnect refetches whatever may have been missed); [fallbackMs], the screen's old
 * interval, in every other state, so a blocked or switched-off channel leaves the screen exactly as it was. With
 * [meetingId], live only once the stream holds that meeting's topic (the page called [useLiveMeeting]).
 */
export function useLiveInterval(fallbackMs: number, meetingId?: string): number | false {
  const live = useLive()
  if (live.state !== 'live') return fallbackMs
  if (meetingId === undefined) return false
  return live.meetingId === meetingId && live.topics.includes('meeting') ? false : fallbackMs
}

/** While mounted, the stream holds [meetingId]'s topic (the meeting page): it reopens with `?meeting=`, and without on leaving. */
export function useLiveMeeting(meetingId: string | undefined): void {
  const store = useContext(LiveContext)
  useEffect(() => {
    if (!store || !meetingId) return undefined
    return store.watchMeeting(meetingId)
  }, [store, meetingId])
}
