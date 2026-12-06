import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { TriangleAlert } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { listSavedSearchesQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { createSavedSearch } from '@/api/generated/sdk.gen'
import { isProblem } from '@/api/http'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { type Refusal, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useToast } from '@/components/ui/toast-context'
import { cn } from '@/lib/utils'
import { summaryOf, type NameOf, type SummaryPart } from './search-chips'
import { sm, smv } from './search-messages'
import { criteriaOf, type SearchParams } from './search-params'
import { saveProblem } from './search-problems'

/** The longest name the server keeps (research Q8): the field stops there and counts up to it. */
const NAME_MAX = 100

/**
 * A dialog that asks for a saved search's name (the kit's FormDialog): the name with its "n / 100" counter, then
 * whatever the caller adds. Refusals (a bad name, a change elsewhere) show at the field; [onSave] may answer a refusal
 * of its own to keep the dialog open.
 */
export function NameDialog({
  title,
  description,
  initial = '',
  hint,
  submitLabel,
  onSave,
  onClose,
  children,
}: {
  title: string
  description?: string
  initial?: string
  hint?: string
  submitLabel: string
  onSave: (name: string) => Promise<Refusal | undefined>
  onClose: () => void
  children?: ReactNode
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { name: initial } })
  return (
    <FormDialog
      form={form}
      title={title}
      description={description}
      submitLabel={submitLabel}
      cancelLabel={intl.formatMessage(sm.cancel)}
      problemMessage={(problem) => ({ fields: { name: intl.formatMessage(saveProblem(problem)) } })}
      onSubmit={async ({ name }) => {
        const refusal = await onSave(name.trim())
        if (refusal !== undefined) return refusal
        onClose()
      }}
      onClose={onClose}
    >
      <form.AppField
        name="name"
        validators={{ onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(sm.nameRequired)) }}
      >
        {(field) => (
          <div className="flex flex-col gap-1">
            <field.TextField
              label={intl.formatMessage(sm.name)}
              required
              hint={hint}
              maxLength={NAME_MAX}
              autoComplete="off"
            />
            <p className="text-end text-xs text-muted-foreground tabular-nums">
              {intl.formatMessage(smv.counter, { count: field.state.value.length, max: NAME_MAX })}
            </p>
          </div>
        )}
      </form.AppField>
      {children}
    </FormDialog>
  )
}

/** A search's summary as chips: the words stand out, the order is quieter (design §4.1). */
export function SummaryChips({ parts, labelledBy }: { parts: SummaryPart[]; labelledBy?: string }) {
  return (
    <ul aria-labelledby={labelledBy} className="flex flex-wrap items-center gap-1.5">
      {parts.map((part) => (
        <li
          key={part.key}
          dir="auto"
          className={cn(
            'inline-flex min-h-[1.375rem] items-center rounded-md px-2 text-xs',
            part.look === 'words' && 'bg-muted font-semibold text-foreground',
            part.look === 'filter' && 'border text-foreground/80',
            part.look === 'sort' && 'px-0.5 text-muted-foreground',
          )}
        >
          {part.text}
        </li>
      ))}
    </ul>
  )
}

/**
 * "Save this search" (flow H3, redesign E06 §4.1): the current words, filters and order under a name only the person
 * sees, with "What is saved". At the limit the server refuses (`SAVED_SEARCH_LIMIT`): the dialog says so and links to
 * Saved searches, where one can go (decision 8).
 */
export function SaveSearchDialog({
  params,
  q,
  nameOf,
  onClose,
}: {
  params: SearchParams
  q: string
  nameOf: NameOf
  onClose: () => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [atLimit, setAtLimit] = useState(false)
  const whatId = useId()
  return (
    <NameDialog
      title={intl.formatMessage(sm.saveTitle)}
      hint={intl.formatMessage(sm.privacy)}
      submitLabel={intl.formatMessage(sm.save)}
      onSave={async (name) => {
        try {
          await createSavedSearch({ body: { name, criteria: criteriaOf(params, q) }, throwOnError: true })
        } catch (error) {
          if (isProblem(error) && error.status === 409 && error.reason === 'SAVED_SEARCH_LIMIT') {
            setAtLimit(true)
            // Kept open, with the alert below in place of "Not done".
            return {}
          }
          throw error
        }
        toast.show(intl.formatMessage(sm.saved), 'success', [
          {
            label: intl.formatMessage(sm.viewSaved),
            onClick: () => void navigate({ to: '/search/saved' }),
          },
        ])
        await queryClient.invalidateQueries({ queryKey: listSavedSearchesQueryKey() })
        return undefined
      }}
      onClose={onClose}
    >
      <div className="flex flex-col gap-1.5">
        <p id={whatId} className="text-sm font-medium">
          {intl.formatMessage(sm.whatIsSaved)}
        </p>
        <SummaryChips parts={summaryOf(intl, params, q, nameOf)} labelledBy={whatId} />
        <p className="text-xs text-muted-foreground">{intl.formatMessage(sm.whatIsSavedHint)}</p>
      </div>
      {atLimit ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="flex flex-col items-start gap-1">
            <p>{intl.formatMessage(sm.limit)}</p>
            <Link to="/search/saved" className="font-medium underline underline-offset-4">
              {intl.formatMessage(sm.savedLink)}
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}
    </NameDialog>
  )
}
