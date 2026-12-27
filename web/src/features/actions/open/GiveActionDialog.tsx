import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { useIntl } from 'react-intl'
import { listClassificationLevelsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { isProblem } from '@/api/http'
import type { ActionPerson, ActionResponse, GiveActionRequest } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { DatePicker } from '@/components/ui/date-picker'
import { all, atMost, formMessages, notBefore, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { useTerms } from '@/features/terms/terms'
import { ao } from '../officer/messages'
import { ContributorsField } from '../officer/OwnerPicker'
import { officerFieldProblems, officerRefusal } from '../officer/problems'
import { problemOf, useActionSend } from '../officer/send'
import { later, refreshActions, todayIso } from '../officer/shared'
import { om } from './messages'

const TITLE_MAX = 200
const DESCRIPTION_MAX = 4000
const CONTEXT_MAX = 2000

/** The fields the form shows; a problem of any other goes to the "Not done" alert. */
const SHOWN = ['title', 'owner', 'dueDate', 'context', 'description', 'contributors', 'priority', 'classificationId']

const QUICK = [
  [ao.in2Weeks, { days: 14 }],
  [ao.in1Month, { months: 1 }],
] as const

interface Values {
  title: string
  owner: Picked | undefined
  dueDate: string
  context: string
  description: string
  contributors: ActionPerson[]
  priority: 'NORMAL' | 'HIGH'
  classificationId: string
}

const EMPTY: Values = {
  title: '',
  owner: undefined,
  dueDate: '',
  context: '',
  description: '',
  contributors: [],
  priority: 'NORMAL',
  classificationId: '',
}

/**
 * Giving an action without a committee (board `memo-meeting/actions` 1): what is to be done, the owner (any person), the
 * date with two quick picks and what the owner is told; the rest is folded under More. There is no draft: the one button
 * sends it. [give] is the source's own request, [from] names the source under the title, and [notYet] says why it can't
 * give actions yet.
 */
export function GiveActionDialog({
  from,
  notYet,
  give,
  onClose,
  onGiven,
}: {
  from: string
  notYet: string
  give: (headers: { 'Idempotency-Key': string }, body: GiveActionRequest) => Promise<ActionResponse>
  onClose: () => void
  onGiven: (action: ActionResponse, said: string) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const queryClient = useQueryClient()
  const levels = useQuery(listClassificationLevelsOptions())
  const s = useActionSend({
    fieldWords: (problem) => {
      const words = officerFieldProblems(intl, problem)
      const errors = isProblem(problem) ? (problem.errors ?? []) : []
      return errors.some((e) => e.code === 'ORGANISER_NAMED')
        ? { ...words, contributors: intl.formatMessage(om.refusedInvolved) }
        : words
    },
    refusalWords: (problem) => {
      const reason = isProblem(problem) ? problem.reason : undefined
      if (reason === 'NOT_A_PARTY') return intl.formatMessage(om.refusedParty)
      if (reason === 'WRONG_STATE') return notYet
      return officerRefusal(intl, terms, problem)
    },
  })
  const form = useAppForm({ defaultValues: EMPTY })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(om.newTitle)}
      description={from}
      size="list"
      submitLabel={intl.formatMessage(om.send)}
      onClose={onClose}
      onSubmit={(v) =>
        s.run(SHOWN, async (headers) => {
          const action = await give(headers, {
            title: v.title.trim(),
            ...(v.owner ? { ownerId: v.owner.id } : {}),
            dueDate: v.dueDate,
            context: v.context.trim() || null,
            description: v.description.trim() || null,
            contributors: v.contributors.map((c) => c.id),
            priority: v.priority,
            classificationId: v.classificationId || null,
          })
          await refreshActions(queryClient, action.id)
          onGiven(
            action,
            intl.formatMessage(om.sent, { owner: v.owner?.label ?? '', reference: action.reference ?? '' }),
          )
        })
      }
    >
      <form.AppField name="title" validators={{ onDynamic: all(required, atMost(TITLE_MAX)) }}>
        {(field) => <field.TextField label={intl.formatMessage(ao.title)} required />}
      </form.AppField>
      <form.AppField
        name="owner"
        validators={{ onDynamic: ({ value }) => (value ? undefined : formMessages.required) }}
      >
        {(field) => (
          <field.CustomField label={intl.formatMessage(ao.owner)} required>
            {(p) => (
              <PeoplePicker
                {...(p.id ? { id: p.id } : {})}
                kind="user"
                {...(field.state.value ? { value: field.state.value } : {})}
                onChange={(picked) => {
                  field.handleChange(picked)
                }}
                invalid={Boolean(p['aria-invalid'])}
                {...(p['aria-describedby'] ? { describedBy: p['aria-describedby'] } : {})}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField name="dueDate" validators={{ onDynamic: all(required, notBefore(todayIso)) }}>
        {(field) => (
          <field.CustomField label={intl.formatMessage(ao.due)} required>
            {(p) => (
              <div className="flex flex-wrap items-center gap-2">
                <DatePicker
                  {...p}
                  min={todayIso()}
                  className="w-fit max-sm:w-full"
                  value={field.state.value}
                  onChange={(next) => {
                    field.handleChange(next)
                  }}
                />
                {QUICK.map(([label, offset]) => (
                  <Button
                    key={label.id}
                    type="button"
                    variant="outline"
                    className="max-sm:flex-1"
                    onClick={() => {
                      field.handleChange(later(offset))
                    }}
                  >
                    {intl.formatMessage(label)}
                  </Button>
                ))}
              </div>
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField name="context" validators={{ onDynamic: atMost(CONTEXT_MAX) }}>
        {(field) => (
          <field.TextareaField
            label={intl.formatMessage(ao.context)}
            hint={intl.formatMessage(om.toldHint)}
            optional
            rows={3}
          />
        )}
      </form.AppField>
      <details className="group/more rounded-md border">
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-md px-3 py-1.5 text-sm hover:bg-hover touch:min-h-11 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">{intl.formatMessage(om.more)}</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open/more:rotate-180" />
        </summary>
        <div className="flex flex-col gap-4 border-t p-3">
          <form.AppField name="description" validators={{ onDynamic: atMost(DESCRIPTION_MAX) }}>
            {(field) => <field.TextareaField label={intl.formatMessage(ao.description)} optional rows={3} />}
          </form.AppField>
          <form.AppField name="contributors">
            {(field) => (
              <ContributorsField
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                }}
                error={problemOf(intl, field.state.meta.errors)}
              />
            )}
          </form.AppField>
          <form.AppField name="priority">
            {(field) => (
              <field.RadioField
                look="boxed"
                inline
                label={intl.formatMessage(ao.priority)}
                options={(['NORMAL', 'HIGH'] as const).map((p) => ({
                  value: p,
                  label: intl.formatMessage(ao[`priority${p}`]),
                }))}
              />
            )}
          </form.AppField>
          <form.AppField name="classificationId">
            {(field) => (
              <field.CustomField label={intl.formatMessage(ao.level)} hint={intl.formatMessage(ao.levelHint)}>
                {(p) => (
                  <ComboboxSelect
                    {...p}
                    className="w-fit"
                    value={field.state.value}
                    onValueChange={(chosen) => {
                      if (chosen !== null) field.handleChange(chosen)
                    }}
                    options={[
                      { value: '', label: intl.formatMessage(om.levelSource) },
                      ...[...(levels.data ?? [])]
                        .sort((a, b) => a.rank - b.rank)
                        .map((l) => ({ value: l.id, label: l.name })),
                    ]}
                    searchLabel={intl.formatMessage(ao.levelSearch)}
                    emptyText={intl.formatMessage(ao.levelNone)}
                  />
                )}
              </field.CustomField>
            )}
          </form.AppField>
        </div>
      </details>
    </FormDialog>
  )
}
