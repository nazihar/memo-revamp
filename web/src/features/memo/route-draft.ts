import { useMemo, useState } from 'react'
import { useIntl } from 'react-intl'
import { replaceMemoRoute } from '@/api/generated/sdk.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { routeProblems } from './memo-messages'
import { itemKey, itemsOf, sameRoute, toRequest, type RouteItem } from './route-entry'

/** The route being edited (redesign E05 T18): its entries, whether they differ from the saved route, and the changes. */
export interface RouteDraft {
  entries: RouteItem[]
  /** The entries differ from the memo's saved route: the unsaved bar shows. */
  dirty: boolean
  busy: boolean
  /** The server's refusal of the last save, by field (`route`, `route[i]`). */
  errors: Record<string, string>
  add: (item: RouteItem) => void
  move: (index: number, by: number) => void
  remove: (index: number) => void
  /** Back to the saved route. */
  undo: () => void
  save: () => Promise<void>
}

/**
 * The route as the initiator edits it before saving (design §10.1): the saved route until they change it, then their
 * entries until they save or undo. A save sends the whole list with `If-Match`; the server checks every entry again and
 * names what is wrong with each one.
 */
export function useRouteDraft(
  memo: MemoView,
  onSaved: (memo: MemoView) => void,
  onProblem: (problem: Problem | undefined) => void,
): RouteDraft {
  const intl = useIntl()
  const saved = useMemo(() => itemsOf(memo.route), [memo.route])
  const [edited, setEdited] = useState<RouteItem[] | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const entries = edited ?? saved
  const dirty = edited !== null && !sameRoute(edited, saved)

  const change = (next: RouteItem[]) => {
    setEdited(next)
    setErrors({})
  }

  return {
    entries,
    dirty,
    busy,
    errors,
    add: (item) => {
      if (entries.some((e) => itemKey(e) === itemKey(item))) return
      change([...entries, item])
    },
    move: (index, by) => {
      const next = [...entries]
      const [item] = next.splice(index, 1)
      if (!item) return
      next.splice(index + by, 0, item)
      change(next)
    },
    remove: (index) => {
      change(entries.filter((_, i) => i !== index))
    },
    undo: () => {
      setEdited(null)
      setErrors({})
    },
    save: async () => {
      setBusy(true)
      setErrors({})
      try {
        const answer = await replaceMemoRoute({
          path: { id: memo.id },
          headers: { 'If-Match': `"${memo.version}"` },
          body: { entries: entries.map(toRequest) },
          throwOnError: true,
        })
        setEdited(null)
        onSaved(answer.data)
      } catch (problem) {
        if (isProblem(problem) && problem.errors?.length) {
          setErrors(
            Object.fromEntries(
              problem.errors.map((e) => [
                e.field,
                e.code && e.code in routeProblems
                  ? intl.formatMessage(routeProblems[e.code as keyof typeof routeProblems])
                  : e.message,
              ]),
            ),
          )
        } else {
          onProblem(isProblem(problem) ? problem : undefined)
        }
      } finally {
        setBusy(false)
      }
    },
  }
}
