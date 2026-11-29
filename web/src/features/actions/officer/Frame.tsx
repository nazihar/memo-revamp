import { useEffect, useId, useRef, type ReactNode, type SyntheticEvent } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'
import { ao } from './messages'

/**
 * The controls a field's problem can move focus to: native fields and buttons (not the kit's hidden inputs beside its
 * radios and checkboxes, which are `aria-hidden`), and the kit's radio that takes the Tab stop.
 */
const CONTROLS =
  'input:not([type="hidden"]):not([aria-hidden="true"]), textarea, select, button, [role="radio"][tabindex="0"]'

/** The control a field's problem moves focus to: the element marked `data-field`, or the first control inside it. */
function controlOf(form: HTMLFormElement, field: string): HTMLElement | null {
  const marked = form.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`)
  if (!marked) return null
  if (marked.matches('input, textarea, select')) return marked
  return marked.querySelector<HTMLElement>(CONTROLS)
}

/**
 * An officer's dialog: the form, its refusal (role alert) and the buttons (the dialog footer's size). A field with a
 * problem takes focus, which then reads its problem; [actions] replaces the one submit button when a form offers two
 * ("Save as draft", "Save and send"). [long] forms are a side sheet on desktop and a tall bottom sheet on phones.
 */
export function OfficerFrame({
  title,
  description,
  busy,
  submit,
  errors,
  refusal,
  onClose,
  onSubmit,
  actions,
  long,
  destructive,
  children,
}: {
  title: string
  description?: string | undefined
  busy: boolean
  submit?: string
  errors: Record<string, string>
  refusal?: string | undefined
  onClose: () => void
  onSubmit: (e: SyntheticEvent) => void
  actions?: (formId: string) => ReactNode
  long?: boolean
  destructive?: boolean
  children: ReactNode
}) {
  const intl = useIntl()
  const formId = useId()
  const form = useRef<HTMLFormElement>(null)
  const first = Object.keys(errors)[0]
  useEffect(() => {
    if (first && form.current) controlOf(form.current, first)?.focus()
  }, [first, errors])
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={title}
      description={description}
      {...(long ? { side: 'end' as const } : {})}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            {intl.formatMessage(ao.cancel)}
          </Button>
          {actions ? (
            actions(formId)
          ) : (
            <Button type="submit" form={formId} variant={destructive ? 'destructive' : 'default'} disabled={busy}>
              {submit}
            </Button>
          )}
        </>
      }
    >
      <form ref={form} id={formId} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {children}
        {refusal ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {refusal}
          </p>
        ) : null}
      </form>
    </Dialog>
  )
}

/**
 * A set of radio choices (the kit's RadioGroup, redesign E02 T6c) under a visible label that names the group:
 * [before] sits between the label and the choices, [after] under them (a hint or a problem). The wrapper carries
 * [field] (`data-field`), so a problem there moves focus to the chosen radio, or the first.
 */
export function ChoiceGroup<V extends string>({
  label,
  labelClassName,
  field,
  describedBy,
  value,
  onValueChange,
  className,
  before,
  after,
  children,
}: {
  label: ReactNode
  labelClassName?: string
  field?: string
  describedBy?: string
  value: V | undefined
  onValueChange: (value: V) => void
  /** The choices' layout (a column by default). */
  className?: string
  before?: ReactNode
  after?: ReactNode
  children: ReactNode
}) {
  const labelId = useId()
  return (
    <div data-field={field} className="flex flex-col gap-2">
      <div id={labelId} className={labelClassName ?? 'mb-1 text-sm font-medium'}>
        {label}
      </div>
      {before}
      <RadioGroup
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        value={value ?? null}
        onValueChange={(next) => {
          onValueChange(String(next) as V)
        }}
        className={cn('flex flex-col gap-2', className)}
      >
        {children}
      </RadioGroup>
      {after}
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
