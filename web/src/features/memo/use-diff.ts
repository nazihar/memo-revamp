import { useEffect, useMemo, useState } from 'react'
import { compareTexts, type DiffResult } from './version-diff'

/** Runs the comparison in a worker when the browser has one (design E02 §3), else directly. */
export function useDiff(older: string | undefined, newer: string | undefined): DiffResult | undefined {
  const [done, setDone] = useState<{ older: string; newer: string; result: DiffResult }>()
  const direct = useMemo(
    () =>
      typeof Worker === 'undefined' && older !== undefined && newer !== undefined
        ? compareTexts(older, newer)
        : undefined,
    [older, newer],
  )
  useEffect(() => {
    if (older === undefined || newer === undefined || typeof Worker === 'undefined') return
    const worker = new Worker(new URL('./version-diff.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<DiffResult>) => {
      setDone({ older, newer, result: event.data })
      worker.terminate()
    }
    worker.postMessage({ older, newer })
    return () => {
      worker.terminate()
    }
  }, [older, newer])
  return direct ?? (done && done.older === older && done.newer === newer ? done.result : undefined)
}
