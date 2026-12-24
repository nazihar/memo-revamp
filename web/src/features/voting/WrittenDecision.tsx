import { FileText } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import type { VoteResponse } from '@/api/generated/types.gen'
import { DocViewer } from '@/components/doc-viewer/DocViewer'
import { Button } from '@/components/ui/button'
import { um } from './member-messages'

/** A closed written decision with its page of the members' signed answers, made when it is opened. */
export function WrittenDecisionButton({ vote }: { vote: VoteResponse }) {
  const intl = useIntl()
  const [open, setOpen] = useState(false)
  return (
    <>
      <div>
        <Button
          variant="outline"
          onClick={() => {
            setOpen(true)
          }}
        >
          <FileText aria-hidden="true" />
          {intl.formatMessage(um.readWritten)}
        </Button>
      </div>
      {open ? (
        <DocViewer
          use="decision"
          title={intl.formatMessage(um.writtenTitle)}
          open={() => Promise.resolve({ state: 'ready', url: `/api/v1/votes/${vote.id}/written-decision` })}
          onClose={() => {
            setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
