import { useQueryClient } from '@tanstack/react-query'
import { WifiOff } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useIntl } from 'react-intl'
import { reportReachable, useOffline } from '@/api/connection'
import { getHealth } from '@/api/generated/sdk.gen'
import { noticeMessages as messages } from './notice-messages'

/** How often the bar asks whether the API is back (research Q4; threat model: one request per 15 s, only while shown). */
export const HEALTH_CHECK_MS = 15_000

/**
 * "You are offline." above the page (redesign E03 design §7, the Connection lost board): while the browser is offline or
 * a request to our API got no answer. While it shows and the page is visible, it asks `GET /api/v1/health` every 15
 * seconds; the first answer (or the browser's `online`) hides it, and the page's failed reads run again. Nothing is
 * disabled.
 */
export function OfflineBar() {
  const intl = useIntl()
  const offline = useOffline()
  const queryClient = useQueryClient()

  const was = useRef(offline)
  useEffect(() => {
    // Only what failed: a read that succeeded meanwhile is not asked again, and nothing loops if one keeps failing.
    if (was.current && !offline) {
      void queryClient.invalidateQueries({ predicate: (query) => query.state.status === 'error' })
    }
    was.current = offline
  }, [offline, queryClient])

  useEffect(() => {
    if (!offline) return
    const timer = window.setInterval(() => {
      // Any answer, even an error status, means the API can be reached; without one there is no response.
      if (document.visibilityState !== 'visible') return
      void getHealth().then(({ response }) => {
        if (response) reportReachable()
      })
    }, HEALTH_CHECK_MS)
    return () => {
      window.clearInterval(timer)
    }
  }, [offline])

  if (!offline) return null
  // A status message (WCAG 4.1.3). No live region waits in the page for it: a modal hides the page from assistive
  // technology around live regions only, so one in every page would leave the frame readable behind every dialog.
  return (
    <div
      role="status"
      data-slot="offline-notice"
      className="mb-4 flex items-start gap-2.5 rounded-lg border border-status-warn-border bg-status-warn-bg px-3.5 py-2.5 text-[0.8125rem] text-status-warn-fg"
    >
      <WifiOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        <strong className="me-1 font-semibold">{intl.formatMessage(messages.offlineTitle)}</strong>
        <span>{intl.formatMessage(messages.offlineText)}</span>
      </span>
    </div>
  )
}
