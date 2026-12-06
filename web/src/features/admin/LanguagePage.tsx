import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import {
  getTenantPreferencesOptions,
  getTenantPreferencesQueryKey,
  getTermsOptions,
  getTermsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { updateTenantPreferences, updateTerms } from '@/api/generated/sdk.gen'
import type { Terms, TenantPreferencesView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { useAdminTabsLook } from '@/components/admin/admin-list-utils'
import { SaveBarForm } from '@/components/admin/SaveBar'
import { UnsavedChangesGuard } from '@/components/page/FormPage'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState } from '@/components/page/States'
import { TableScroll } from '@/components/page/TableScroll'
import { AlertDialog } from '@/components/ui/dialog'
import { defaultRefusal, required, useAppForm, type AppForm, type Refusal } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { termDefaults, TERMS, type TermKey } from '@/features/terms/terms'
import { timeZoneOptions } from '@/lib/time-zones'
import { SettingsCard } from './SettingsCard'
import { sm, smv } from './settings-messages'

const LANGUAGES = ['en', 'ar'] as const
type Language = (typeof LANGUAGES)[number]

/** Languages whose messages agree with a term's gender (ADR-0032). */
const GENDERED: readonly Language[] = ['ar']

const termLabels = {
  unit: sm.termUnit,
  position: sm.termPosition,
  memo: sm.termMemo,
  forum: sm.termForum,
} satisfies Record<TermKey, unknown>

/** A language by its own name, and by the page's when that differs: "العربية (Arabic)" on an English page. */
function languageName(intl: IntlShape, code: Language): string {
  const own = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code
  const page = intl.locale.split('-')[0]
  if (page === code) return own
  const here = new Intl.DisplayNames([intl.locale], { type: 'language' }).of(code) ?? code
  return intl.formatMessage(smv.languageName, { name: own, english: here })
}

/**
 * `/admin/language` (design E07 §4.8): the defaults for new people (language and time zone) and the organisation's
 * own terms per language, each with its own Save bar (D6). One unsaved-changes guard covers both; switching the terms'
 * language with unsaved terms asks first.
 */
export function LanguagePage() {
  const intl = useIntl()
  const preferences = useQuery(getTenantPreferencesOptions())
  const [language, setLanguage] = useState<Language>('en')
  const [switchTo, setSwitchTo] = useState<Language>()
  const [defaultsDirty, setDefaultsDirty] = useState(false)
  const [termsDirty, setTermsDirty] = useState(false)
  const terms = useQuery(getTermsOptions({ query: { locale: language } }))
  const look = useAdminTabsLook()

  return (
    <section aria-labelledby="language-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="language-title">{intl.formatMessage(sm.languageTitle)}</span>}
        description={intl.formatMessage(sm.languageLead)}
        className="mb-0"
      />
      {preferences.isPending ? (
        <LoadingState rows={2} />
      ) : preferences.isError ? (
        <ErrorState error={preferences.error} onRetry={() => void preferences.refetch()} />
      ) : (
        <DefaultsForm key={preferences.data.version} view={preferences.data} onDirtyChange={setDefaultsDirty} />
      )}

      {/* Visible overflow, so the terms' Save bar sticks to the window, not to the card. */}
      <SettingsCard
        title={intl.formatMessage(sm.termsTitle)}
        description={intl.formatMessage(sm.termsLead)}
        className="overflow-visible"
      >
        <Tabs
          value={language}
          onValueChange={(value) => {
            const next = value as Language
            if (next === language) return
            if (termsDirty) setSwitchTo(next)
            else setLanguage(next)
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span id="terms-language" className="text-sm font-medium">
              {intl.formatMessage(sm.termsLanguage)}
            </span>
            <TabsList look={look} aria-labelledby="terms-language" activateOnFocus={false}>
              {LANGUAGES.map((code) => (
                <TabsTrigger key={code} value={code}>
                  {languageName(intl, code)}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <TabsContent value={language}>
            {terms.isPending ? (
              <LoadingState rows={3} />
            ) : terms.isError ? (
              <ErrorState error={terms.error} onRetry={() => void terms.refetch()} />
            ) : (
              <TermsForm
                key={`${language}-${String(terms.data.version)}`}
                language={language}
                view={terms.data}
                onDirtyChange={setTermsDirty}
              />
            )}
          </TabsContent>
        </Tabs>
      </SettingsCard>

      <UnsavedChangesGuard when={defaultsDirty || termsDirty} />
      <AlertDialog
        open={switchTo !== undefined}
        onOpenChange={(open) => {
          if (!open) setSwitchTo(undefined)
        }}
        title={intl.formatMessage(sm.leaveTermsTitle)}
        description={intl.formatMessage(sm.leaveTermsLead)}
        confirmLabel={intl.formatMessage(sm.leaveTermsConfirm)}
        cancelLabel={intl.formatMessage(sm.leaveTermsCancel)}
        destructive
        onConfirm={() => {
          if (switchTo) setLanguage(switchTo)
          setSwitchTo(undefined)
        }}
      />
    </section>
  )
}

function DefaultsForm({
  view,
  onDirtyChange,
}: {
  view: TenantPreferencesView
  onDirtyChange: (dirty: boolean) => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const form = useAppForm({ defaultValues: { locale: view.preferences.locale, timeZone: view.preferences.timeZone } })
  const zones = useMemo(() => timeZoneOptions(view.preferences.timeZone), [view.preferences.timeZone])
  const refresh = () => queryClient.invalidateQueries({ queryKey: getTenantPreferencesQueryKey() })
  return (
    <SaveBarForm
      form={form}
      label={intl.formatMessage(sm.defaultsBar)}
      note={intl.formatMessage(sm.defaultsNote)}
      guard={false}
      onDirtyChange={onDirtyChange}
      onReload={refresh}
      onSaved={refresh}
      onSave={(value) =>
        updateTenantPreferences({
          headers: { 'If-Match': `"${String(view.version)}"` },
          body: { locale: value.locale, timeZone: value.timeZone },
          throwOnError: true,
        })
      }
    >
      <SettingsCard title={intl.formatMessage(sm.defaultsTitle)} description={intl.formatMessage(sm.defaultsLead)}>
        <div className="grid gap-4 md:grid-cols-2">
          <form.AppField name="locale" validators={{ onDynamic: required }}>
            {(field) => (
              <field.SelectField
                label={intl.formatMessage(sm.defaultLanguage)}
                required
                options={LANGUAGES.map((code) => ({ value: code, label: languageName(intl, code) }))}
              />
            )}
          </form.AppField>
          <form.AppField name="timeZone" validators={{ onDynamic: required }}>
            {(field) => (
              // Hundreds of zones: a combobox that filters as one types (Rules §1), the ids left to right.
              <field.ComboboxField
                label={intl.formatMessage(sm.timeZone)}
                required
                options={zones}
                searchLabel={intl.formatMessage(sm.searchTimeZones)}
                emptyText={intl.formatMessage(sm.noTimeZones)}
                dir="ltr"
              />
            )}
          </form.AppField>
        </div>
      </SettingsCard>
    </SaveBarForm>
  )
}

interface Row {
  one: string
  other: string
  gender: string
}
type TermValues = Record<TermKey, Row>

/** One cell's text field, with the server's refusal for it under it. */
function TermInput({
  form,
  name,
  label,
  placeholder,
  dir,
}: {
  form: AppForm<TermValues>
  name: `${TermKey}.one` | `${TermKey}.other`
  label: string
  placeholder: string | undefined
  dir: 'ltr' | 'rtl'
}) {
  const intl = useIntl()
  return (
    <form.Field name={name}>
      {(field) => {
        const error = field.state.meta.errors[0] as string | undefined
        const errorId = `${name}-error`
        return (
          <div data-slot="field" data-invalid={error ? '' : undefined} className="flex flex-col gap-1">
            <Input
              aria-label={label}
              name={field.name}
              value={field.state.value}
              placeholder={placeholder}
              dir={dir}
              maxLength={40}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              onChange={(e) => {
                field.handleChange(e.target.value)
              }}
            />
            {error ? (
              <p id={errorId} className="text-xs font-medium text-destructive">
                {typeof error === 'string' ? error : intl.formatMessage(sm.invalid)}
              </p>
            ) : null}
          </div>
        )
      }}
    </form.Field>
  )
}

function TermsForm({
  language,
  view,
  onDirtyChange,
}: {
  language: Language
  view: Terms
  onDirtyChange: (dirty: boolean) => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const gendered = GENDERED.includes(language)
  // The standard words as placeholders, when the page speaks the language being edited.
  const sameLanguage = intl.locale.split('-')[0] === language
  const form = useAppForm<TermValues>({
    defaultValues: Object.fromEntries(
      TERMS.map((term) => {
        const saved = view.terms.find((t) => t.term === term)
        return [term, { one: saved?.one ?? '', other: saved?.other ?? '', gender: saved?.gender ?? 'masculine' }]
      }),
    ) as TermValues,
  })
  // The rows sent last: a refusal names `terms[i]` for the i-th of them.
  const sent = useRef<TermKey[]>([])
  const refresh = () => queryClient.invalidateQueries({ queryKey: getTermsQueryKey({ query: { locale: language } }) })

  const refusal = (error: unknown): Refusal => {
    const problems = isProblem(error) ? (error.errors ?? []) : []
    if (problems.length === 0) return defaultRefusal(intl, error)
    const fields: Record<string, string> = {}
    for (const p of problems) {
      const match = /^terms\[(\d+)]/.exec(p.field)
      const term = match?.[1] === undefined ? undefined : sent.current[Number(match[1])]
      const column = p.field.endsWith('.other') ? 'other' : 'one'
      fields[term ? `${term}.${column}` : p.field] = p.message
    }
    return { fields }
  }

  return (
    <SaveBarForm
      form={form}
      label={intl.formatMessage(sm.termsBar)}
      note={intl.formatMessage(sm.termsNote)}
      saveLabel={intl.formatMessage(sm.saveTerms)}
      guard={false}
      onDirtyChange={onDirtyChange}
      problemMessage={refusal}
      onReload={refresh}
      onSaved={refresh}
      onSave={(rows) => {
        const filled = TERMS.filter((t) => rows[t].one.trim() !== '' || rows[t].other.trim() !== '')
        sent.current = filled
        return updateTerms({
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
      }}
    >
      <TableScroll>
        <table className="w-full text-sm">
          <caption className="sr-only">{intl.formatMessage(sm.termsCaption)}</caption>
          <thead>
            <tr className="text-start text-muted-foreground">
              <th scope="col" className="py-2 pe-3 text-start font-medium">
                {intl.formatMessage(sm.colTerm)}
              </th>
              <th scope="col" className="py-2 pe-3 text-start font-medium">
                {intl.formatMessage(sm.colOne)}
              </th>
              <th scope="col" className="py-2 pe-3 text-start font-medium">
                {intl.formatMessage(sm.colOther)}
              </th>
              {gendered ? (
                <th scope="col" className="py-2 text-start font-medium">
                  {intl.formatMessage(sm.colGender)}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {TERMS.map((term) => {
              const label = intl.formatMessage(termLabels[term])
              const cell = (column: string) => intl.formatMessage(smv.termCell, { term: label, column })
              const dir = language === 'ar' ? 'rtl' : 'ltr'
              return (
                <tr key={term} className="border-t align-top">
                  <th scope="row" className="py-2 pe-3 text-start font-medium">
                    {label}
                  </th>
                  {(['one', 'other'] as const).map((key) => (
                    <td key={key} className="py-2 pe-3">
                      <TermInput
                        form={form}
                        name={`${term}.${key}`}
                        label={cell(intl.formatMessage(key === 'one' ? sm.colOne : sm.colOther))}
                        placeholder={sameLanguage ? intl.formatMessage(termDefaults[term][key]) : undefined}
                        dir={dir}
                      />
                    </td>
                  ))}
                  {gendered ? (
                    <td className="py-2">
                      <form.Field name={`${term}.gender`}>
                        {(field) => (
                          <SimpleSelect
                            aria-label={cell(intl.formatMessage(sm.colGender))}
                            value={field.state.value}
                            onValueChange={(value) => {
                              field.handleChange(value)
                            }}
                            options={[
                              { value: 'masculine', label: intl.formatMessage(sm.masculine) },
                              { value: 'feminine', label: intl.formatMessage(sm.feminine) },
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
    </SaveBarForm>
  )
}
