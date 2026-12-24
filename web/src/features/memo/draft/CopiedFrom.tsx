import { Info, X } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cpm, cpmv } from '../page/copy-messages'
import { useCopyNotice } from '../page/copy-notice'

/** At the top of a draft started from an earlier memo: what was not copied and what to check, until dismissed. */
export function CopiedFrom() {
  const intl = useIntl()
  const notice = useCopyNotice()
  const [gone, setGone] = useState(false)
  if (!notice || gone) return null
  const lines = [
    ...(notice.approvers.length > 0
      ? [
          intl.formatMessage(cpmv.approvers, {
            names: intl.formatList(notice.approvers),
            count: notice.approvers.length,
          }),
        ]
      : []),
    ...(notice.details.length > 0
      ? [
          intl.formatMessage(cpmv.details, {
            fields: intl.formatList(notice.details),
            count: notice.details.length,
          }),
        ]
      : []),
    ...(notice.document === 'copied' ? [intl.formatMessage(cpm.documentCopied)] : []),
    ...(notice.document === 'failed' ? [intl.formatMessage(cpm.documentFailed)] : []),
  ]
  if (lines.length === 0) return null
  return (
    <Alert role="status" className="has-[>svg]:grid-cols-[auto_1fr_auto]">
      <Info aria-hidden="true" />
      <AlertTitle>{intl.formatMessage(cpmv.started, { from: notice.from })}</AlertTitle>
      <AlertDescription>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </AlertDescription>
      <Button
        variant="ghost"
        size="icon-sm"
        className="col-start-3 row-span-2 row-start-1"
        aria-label={intl.formatMessage(cpm.dismiss)}
        onClick={() => {
          setGone(true)
        }}
      >
        <X aria-hidden="true" />
      </Button>
    </Alert>
  )
}
