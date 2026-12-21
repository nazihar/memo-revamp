import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Bell } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { getMyUnreadCountOptions } from '@/api/generated/@tanstack/react-query.gen'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/session'
import { useLiveInterval } from '@/lib/live/live'
import { usePhone } from '@/lib/use-media-query'

/**
 * The bell's own texts, not the notification centre's (notification-messages.ts): the bell is in the top bar of every
 * page, so what it imports loads with every first page (the first-route JS budget, NFR P5).
 */
const messages = defineMessages<{ bell: { count: number } }>({
  bell: {
    id: 'notifications.bell',
    defaultMessage: '{count, plural, =0 {Notifications} one {Notifications, # unread} other {Notifications, # unread}}',
  },
})

/** How often the bell asks for the unread count while the page is visible and the live channel is not live (E07). */
export const UNREAD_POLL_MS = 60_000

const loadPanel = () => import('./BellPanel')
const BellPanel = lazy(loadPanel)

/** The bell's button look: 32 px (44 on touch screens) with a 16 px bell. */
const BELL_CLASS = 'relative [&_svg]:size-4'

/** The bell and, while anything is unread, its dot; the count is in the button's name. */
function BellFace({ unread }: { unread: boolean }) {
  return (
    <>
      <Bell aria-hidden="true" />
      {unread ? (
        <span
          data-slot="unread-dot"
          aria-hidden="true"
          className="absolute end-1.5 top-1.5 size-2 rounded-full border-[1.5px] border-background bg-destructive touch:end-2.5 touch:top-2.5"
        />
      ) : null}
    </>
  )
}

/**
 * The top bar's bell (redesign E03 T4, Rules §5): a dot while anything is unread, the count in its name ("Notifications,
 * 4 unread"). On desktop it opens the five latest in a popover ([BellPanel], loaded when first wanted: pointing at the
 * bell or focusing it starts the load, pressing it opens the panel). On phones it is a link to the Notifications page
 * (design defect D2). The unread count is read again on a live hint (E07 T4), or polled every minute while not live.
 */
export function NotificationBell() {
  const intl = useIntl()
  const session = useSession()
  const phone = usePhone()
  const [wanted, setWanted] = useState(false)
  const signedIn = session.data?.state === 'AUTHENTICATED'
  const interval = useLiveInterval(UNREAD_POLL_MS)
  const unread = useQuery({
    ...getMyUnreadCountOptions(),
    enabled: signedIn,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
  })
  if (!signedIn) return null
  const count = unread.data?.count ?? 0
  const label = intl.formatMessage(messages.bell, { count })
  const face = <BellFace unread={count > 0} />

  if (phone) {
    return (
      <Button
        variant="ghost"
        size="icon"
        className={BELL_CLASS}
        aria-label={label}
        render={<Link to="/notifications" />}
      >
        {face}
      </Button>
    )
  }
  if (!wanted) {
    const warm = () => {
      void loadPanel()
    }
    return (
      <Button
        variant="ghost"
        size="icon"
        className={BELL_CLASS}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={false}
        onClick={() => {
          setWanted(true)
        }}
        onPointerEnter={warm}
        onFocus={warm}
      >
        {face}
      </Button>
    )
  }
  const trigger = (
    <Button variant="ghost" size="icon" className={BELL_CLASS} aria-label={label} aria-haspopup="dialog">
      {face}
    </Button>
  )
  return (
    <Suspense fallback={trigger}>
      <BellPanel defaultOpen trigger={trigger} unread={count} />
    </Suspense>
  )
}
