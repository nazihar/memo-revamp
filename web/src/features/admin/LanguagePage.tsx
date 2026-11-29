import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getTenantPreferencesOptions,
  getTenantPreferencesQueryKey,
  getTermsOptions,
  getTermsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { updateTenantPreferences, updateTerms } from '@/api/generated/sdk.gen'
import type { Terms, TenantPreferencesView } from '@/api/generated/types.gen'
import { problemType, PROBLEM, type Problem } from '@/api/http'
import { FormGrid, FormPage } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Field } from '@/components/ui/field'
import { defaultRefusal, required, useAppForm } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { useToast } from '@/components/ui/toast-context'
import { TERMS, type TermKey } from '@/features/terms/terms'
import { am, amv } from './admin-messages'
import { TableScroll } from '@/components/page/TableScroll'

const LANGUAGES = ['en', 'ar'] as const
type Language = (typeof LANGUAGES)[number]

/** Languages whose messages agree with a term's gender (ADR-0032). */
const GENDERED: readonly Language[] = ['ar']

const termLabels = {
  unit: am.termUnit,
  position: am.termPosition,
  memo: am.termMemo,
  forum: am.termForum,
} satisfies Record<TermKey, unknown>

function nativeName(code: string): string {
  return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code
}

/** Each language by its own name: a fixed list, so a Select (redesign E02 T6b, design §5). */
function languageOptions() {
  return LANGUAGES.map((code) => ({ value: code, label: nativeName(code) }))
}

/** `/admin/language` (design E07 §7): default language and time zone, and the organisation's own terms per language. */
export function LanguagePage() {
  const intl = useIntl()
  const preferences = useQuery(getTenantPreferencesOptions())
  const [language, setLanguage] = useState<Language>('en')
  const terms = useQuery(getTermsOptions({ query: { locale: language } }))
  return (
    <section aria-labelledby="language-title" className="flex flex-col gap-8">
      <PageHeader
        title={<span id="language-title">{intl.formatMessage(am.languageTitle)}</span>}
        description={intl.formatMessage(am.languageLead)}
      />
      {preferences.isPending ? (
        <LoadingState rows={2} />
      ) : preferences.isError ? (
        <ErrorState onRetry={() => void preferences.refetch()} />
      ) : (
        <PreferencesForm key={preferences.data.version} view={preferences.data} />
      )}
      <section aria-labelledby="terms-title" className="flex max-w-3xl flex-col gap-3">
        <h2 id="terms-title" className="text-lg font-semibold">
          {intl.formatMessage(am.termsTitle)}
        </h2>
        <p className="text-sm text-muted-foreground">{intl.formatMessage(am.termsLead)}</p>
        <div className="max-w-xs">
          <Field label={intl.formatMessage(am.termsLanguage)}>
            {(p) => (
              <SimpleSelect<Language> {...p} value={language} onValueChange={setLanguage} options={languageOptions()} />
            )}
          </Field>
        </div>
        {terms.isPending ? (
          <LoadingState rows={3} />
        ) : terms.isError ? (
          <ErrorState onRetry={() => void terms.refetch()} />
        ) : (
          <TermsForm key={`${language}-${String(terms.data.version)}`} language={language} view={terms.data} />
        )}
      </section>
    </section>
  )
}

function PreferencesForm({ view }: { view: TenantPreferencesView }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: { locale: view.preferences.locale, timeZone: view.preferences.timeZone } })
  const refresh = () => queryClient.invalidateQueries({ queryKey: getTenantPreferencesQueryKey() })
  return (
    <FormPage
      form={form}
      className="flex max-w-2xl flex-col gap-4"
      submitLabel={intl.formatMessage(am.save)}
      problemMessage={(err) => {
        void refresh()
        return problemType(err) === PROBLEM.conflict ? intl.formatMessage(am.stale) : defaultRefusal(intl, err)
      }}
      onSubmit={async (value) => {
        await updateTenantPreferences({
          headers: { 'If-Match': `"${String(view.version)}"` },
          body: { locale: value.locale, timeZone: value.timeZone.trim() },
          throwOnError: true,
        })
        toast.show(intl.formatMessage(am.saved))
        await refresh()
      }}
    >
      <FormGrid>
        <form.AppField name="locale" validators={{ onDynamic: required }}>
          {(field) => (
            <field.SelectField label={intl.formatMessage(am.defaultLanguage)} required options={languageOptions()} />
          )}
        </form.AppField>
        <form.AppField name="timeZone" validators={{ onDynamic: required }}>
          {(field) => <field.TextField label={intl.formatMessage(am.timeZone)} required />}
        </form.AppField>
      </FormGrid>
    </FormPage>
  )
}

interface Row {
  one: string
  other: string
  gender: string
}

function TermsForm({ language, view }: { language: Language; view: Terms }) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const gendered = GENDERED.includes(language)
  const form = useAppForm({
    defaultValues: Object.fromEntries(
      TERMS.map((term) => {
        const saved = view.terms.find((t) => t.term === term)
        return [term, { one: saved?.one ?? '', other: saved?.other ?? '', gender: saved?.gender ?? 'masculine' }]
      }),
    ) as Record<TermKey, Row>,
  })
  // A refusal names terms[i].one for the i-th filled row. The table's cells have no visible labels to put a message
  // under, so it shows beside the term's name, with the "Not done" alert above the buttons.
  const [errors, setErrors] = useState<Record<string, string>>({})
  const refresh = () => queryClient.invalidateQueries({ queryKey: getTermsQueryKey({ query: { locale: language } }) })
  return (
    <FormPage
      form={form}
      className="flex flex-col gap-4"
      submitLabel={intl.formatMessage(am.saveTerms)}
      onSubmit={async (rows) => {
        setErrors({})
        const filled = TERMS.filter((t) => rows[t].one.trim() !== '' || rows[t].other.trim() !== '')
        try {
          await updateTerms({
            headers: { 'If-Match': `"${String(view.version)}"` },
            body: {
              locale: language,
              terms: filled.map((term) => ({
                term,
                one: rows[term].one.trim(),
                other: rows[term].other.trim(),
                gender: gendered ? rows[term].gender : undefined,
              })),
            },
            throwOnError: true,
          })
        } catch (err) {
          void refresh()
          if (problemType(err) === PROBLEM.conflict) return intl.formatMessage(am.stale)
          const problems = (err as Problem).errors ?? []
          if (problems.length === 0) return defaultRefusal(intl, err)
          setErrors(
            Object.fromEntries(
              problems.map((p) => {
                const index = /terms\[(\d+)]/.exec(p.field)?.[1]
                const term = index === undefined ? undefined : filled[Number(index)]
                return [term ?? p.field, p.message]
              }),
            ),
          )
          return intl.formatMessage(am.invalid)
        }
        toast.show(intl.formatMessage(am.saved))
        await refresh()
      }}
    >
      <TableScroll>
        <table className="w-full text-sm">
          <caption className="sr-only">{intl.formatMessage(am.termsCaption)}</caption>
          <thead>
            <tr className="text-start text-muted-foreground">
              <th scope="col" className="py-2 pe-3 text-start font-medium">
                {intl.formatMessage(am.colTerm)}
              </th>
              <th scope="col" className="py-2 pe-3 text-start font-medium">
                {intl.formatMessage(am.colOne)}
              </th>
              <th scope="col" className="py-2 pe-3 text-start font-medium">
                {intl.formatMessage(am.colOther)}
              </th>
              {gendered ? (
                <th scope="col" className="py-2 text-start font-medium">
                  {intl.formatMessage(am.colGender)}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {TERMS.map((term) => {
              const label = intl.formatMessage(termLabels[term])
              const cell = (column: string) => intl.formatMessage(amv.termCell, { term: label, column })
              return (
                <tr key={term} className="border-t align-top">
                  <th scope="row" className="py-2 pe-3 text-start font-medium">
                    {label}
                    {errors[term] ? (
                      <p role="alert" className="mt-1 text-xs font-normal text-destructive">
                        {errors[term]}
                      </p>
                    ) : null}
                  </th>
                  {(['one', 'other'] as const).map((key) => (
                    <td key={key} className="py-2 pe-3">
                      <form.Field name={`${term}.${key}`}>
                        {(field) => (
                          <Input
                            aria-label={cell(intl.formatMessage(key === 'one' ? am.colOne : am.colOther))}
                            name={field.name}
                            value={field.state.value}
                            maxLength={40}
                            onChange={(e) => {
                              field.handleChange(e.target.value)
                            }}
                          />
                        )}
                      </form.Field>
                    </td>
                  ))}
                  {gendered ? (
                    <td className="py-2">
                      <form.Field name={`${term}.gender`}>
                        {(field) => (
                          <SimpleSelect
                            aria-label={cell(intl.formatMessage(am.colGender))}
                            value={field.state.value}
                            onValueChange={(value) => {
                              field.handleChange(value)
                            }}
                            options={[
                              { value: 'masculine', label: intl.formatMessage(am.masculine) },
                              { value: 'feminine', label: intl.formatMessage(am.feminine) },
                            ]}
                          />
                        )}
                      </form.Field>
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </TableScroll>
    </FormPage>
  )
}
