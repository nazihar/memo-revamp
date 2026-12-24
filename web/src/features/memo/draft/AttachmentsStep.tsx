import { useIntl } from 'react-intl'
import type { MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { MemoAttachments } from '../MemoAttachments'
import { drm, drmv } from './draft-messages'
import { DraftStep } from './DraftStep'
import type { ReadinessLine } from './readiness'

/**
 * The draft's attachments step (owner's update 13), only while the memo's type asks for attachments: "1 of 2 added" with
 * the administrator's note on which they are; open, the files and the upload. Other types keep attachments in More options.
 */
export function AttachmentsStep({
  n,
  view,
  line,
  open,
  problems,
  onToggle,
  onBusy,
  onProblem,
}: {
  n: number
  view: MemoView
  line: ReadinessLine
  open: boolean
  problems: readonly string[]
  onToggle: () => void
  /** Files are on their way: the step stays open until the author closes it. */
  onBusy: () => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const note = view.attachmentRules?.note
  const editable = view.allowedActions.includes('UPLOAD_DOCUMENT')
  return (
    <DraftStep
      name="attachments"
      n={n}
      title={intl.formatMessage(drm.attachments)}
      done={line.done}
      open={open}
      problems={problems}
      warn={!open && !line.done}
      summary={
        <>
          {line.text}
          {note ? (
            <span className="block font-normal whitespace-pre-line text-muted-foreground">
              {intl.formatMessage(drmv.attachmentsNote, { note })}
            </span>
          ) : null}
        </>
      }
      action={
        <Button variant="outline" aria-expanded={open} onClick={onToggle}>
          {intl.formatMessage(open ? drm.stepClose : editable ? drm.addAttachments : drm.showAttachments)}
        </Button>
      }
    >
      {open ? (
        <div className="sm:ps-10">
          <MemoAttachments
            memo={view}
            onProblem={onProblem}
            onBusy={(busy) => {
              if (busy) onBusy()
            }}
          />
        </div>
      ) : null}
    </DraftStep>
  )
}
