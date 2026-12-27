import { useId, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import type { FieldControlProps } from '@/components/ui/field'
import { controlClassName } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/** One line of the list under a [SuggestInput]. */
export interface Suggestion {
  key: string
  /** What the option is called, for a screen reader and for tests: the label's words. */
  name: string
  label: ReactNode
  detail?: ReactNode
  icon?: ReactNode
  onPick: () => void
}

/**
 * A text field with a list of suggestions under it (feature updates, item 30: "Add item", "Who presents it" and "Only
 * these people"). The words typed are an answer of their own, so it is not the kit's Combobox, whose field sits in a popup
 * and only filters. The WAI-ARIA combobox pattern: focus stays in the field, the arrows move through the list (named by
 * `aria-activedescendant`), Enter takes the marked line, or [onEnter] when none is marked; Escape is [onEscape]'s, or
 * closes the list.
 *
 * The list lies over what is under it ([inFlow] puts it in the page instead, for phones, where the buttons follow it), so
 * a press on something below never lands on a line that has just moved.
 */
export function SuggestInput({
  control,
  label,
  value,
  onValueChange,
  suggestions,
  heading,
  status,
  markFirst = false,
  inFlow = false,
  placeholder,
  before,
  className,
  boxClassName,
  onEnter,
  onEscape,
  ref,
}: {
  /** What a `Field` hands its control: the id and the wiring of the hint and the error. */
  control?: FieldControlProps
  /** The field's name where no `Field` gives it one. */
  label?: string
  value: string
  onValueChange: (text: string) => void
  suggestions: Suggestion[]
  /** A line above the list ("Or pick one"). */
  heading?: string
  /** Said in place of, or above, the list ("Searching…"); read out politely. */
  status?: string | undefined
  /** The first line is marked while something is typed, so Enter takes it. */
  markFirst?: boolean
  inFlow?: boolean
  placeholder?: string
  /** Chips before the field, inside its box. */
  before?: ReactNode
  className?: string
  boxClassName?: string
  onEnter?: () => void
  onEscape?: () => void
  ref?: Ref<HTMLInputElement>
}) {
  const own = useId()
  const listId = `${own}-list`
  const [focused, setFocused] = useState(false)
  const [closed, setClosed] = useState(false)
  // The line the arrows are on; undefined until they are used, when the first one may be marked.
  const [moved, setMoved] = useState<number>()
  const typed = value.trim() !== ''
  const at = moved !== undefined && moved < suggestions.length ? moved : markFirst && typed ? 0 : -1
  const shown = focused && !closed && (suggestions.length > 0 || Boolean(status))
  const listed = shown && suggestions.length > 0
  const active = listed ? suggestions[at] : undefined
  const optionId = (key: string) => `${own}-${key}`

  const pick = (suggestion: Suggestion) => {
    setMoved(undefined)
    suggestion.onPick()
  }
  const step = (by: 1 | -1) => {
    setClosed(false)
    if (!suggestions.length) return
    const next = at < 0 ? (by === 1 ? 0 : suggestions.length - 1) : (at + by + suggestions.length) % suggestions.length
    setMoved(next)
    const key = suggestions[next]?.key
    const line = key === undefined ? null : document.getElementById(optionId(key))
    // jsdom has no scrollIntoView.
    if (line && 'scrollIntoView' in line) line.scrollIntoView({ block: 'nearest' })
  }
  const press = (e: KeyboardEvent<HTMLInputElement>) => {
    // An input method is still composing the word: its Enter and Escape are its own.
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      step(e.key === 'ArrowDown' ? 1 : -1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (active) pick(active)
      else onEnter?.()
    } else if (e.key === 'Escape' && (onEscape || shown)) {
      // The dialog or panel around it stays open.
      e.preventDefault()
      e.stopPropagation()
      if (onEscape) onEscape()
      else setClosed(true)
    }
  }

  const field = (
    <input
      {...control}
      ref={ref}
      type="text"
      dir="auto"
      role="combobox"
      autoComplete="off"
      aria-label={label}
      aria-autocomplete="list"
      aria-expanded={listed}
      aria-controls={listed ? listId : undefined}
      aria-activedescendant={active ? optionId(active.key) : undefined}
      placeholder={placeholder}
      value={value}
      onChange={(e) => {
        setClosed(false)
        setMoved(undefined)
        onValueChange(e.target.value)
      }}
      onFocus={() => {
        setFocused(true)
        setClosed(false)
      }}
      onBlur={() => {
        setFocused(false)
        setMoved(undefined)
      }}
      onClick={() => {
        setClosed(false)
      }}
      onKeyDown={press}
      className={
        before === undefined
          ? cn(controlClassName, className)
          : cn(
              'min-h-6 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground touch:min-h-9 touch:text-base',
              className,
            )
      }
    />
  )
  return (
    <div className={cn('relative min-w-0', boxClassName)}>
      {before === undefined ? (
        field
      ) : (
        <div
          data-slot="chips-box"
          className={cn(
            'flex min-h-8 w-full flex-wrap items-center gap-1.5 rounded-md border border-input bg-card px-2 py-1 focus-within:border-ring focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring touch:min-h-11',
            control?.['aria-invalid'] && 'border-destructive',
          )}
        >
          {before}
          {field}
        </div>
      )}
      {shown ? (
        <div
          className={cn(
            'flex flex-col overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md',
            inFlow ? 'mt-1.5' : 'absolute inset-x-0 top-full z-20 mt-1.5 min-w-64',
          )}
          // A press on the list leaves the focus, and the keyboard of a phone, with the field.
          onPointerDown={(e) => {
            e.preventDefault()
          }}
          onMouseDown={(e) => {
            e.preventDefault()
          }}
        >
          {heading && suggestions.length ? (
            <p className="px-3 pt-2.5 pb-1 text-meta text-muted-foreground">{heading}</p>
          ) : null}
          {status ? (
            <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
              {status}
            </p>
          ) : null}
          {suggestions.length ? (
            <ul
              id={listId}
              role="listbox"
              aria-label={heading ?? label ?? placeholder}
              className="max-h-72 overflow-y-auto overscroll-contain"
            >
              {suggestions.map((s, i) => (
                // The keyboard reaches a line through the field (aria-activedescendant), as the pattern has it.
                <li
                  key={s.key}
                  id={optionId(s.key)}
                  role="option"
                  aria-selected={i === at}
                  onClick={() => {
                    pick(s)
                  }}
                  className={cn(
                    'flex cursor-pointer items-start gap-2.5 px-3 py-2 text-sm not-first:border-t hover:bg-accent touch:min-h-11 touch:py-2.5',
                    i === at && 'bg-info-bg hover:bg-info-bg',
                  )}
                >
                  {s.icon ? (
                    <span className="mt-0.5 shrink-0 text-muted-foreground [&_svg]:size-4">{s.icon}</span>
                  ) : null}
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span dir="auto" className="break-words">
                      {s.label}
                    </span>
                    {s.detail ? <span className="text-meta text-muted-foreground">{s.detail}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** [text] with the part that matches [typed] in bold. */
export function Matched({ text, typed }: { text: string; typed: string }) {
  const wanted = typed.trim().toLocaleLowerCase()
  const at = wanted ? text.toLocaleLowerCase().indexOf(wanted) : -1
  if (at < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, at)}
      <strong className="font-semibold">{text.slice(at, at + wanted.length)}</strong>
      {text.slice(at + wanted.length)}
    </>
  )
}
