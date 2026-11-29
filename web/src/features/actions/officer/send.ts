import { useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { formatFormError, type Refusal } from '@/components/ui/form'
import { useTerms } from '@/features/terms/terms'
import { newIdempotencyKey } from '@/lib/idempotency'
import { staleRefusal } from '../problems'
import { officerFieldProblems, officerRefusal } from './problems'

/** A refused request's problems by field, in words. */
export type FieldWords = (problem: unknown) => Record<string, string>

/**
 * Sending one action form (redesign E02 T6c: the dialogs are the kit's FormDialog on TanStack Form): one idempotency
 * key per dialog (a double click or a retry acts once), a problem at one of [shown] (the dialog's own fields) goes under
 * that field, anything else to the "Not done" alert in words, and a lost race is reported to [onStale] so the page
 * reloads. [run] resolves to nothing when the change went through, else to the refusal the form shows.
 */
export function useActionSend({
  onStale,
  fieldWords,
  refusalWords,
}: {
  onStale?: (() => void) | undefined
  /** The officers' field words by default. */
  fieldWords?: FieldWords
  /** The officers' refusal words by default. */
  refusalWords?: (problem: unknown) => string
} = {}) {
  const intl = useIntl()
  const terms = useTerms()
  const [key] = useState(() => newIdempotencyKey())
  const run = async (
    shown: readonly string[],
    call: (headers: { 'Idempotency-Key': string }) => Promise<void>,
  ): Promise<Refusal | undefined> => {
    try {
      await call({ 'Idempotency-Key': key })
      return undefined
    } catch (problem) {
      if (staleRefusal(problem)) onStale?.()
      const words = fieldWords ?? ((p: unknown) => officerFieldProblems(intl, terms, p))
      const fields = Object.fromEntries(Object.entries(words(problem)).filter(([field]) => shown.includes(field)))
      if (Object.keys(fields).length) return { fields }
      return refusalWords ? refusalWords(problem) : officerRefusal(intl, terms, problem)
    }
  }
  return { intl, terms, run }
}

/** A form field's first problem in words (`field.state.meta.errors`), for the parts this folder draws itself. */
export function problemOf(intl: IntlShape, errors: readonly unknown[]): string | undefined {
  return formatFormError(intl, errors[0])
}
