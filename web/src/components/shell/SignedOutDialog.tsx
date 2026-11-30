import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { createPortal } from 'react-dom'
import { useIntl } from 'react-intl'
import { AlertDialog } from '@/components/ui/dialog'
import { noticeMessages as messages } from './notice-messages'
import { clearSessionEnded, signInAgain, useSessionEnded } from './signed-out'

/**
 * "You were signed out" (redesign E03 design §7, the Signed out board): when the session ended mid-task, one notice over
 * an opaque cover, so the page behind is not left readable on a shared screen. Its one button clears every cached read
 * and goes to sign-in, then back to this page; on the operator console, to the console's sign-in. Escape does not
 * close it: there is nothing to go back to.
 */
export function SignedOutDialog() {
  const intl = useIntl()
  const ended = useSessionEnded()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useRouterState({ select: (s) => s.location })
  if (!ended) return null
  const signIn = () => {
    // Nothing read under the ended session stays for whoever signs in next; the session query starts again too, so
    // sign-in does not take the old answer for a signed-in one.
    queryClient.clear()
    void navigate(signInAgain(location.pathname, location.searchStr)).finally(clearSessionEnded)
  }
  return (
    <>
      {createPortal(
        <div aria-hidden="true" data-slot="signed-out-cover" className="fixed inset-0 z-40 bg-background" />,
        document.body,
      )}
      <AlertDialog
        open
        onOpenChange={() => undefined}
        title={intl.formatMessage(messages.signedOutTitle)}
        description={intl.formatMessage(messages.signedOutText)}
        confirmLabel={intl.formatMessage(messages.signInAgain)}
        onConfirm={signIn}
      />
    </>
  )
}
