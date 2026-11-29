import { useId, type ReactNode } from 'react'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'

/**
 * Two to four choices that stay in view (Rules §1; redesign E02 T6a, where it replaced native selects and radios): the
 * kit's RadioGroup under a visible label that names it. `inline` lays the choices out in a row, for a form row that
 * ends in a button ("Add a: Person · Position · Role").
 */
export function ChoiceRadios<V extends string>({
  label,
  value,
  onValueChange,
  options,
  inline = false,
  disabled,
  required,
  className,
}: {
  label: ReactNode
  value: V
  onValueChange: (value: V) => void
  options: readonly { value: V; label: ReactNode }[]
  inline?: boolean
  disabled?: boolean
  required?: boolean
  className?: string
}) {
  const id = useId()
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span id={id} className="text-sm leading-snug font-medium">
        {label}
      </span>
      <RadioGroup
        aria-labelledby={id}
        aria-required={required ? true : undefined}
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          onValueChange(next as V)
        }}
        className={inline ? 'flex min-h-8 w-auto flex-wrap items-center gap-x-4 gap-y-1' : undefined}
      >
        {options.map((o) => (
          <label key={o.value} className="flex items-center gap-2 text-sm">
            <RadioGroupItem value={o.value} />
            {o.label}
          </label>
        ))}
      </RadioGroup>
    </div>
  )
}
