import { Link } from '@tanstack/react-router'
import { lazy } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { DeferredMenu } from '@/components/shell/DeferredMenu'
import { ACCOUNT_TRIGGER_CLASS, accountMessages as messages } from './account-menu'
import { AccountMenuFace } from './AccountMenuFace'
import { useSession } from './session'

const load = () => import('./AccountMenuFull')
const AccountMenuFull = lazy(load)

/**
 * The account menu of the top bar (redesign E03 T4): the avatar, with the name and email from 1024 px; its menu holds the
 * person's own pages, Language, Theme and Sign out. A sign-in link for anonymous visitors (the status page). The menu
 * loads when first wanted ([DeferredMenu]).
 */
export function AccountMenu() {
  const intl = useIntl()
  const session = useSession()
  const user = session.data?.state === 'AUTHENTICATED' ? session.data.user : undefined

  if (!session.data) return null
  if (!user) {
    return (
      <Button asChild variant="outline">
        <Link to="/login">{intl.formatMessage(messages.signIn)}</Link>
      </Button>
    )
  }
  return (
    <DeferredMenu menu={AccountMenuFull} preload={load}>
      <Button
        variant="ghost"
        className={ACCOUNT_TRIGGER_CLASS}
        aria-label={intl.formatMessage(messages.trigger, { name: user.displayName })}
      >
        <AccountMenuFace name={user.displayName} email={user.email} />
      </Button>
    </DeferredMenu>
  )
}
