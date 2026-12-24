import { useQueryClient } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { FormDialog } from '@/components/ui/form-dialog'
import { ag } from '@/features/autograph/messages'
import { PlacedSignature } from '@/features/autograph/PlacedSignature'
import { signatureChanged, useMySignature } from '@/features/autograph/saved'
import { mn, mnv } from './messages'
import { refusal, type Minutes } from './words'

/**
 * The chair approves the minutes (the "Minutes and decisions" board): what it means, and the signature that goes on their
 * signing line, shown before it is placed. The step-up comes after it, when the second factor is not fresh.
 */
export function ApproveDialog({
  page,
  meetingName,
  onApprove,
  onClose,
}: {
  page: Minutes
  meetingName: string
  onApprove: (signatureId: string | null) => Promise<void>
  onClose: () => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const mine = useMySignature()
  return (
    <FormDialog
      title={intl.formatMessage(mnv.approveTitle, { meeting: meetingName })}
      description={intl.formatMessage(mn.approveConfirmText)}
      submitLabel={intl.formatMessage(mn.approve)}
      cancelLabel={intl.formatMessage(mn.cancel)}
      tone="approve"
      waiting={!mine.data}
      onSubmit={async () => {
        try {
          await onApprove(mine.data?.id ?? null)
          return undefined
        } catch (problem) {
          if (signatureChanged(queryClient, problem)) return intl.formatMessage(ag.changed)
          return refusal(intl, problem)
        }
      }}
      onClose={onClose}
    >
      <PlacedSignature
        title={intl.formatMessage(mn.whatGoesOn)}
        time={intl.formatMessage(ag.timeAdded)}
        placing={
          mine.data && {
            signatureId: mine.data.id ?? null,
            name: mine.data.name,
            position: intl.formatMessage(page.confirmerRole === 'VICE_CHAIR' ? mn.VICE_CHAIR : mn.CHAIR),
          }
        }
        failed={mine.isError}
        onRetry={() => void mine.refetch()}
      />
    </FormDialog>
  )
}
