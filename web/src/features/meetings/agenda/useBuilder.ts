import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { useToast } from '@/components/ui/toast-context'
import { bmv } from './builder-messages'
import type { Draft } from './draft'
import type { Change, Undo } from './useAgenda'

/** Whether what was changed has reached the server: the line beside Undo. */
export type SaveState = 'saved' | 'saving' | 'failed'

/** What the builder's own parts share beside the agenda (feature updates, item 30); the review rooms have none of it. */
export interface BuilderContextValue {
  /** The item open beside the agenda. */
  openId: string | undefined
  /** The item just added, shown in green until the next change of the list. */
  freshId: string | undefined
  setFresh: (itemId: string | undefined) => void
  saving: SaveState
  /** Takes the last change back; absent while there is none. */
  undo: (() => Promise<void>) | undefined
  /**
   * Notes that [key] holds something typed that would be lost, so leaving the page asks first; [inItem] when closing the
   * open item would lose it too.
   */
  setUnsaved: (key: string, unsaved: boolean, inItem?: boolean) => void
}

export const BuilderContext = createContext<BuilderContextValue | null>(null)

export function useBuilder(): BuilderContextValue {
  const value = useContext(BuilderContext)
  if (!value) throw new Error('useBuilder must be used inside the agenda builder')
  return value
}

/** The most steps Undo remembers. */
const MAX_STEPS = 50

/**
 * Wraps the agenda's [change] with what the builder says and keeps about it: whether everything is saved, and how to
 * take each change back. A step taken back is sent as a change of its own, on the agenda as it is now; one whose item
 * has gone since is said and dropped.
 */
export function useChanges(change: Change, announce: (text: string) => void) {
  const intl = useIntl()
  const toast = useToast()
  const [steps, setSteps] = useState<Undo[]>([])
  const [pending, setPending] = useState(0)
  const [failed, setFailed] = useState(false)
  const taking = useRef(false)

  const track = useCallback(
    async (...[call, options]: Parameters<Change>) => {
      setPending((n) => n + 1)
      let before: Draft | undefined
      const out = await change((headers, draft) => {
        before = draft
        return call(headers, draft)
      }, options)
      setPending((n) => n - 1)
      setFailed(!out.draft)
      const step = out.draft && before ? options?.undo?.(before, out.draft) : undefined
      if (step) {
        setSteps((all) =>
          step.key !== undefined && all.at(-1)?.key === step.key ? all : [...all, step].slice(-MAX_STEPS),
        )
      }
      return out
    },
    [change],
  )

  const last = steps.at(-1)
  const undo = useCallback(async () => {
    if (!last || taking.current) return
    taking.current = true
    setSteps((all) => all.filter((s) => s !== last))
    const out = await track(last.call)
    taking.current = false
    const text = out.draft ? intl.formatMessage(bmv.undone, { what: last.label }) : out.refusal
    toast.show(text, out.draft ? 'success' : 'error')
    announce(text)
  }, [last, track, intl, toast, announce])

  const saving: SaveState = pending > 0 ? 'saving' : failed ? 'failed' : 'saved'
  return useMemo(() => ({ change: track, saving, undo: last ? undo : undefined }), [track, saving, last, undo])
}

/** What is typed on the page and would be lost: by leaving it, and by closing the open item. */
export function useUnsaved() {
  const [keys, setKeys] = useState<ReadonlyMap<string, boolean>>(new Map())
  const setUnsaved = useCallback((key: string, unsaved: boolean, inItem = false) => {
    setKeys((all) => {
      if (unsaved ? all.get(key) === inItem : !all.has(key)) return all
      const next = new Map(all)
      if (unsaved) next.set(key, inItem)
      else next.delete(key)
      return next
    })
  }, [])
  return { setUnsaved, unsaved: keys.size > 0, unsavedInItem: [...keys.values()].some(Boolean) }
}
