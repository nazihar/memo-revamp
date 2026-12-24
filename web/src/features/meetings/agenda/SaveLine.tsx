import { Check, CircleAlert, Loader, Undo2 } from 'lucide-react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { bm } from './builder-messages'
import { useBuilder } from './useBuilder'

/** "✓ All changes saved", "Saving…", or that the last change was not; [short] on a phone's bar. */
export function SaveLine({ short = false }: { short?: boolean }) {
  const intl = useIntl()
  const { saving } = useBuilder()
  const Icon = saving === 'saved' ? Check : saving === 'saving' ? Loader : CircleAlert
  return (
    <span
      className={cn(
        'flex items-center gap-1.5 text-sm text-muted-foreground [&_svg]:size-4',
        saving === 'failed' && 'font-medium text-destructive',
      )}
    >
      <Icon aria-hidden="true" />
      {intl.formatMessage(
        saving === 'saving' ? bm.saving : saving === 'failed' ? bm.notSaved : short ? bm.savedShort : bm.allSaved,
      )}
    </span>
  )
}

/** Takes the last change back, one step for each press. */
export function UndoButton() {
  const intl = useIntl()
  const { undo } = useBuilder()
  return (
    <Button
      variant="outline"
      // It keeps the focus when the last step is taken, so it is never `disabled`.
      aria-disabled={undo ? undefined : true}
      className={cn(!undo && 'cursor-default opacity-60 hover:bg-card')}
      onClick={() => void undo?.()}
    >
      <Undo2 aria-hidden="true" className="max-sm:hidden" />
      {intl.formatMessage(bm.undo)}
    </Button>
  )
}
