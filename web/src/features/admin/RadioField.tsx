// A labelled RadioGroup for the administration pages (redesign E02 T6b): 2–4 choices that should stay in view (Rules
// §1, design §5), where the pages had a native <select>. The kit's RadioGroup takes no `Field` (a <label for> cannot
// name a group), so this gives it the same parts: a visible label naming the group, an optional hint and error
// describing it, and one labelled radio per choice. Arrow keys move and choose; Tab leaves the group.
import { useId, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'

export interface RadioChoice<V extends string> {
  value: V
  label: ReactNode
  disabled?: boolean
}

export function RadioField<V extends string>({
  label,
  hint,
  error,
  required,
  value,
  onValueChange,
  options,
  disabled,
  inline = false,
  className,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  required?: boolean
  value: V | null
  onValueChange: (value: V) => void
  options: readonly RadioChoice<V>[]
  disabled?: boolean
  /** The choices on one line (they wrap at narrow widths) instead of one under another. */
  inline?: boolean
  className?: string
}) {
  const id = useId()
  const labelId = `${id}-label`
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  return (
    <div data-slot="radio-field" className={cn('flex flex-col gap-1.5', className)}>
      <div id={labelId} className="text-sm leading-snug font-medium">
        {label}
      </div>
      <RadioGroup
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        aria-required={required ? true : undefined}
        value={value}
        onValueChange={(next) => {
          onValueChange(next as V)
        }}
        disabled={disabled}
        className={cn(inline ? 'flex flex-wrap gap-x-5 gap-y-2' : 'gap-2')}
      >
        {options.map((o) => (
          <Label key={o.value} className="font-normal">
            <RadioGroupItem value={o.value} disabled={o.disabled} />
            {o.label}
          </Label>
        ))}
      </RadioGroup>
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
