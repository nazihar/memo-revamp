import { useIntl } from 'react-intl'
import type { FieldProblem } from '@/api/generated/types.gen'
import { Badge } from '@/components/ui/badge'
import { bm } from './builder-messages'
import type { DefinitionBody } from './definition'
import { describeType, type Labels } from './describe'
import type { Command } from './edit'
import { StepPanel } from './StepPanel'
import { StepFacts } from './StepsView'

/**
 * The side panel's "Selected step" (redesign E07 T7, the WorkflowBuilder board): in a draft the step's fields
 * (`StepPanel`), otherwise what it does in words; with nothing selected, where to start.
 */
export function StepAside({
  body,
  step: id,
  problems,
  labels,
  onLabel,
  onCommand,
  removing = 0,
}: {
  body: DefinitionBody
  /** The selected step's id. */
  step: string | undefined
  problems: FieldProblem[]
  labels: Labels
  onLabel: (id: string, label: string) => void
  /** Set for a draft the user may change. */
  onCommand?: ((command: Command) => void) | undefined
  /** Grows each time Delete is pressed on the step in the diagram: the panel opens with the removal question. */
  removing?: number
}) {
  const intl = useIntl()
  const step = body.steps.find((s) => s.id === id)
  if (!step) return <p className="text-sm text-muted-foreground">{intl.formatMessage(bm.noSelection)}</p>
  if (onCommand) {
    return (
      <StepPanel
        key={`${step.id}-${String(removing)}`}
        askRemove={removing > 0}
        body={body}
        step={step}
        problems={problems}
        labels={labels}
        onLabel={onLabel}
        onCommand={onCommand}
      />
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <p>
        <Badge tone="neutral">{describeType(intl, step)}</Badge>
      </p>
      <StepFacts step={step} steps={body.steps} labels={labels} />
    </div>
  )
}
