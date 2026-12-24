import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Download, Plus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getImportBatchQueryKey,
  listClassificationLevelsOptions,
  listImportBatchesInfiniteOptions,
  listImportBatchesInfiniteQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { createImportBatch, updateImportBatch } from '@/api/generated/sdk.gen'
import type { ImportBatchSummary, ImportBatchView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { AdminList } from '@/components/admin/AdminList'
import type { DataTableColumn } from '@/components/page/DataTable'
import { useShowMore } from '@/components/page/use-show-more'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import {
  all,
  atMost,
  formatFormError,
  formMessages,
  required,
  useAppForm,
  type FormError,
  type Refusal,
} from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Input } from '@/components/ui/input'
import { newIdempotencyKey } from '@/lib/idempotency'
import { browserTimeZone, timeZoneOptions } from '@/lib/time-zones'
import { answerText } from './codes'
import { stateLabels, stateTone } from './format'
import { im } from './messages'

/** The server's limits on a batch's settings (`ImportBatches`). */
const NAME_MAX = 200
const CODE_MAX = 20
const SOURCE_CODE = /^[A-Z0-9][A-Z0-9-]*$/
const NUMBER_PREFIX = /^[A-Za-z0-9][A-Za-z0-9/._-]*$/

/** A format check: [pattern] or the server's words for [code]. An empty value passes. */
function format(pattern: RegExp, words: () => string) {
  return ({ value }: { value: unknown }): FormError | undefined => {
    const text = typeof value === 'string' ? value.trim() : ''
    return text === '' || pattern.test(text) ? undefined : words()
  }
}

/**
 * `/admin/imports` (ux-review L1, redesign E07 T11): the batches, newest first, each opening its page; New batch and
 * the template, which the empty box offers too. The menu shows it to holders of `memo.import`; the API answers 403 to
 * anyone else.
 */
export function ImportsPage() {
  const intl = useIntl()
  const [adding, setAdding] = useState(false)
  const [words, setWords] = useState('')
  const batches = useShowMore(
    (limit) => listImportBatchesInfiniteOptions({ query: { limit, ...(words ? { q: words } : {}) } }),
    (page) => ({ items: page.batches, next: page.next }),
  )

  const columns: DataTableColumn<ImportBatchSummary>[] = [
    {
      id: 'name',
      phone: 'title',
      header: intl.formatMessage(im.colName),
      cell: ({ row }) => (
        <Link
          to="/admin/imports/$batchId"
          params={{ batchId: row.original.id }}
          className="font-medium underline-offset-4 hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: 'source',
      header: intl.formatMessage(im.colSource),
      cell: ({ row }) => (
        <code dir="ltr" className="font-mono text-xs">
          {row.original.sourceCode}
        </code>
      ),
    },
    {
      id: 'state',
      phone: 'badge',
      header: intl.formatMessage(im.colState),
      cell: ({ row }) => (
        <Badge tone={stateTone[row.original.state]}>{intl.formatMessage(stateLabels[row.original.state])}</Badge>
      ),
    },
    {
      id: 'updated',
      phoneLabel: true,
      header: intl.formatMessage(im.colUpdated),
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground tabular-nums">
          {intl.formatDate(row.original.updatedAt, { dateStyle: 'medium', timeStyle: 'short' })}
        </span>
      ),
    },
  ]

  const template = (
    <Button variant="outline" render={<a href="/api/v1/admin/imports/template" download />}>
      <Download aria-hidden="true" />
      {intl.formatMessage(im.template)}
    </Button>
  )
  const newBatch = (testId?: string) => (
    <Button
      data-testid={testId}
      onClick={() => {
        setAdding(true)
      }}
    >
      <Plus aria-hidden="true" />
      {intl.formatMessage(im.newBatch)}
    </Button>
  )

  return (
    <section aria-labelledby="imports-title">
      <PageHeader
        title={<span id="imports-title">{intl.formatMessage(im.title)}</span>}
        description={intl.formatMessage(im.lead)}
        actions={
          <>
            {template}
            {newBatch('imports-new')}
          </>
        }
      />
      <AdminList
        caption={intl.formatMessage(im.caption)}
        columns={columns}
        getRowId={(row) => row.id}
        {...batches.table}
        filter={{
          label: intl.formatMessage(im.search),
          placeholder: intl.formatMessage(im.searchPlaceholder),
          value: words,
          onValueChange: setWords,
        }}
        results={batches.query.data?.pages[0]?.total ?? undefined}
        note={intl.formatMessage(im.listNote)}
        empty={{
          title: intl.formatMessage(im.empty),
          description: intl.formatMessage(im.emptyText),
          action: (
            <>
              {template}
              {newBatch()}
            </>
          ),
        }}
        noMatch={{ title: intl.formatMessage(im.noMatch), description: intl.formatMessage(im.noMatchText) }}
      />
      {adding ? (
        <BatchSettingsDialog
          onClose={() => {
            setAdding(false)
          }}
        />
      ) : null}
    </section>
  )
}

/**
 * New batch (ux-review L2), or the settings of an existing one ([batch]): name, source code, time zone, the default
 * level for blank cells and the number prefix. Changing settings sends the batch back to "needs a new dry run".
 */
export function BatchSettingsDialog({
  batch,
  onClose,
  onSaved,
}: {
  batch?: ImportBatchView
  onClose: () => void
  onSaved?: (saved: ImportBatchView) => void
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const levels = useQuery(listClassificationLevelsOptions())
  const [key] = useState(() => newIdempotencyKey())
  const form = useAppForm({
    defaultValues: {
      name: batch?.name ?? '',
      sourceCode: batch?.sourceCode ?? '',
      timeZone: batch?.timeZone ?? browserTimeZone(),
      defaultClassificationId: batch?.defaultClassificationId ?? '',
      numberPrefix: batch?.numberPrefix ?? '',
    },
  })

  const save = async (value: typeof form.state.values): Promise<Refusal | undefined> => {
    const body = {
      name: value.name.trim(),
      sourceCode: value.sourceCode.trim(),
      timeZone: value.timeZone,
      defaultClassificationId: value.defaultClassificationId || null,
      numberPrefix: value.numberPrefix.trim() || null,
    }
    try {
      if (batch) {
        const saved = await updateImportBatch({
          path: { id: batch.id },
          headers: { 'If-Match': `"${String(batch.version)}"` },
          body,
          throwOnError: true,
        })
        queryClient.setQueryData(getImportBatchQueryKey({ path: { id: batch.id } }), saved.data)
        onSaved?.(saved.data)
      } else {
        const created = await createImportBatch({ headers: { 'Idempotency-Key': key }, body, throwOnError: true })
        await queryClient.invalidateQueries({ queryKey: listImportBatchesInfiniteQueryKey() })
        await navigate({ to: '/admin/imports/$batchId', params: { batchId: created.data.id } })
      }
      return undefined
    } catch (error) {
      // A refusal stays in the dialog (Rules §6): on its field when the server names one, else in the "Not done" alert.
      const problem: Problem | undefined = isProblem(error) ? error : undefined
      if (problem?.errors?.length) {
        return {
          fields: Object.fromEntries(
            problem.errors.map(
              (e) =>
                [
                  e.field,
                  e.code === 'TOO_LONG'
                    ? (formatFormError(intl, { ...formMessages.atMost, values: { max: NAME_MAX } }) ?? e.message)
                    : e.code
                      ? answerText(intl, e.code)
                      : e.message,
                ] as const,
            ),
          ),
        }
      }
      if (problem?.status === 412) return intl.formatMessage(im.conflict)
      return problem?.reason ? answerText(intl, problem.reason) : intl.formatMessage(im.failed)
    }
  }

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(batch ? im.settingsTitle : im.newTitle)}
      description={intl.formatMessage(batch ? im.settingsLead : im.newLead)}
      submitLabel={intl.formatMessage(batch ? im.save : im.create)}
      cancelLabel={intl.formatMessage(im.cancel)}
      onSubmit={save}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: all(required, atMost(NAME_MAX)) }}>
        {(field) => <field.TextField label={intl.formatMessage(im.name)} required />}
      </form.AppField>
      <form.AppField
        name="sourceCode"
        validators={{
          onDynamic: all(
            required,
            atMost(CODE_MAX),
            format(SOURCE_CODE, () => answerText(intl, 'SOURCE_CODE_INVALID')),
          ),
        }}
      >
        {(field) => (
          <field.CustomField
            label={intl.formatMessage(im.sourceCode)}
            hint={intl.formatMessage(im.sourceCodeHint)}
            required
          >
            {(p) => (
              <Input
                {...p}
                name={field.name}
                dir="ltr"
                className="w-48 uppercase"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  field.handleChange(e.target.value.toUpperCase())
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField name="timeZone" validators={{ onDynamic: required }}>
        {(field) => (
          // Hundreds of time zones, each with its offset: a Combobox to type into (lib/time-zones, shared with
          // Language and terms; redesign E07 T10 and T11).
          <field.ComboboxField
            label={intl.formatMessage(im.timeZone)}
            required
            options={timeZoneOptions(field.state.value)}
            searchLabel={intl.formatMessage(im.searchTimeZones)}
            emptyText={intl.formatMessage(im.noTimeZones)}
          />
        )}
      </form.AppField>
      <form.AppField name="defaultClassificationId">
        {(field) => (
          // The organisation's own levels: a Combobox whose first choice, "No default", is the empty value, so it is
          // rendered here rather than through ComboboxField (which shows '' as nothing chosen).
          <field.CustomField label={intl.formatMessage(im.defaultClassification)}>
            {(p) => (
              <ComboboxSelect
                {...p}
                value={field.state.value}
                onValueChange={(next) => {
                  field.handleChange(next ?? '')
                  field.handleBlur()
                }}
                options={[
                  { value: '', label: intl.formatMessage(im.noDefault) },
                  ...(levels.data ?? []).map((level) => ({ value: level.id, label: level.name })),
                ]}
                searchLabel={intl.formatMessage(im.searchClassifications)}
                emptyText={intl.formatMessage(im.noClassifications)}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField
        name="numberPrefix"
        validators={{
          onDynamic: all(
            atMost(CODE_MAX),
            format(NUMBER_PREFIX, () => answerText(intl, 'NUMBER_PREFIX_INVALID')),
          ),
        }}
      >
        {(field) => (
          <field.CustomField
            label={intl.formatMessage(im.numberPrefix)}
            hint={intl.formatMessage(im.numberPrefixHint)}
            optional
          >
            {(p) => (
              <Input
                {...p}
                name={field.name}
                dir="ltr"
                className="w-48"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  field.handleChange(e.target.value)
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
    </FormDialog>
  )
}
