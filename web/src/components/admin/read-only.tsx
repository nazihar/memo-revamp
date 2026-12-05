// Read-only mode (redesign E07 T1, Rules §9 "Read-only"): a version in review or published, a built-in role, a batch
// that is closed. Controls stay where they are but greyed (subtle background, muted text, the not-allowed cursor); add
// and remove buttons are hidden rather than disabled; a note says why nothing can change and what to do instead.
//
// - `ReadOnlyProvider editable={…}` says it once for a part of the page; `useEditable()` reads it.
// - `ReadOnlyFieldset` disables the native controls inside (inputs, textareas, buttons) and greys them. Base UI's
//   controls (Checkbox, Switch, RadioGroup, Select, Combobox) ignore a fieldset (components/README.md): give each
//   `disabled={!editable}` from `useEditable()`.
// - `EditOnly` renders its children only while editable: Add, Remove, Move up and down.
// - `ReadOnlyNote` is the sentence, part of the page from the start (no live region).
import { Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { EditableContext, useEditable } from './read-only-context'

export function ReadOnlyProvider({ editable, children }: { editable: boolean; children: ReactNode }) {
  return <EditableContext.Provider value={editable}>{children}</EditableContext.Provider>
}

/** A fieldset with no border that disables and greys the native controls inside while not editable. */
export function ReadOnlyFieldset({
  children,
  className,
  legend,
}: {
  children: ReactNode
  className?: string
  /** A visually hidden name for the group, when the fields need one. */
  legend?: string
}) {
  const editable = useEditable()
  return (
    <fieldset
      disabled={!editable}
      data-read-only={editable ? undefined : ''}
      className={cn('m-0 min-w-0 border-0 p-0', className)}
    >
      {legend ? <legend className="sr-only">{legend}</legend> : null}
      {children}
    </fieldset>
  )
}

/** Its children only while editable: the add, remove and move buttons (hidden, not disabled). */
export function EditOnly({ children }: { children: ReactNode }) {
  return useEditable() ? <>{children}</> : null
}

/** Why nothing can change, and what to do instead. */
export function ReadOnlyNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p data-slot="read-only-note" className={cn('flex items-start gap-2 text-sm text-muted-foreground', className)}>
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}
