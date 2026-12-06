import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import type { MfaEnrolment } from '@/api/generated/types.gen'
import { EnrolSteps, type EnrolStep } from '@/features/auth/EnrolMfaPage'
import { refreshSession } from '@/features/auth/session'
import { Dialog } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast-context'

const m = defineMessages({
  title: { id: 'security.mfa.newDevice', defaultMessage: 'Set up a new authenticator' },
  lead: {
    id: 'security.authenticator.lead',
    defaultMessage:
      'Scan the QR code with the new app, then enter the code it shows. Your current app and recovery codes keep working until then; after that they stop working.',
  },
  codesTitle: { id: 'security.authenticator.codesTitle', defaultMessage: 'Save your new recovery codes' },
  codesLead: {
    id: 'security.authenticator.codesLead',
    defaultMessage:
      'Your old authenticator and recovery codes no longer work. Store these somewhere safe; they are shown only now.',
  },
  done: { id: 'security.codes.close', defaultMessage: 'Done' },
  finished: { id: 'security.authenticator.done', defaultMessage: 'New authenticator set up.' },
})

/**
 * Set up a new authenticator (redesign E06 T7, design §4.5, decision 10) in the page: the caller has started the
 * enrolment behind step-up (E06-i); here the QR code and key, the code from the new app, then the new recovery codes.
 * Closing before the code keeps the old authenticator (the server swaps only on confirmation).
 */
export function NewAuthenticatorDialog({
  enrolment,
  onClose,
}: {
  enrolment: MfaEnrolment | undefined
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [step, setStep] = useState<EnrolStep>('key')
  const close = () => {
    if (step === 'codes') toast.show(intl.formatMessage(m.finished))
    setStep('key')
    onClose()
  }
  return (
    <Dialog
      open={enrolment !== undefined}
      onOpenChange={(open) => {
        if (!open) close()
      }}
      size="list"
      title={intl.formatMessage(step === 'codes' ? m.codesTitle : m.title)}
      description={intl.formatMessage(step === 'codes' ? m.codesLead : m.lead)}
    >
      {enrolment ? (
        <EnrolSteps
          enrolment={enrolment}
          headings={false}
          onStep={setStep}
          onConfirmed={(session) => void refreshSession(queryClient, session)}
          onFinish={close}
          finishLabel={intl.formatMessage(m.done)}
        />
      ) : null}
    </Dialog>
  )
}
