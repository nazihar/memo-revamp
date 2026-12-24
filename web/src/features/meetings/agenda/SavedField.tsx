import { useEffect, useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { Field } from '@/components/ui/field'
import { all, atMost, formatFormError, required as isRequired } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useBuilder } from './useBuilder'

/** How long typing pauses before it is saved; leaving the field saves at once. */
export const SAVE_PAUSE_MS = 900

/**
 * A text that saves by itself (feature updates, item 30): after a pause in typing, on leaving the field, and when the
 * item is closed under it. A text that cannot be saved (empty where one is needed, too long, refused) stays, with the
 * reason under it, and the page asks before it is lost. While nothing is being typed it follows [value]: Undo, or
 * someone else's change.
 */
export function SavedField({
  label,
  hint,
  value,
  onSave,
  required = false,
  max,
  rows,
}: {
  label: string
  hint?: string
  value: string
  /** Saves [text]; answers the refusal in words. [visit] is the same for one stay in the field, for one step of Undo. */
  onSave: (text: string, visit: string) => Promise<string | undefined>
  required?: boolean
  max: number
  /** A text of several lines. */
  rows?: number
}) {
  const intl = useIntl()
  const { setUnsaved } = useBuilder()
  const id = useId()
  const [text, setText] = useState(value)
  const [known, setKnown] = useState(value)
  const [refusal, setRefusal] = useState<string>()
  const visits = useRef(0)
  const sending = useRef<string>(undefined)
  if (value !== known) {
    // The saved value changed: shown, unless something else has been typed since.
    setKnown(value)
    if (text.trim() === known.trim()) setText(value)
  }
  const problem = (candidate: string) =>
    formatFormError(intl, (required ? all(isRequired, atMost(max)) : atMost(max))({ value: candidate.trim() }))
  const dirty = text.trim() !== value.trim()
  const error = dirty ? (problem(text) ?? refusal) : undefined

  // What the timers and the goodbye below save: the latest text, whatever render they come from.
  const save = () => {
    const next = text.trim()
    // Leaving the field right after the pause saved it: once is enough.
    if (!dirty || problem(text) || sending.current === next) return
    sending.current = next
    void onSave(next, `${id}-${String(visits.current)}`).then((refused) => {
      if (sending.current === next) sending.current = undefined
      setRefusal(refused)
    })
  }
  const latest = useRef(save)
  useEffect(() => {
    latest.current = save
  })
  useEffect(() => {
    if (!dirty) return
    const timer = window.setTimeout(() => {
      latest.current()
    }, SAVE_PAUSE_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [dirty, text])
  // Closing the item saves what is still waiting for the pause; a text the page asked about was given up.
  const stuck = error !== undefined
  const given = useRef(stuck)
  useEffect(() => {
    given.current = stuck
  }, [stuck])
  useEffect(
    () => () => {
      if (!given.current) latest.current()
    },
    [],
  )
  useEffect(() => {
    setUnsaved(id, stuck, true)
    return () => {
      setUnsaved(id, false)
    }
  }, [setUnsaved, id, stuck])
  // Closing the browser's tab inside the pause would lose it.
  useEffect(() => {
    if (!dirty) return
    const ask = (e: BeforeUnloadEvent) => {
      latest.current()
      e.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('beforeunload', ask)
    }
  }, [dirty])

  const shared = {
    dir: 'auto' as const,
    value: text,
    onChange: (e: { target: { value: string } }) => {
      setText(e.target.value)
      setRefusal(undefined)
    },
    onFocus: () => {
      visits.current += 1
    },
    onBlur: () => {
      latest.current()
    },
  }
  return (
    <Field label={label} hint={hint} error={error} required={required}>
      {(p) => (rows === undefined ? <Input {...p} {...shared} /> : <Textarea {...p} {...shared} rows={rows} />)}
    </Field>
  )
}
