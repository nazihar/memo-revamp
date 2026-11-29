import { useId, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'

/**
 * A set of radio choices (the kit's RadioGroup, redesign E02 T6c) under a visible label that names the group:
 * [before] sits between the label and the choices, [after] under them (a hint). [error] is said under them and marks
 * the set as a field with a problem (`data-slot="field"`, `data-invalid`), so the form moves focus to it.
 */
export function ChoiceGroup<V extends string>({
  label,
  labelClassName,
  describedBy,
  value,
  onValueChange,
  error,
  className,
  before,
  after,
  children,
}: {
  label: ReactNode
  labelClassName?: string
  describedBy?: string
  value: V | undefined
  onValueChange: (value: V) => void
  error?: string | undefined
  /** The choices' layout (a column by default). */
  className?: string
  before?: ReactNode
  after?: ReactNode
  children: ReactNode
}) {
  const labelId = useId()
  const errorId = useId()
  const described = [describedBy, error ? errorId : undefined].filter(Boolean).join(' ') || undefined
  return (
    <div data-slot="field" data-invalid={error ? '' : undefined} className="flex flex-col gap-2">
      <div id={labelId} className={labelClassName ?? 'mb-1 text-sm font-medium'}>
        {label}
      </div>
      {before}
      <RadioGroup
        aria-labelledby={labelId}
        aria-describedby={described}
        value={value ?? null}
        onValueChange={(next) => {
          onValueChange(String(next) as V)
        }}
        className={cn('flex flex-col gap-2', className)}
      >
        {children}
      </RadioGroup>
      {after}
      {error ? (
        <p id={errorId} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/** One choice in a [ChoiceGroup]: a bordered box that is the radio's label. */
export function Choice({ value, children }: { value: string; children: ReactNode }) {
  return (
    <Label className="cursor-pointer gap-3 rounded-md border px-3 py-2 font-normal has-[[data-checked]]:border-primary">
      <RadioGroupItem value={value} />
      <span>{children}</span>
    </Label>
  )
}
