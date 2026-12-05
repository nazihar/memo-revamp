import { Link } from '@tanstack/react-router'
import { FilePlus2 } from 'lucide-react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { cm } from './create-messages'

/**
 * "Start a follow-up memo" (redesign E05 T10, design §5 and §10.2): opens the new memo page following up [memoId]
 * (`?followsUp=`), which names that memo, chooses its type and links the draft to it. The outcome cards place it (T12:
 * "Trying again" on a rejected or withdrawn memo, "If the request still stands" on a cancelled one).
 */
export function StartFollowUp({
  memoId,
  variant = 'outline',
  className,
}: {
  memoId: string
  variant?: 'default' | 'outline'
  className?: string
}) {
  const intl = useIntl()
  return (
    <Button variant={variant} className={className} render={<Link to="/memos/new" search={{ followsUp: memoId }} />}>
      <FilePlus2 aria-hidden="true" />
      {intl.formatMessage(cm.startFollowUp)}
    </Button>
  )
}
