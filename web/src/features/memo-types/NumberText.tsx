import { useState, type ComponentProps } from 'react'
import { Input } from '@/components/ui/input'

/**
 * A number typed as text that keeps what was typed (owner feedback 2026-12-19: no number quietly changed to another).
 * It reports `null` for an empty box and `NaN` for text that is not a number, so the editor's checks can say so
 * ("Required.", "Between 1 and 100."), and follows the value when it changes from outside (a reload).
 */
export function NumberText({
  value,
  onChange,
  ...props
}: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: number | null | undefined
  onChange: (value: number | null) => void
}) {
  const shown = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? '' : String(v))
  const [text, setText] = useState(shown(value))
  const [seen, setSeen] = useState(value)
  if (value !== seen && !(Number.isNaN(value) && Number.isNaN(seen))) {
    setSeen(value)
    const typed = text.trim() === '' ? null : Number(text.trim())
    if (typed !== value && !(Number.isNaN(typed) && Number.isNaN(value))) setText(shown(value))
  }
  return (
    <Input
      {...props}
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        const next = e.target.value
        setText(next)
        onChange(next.trim() === '' ? null : Number(next.trim()))
      }}
    />
  )
}
