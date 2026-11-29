import { ChevronDown, Search } from 'lucide-react'
import { useId, useState, type SyntheticEvent } from 'react'
import { useIntl, type MessageDescriptor } from 'react-intl'
import type { RegisterScopeView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { DatePicker } from '@/components/ui/date-picker'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SimpleSelect } from '@/components/ui/select'
import { useTerms } from '@/features/terms/terms'
import { drm } from './messages'
import { type Flag, type Outcome, type RegisterSearch, type RegisterState } from './register-params'
import { committeeName, flagWords, outcomeWords, stateWords } from './words'

interface Draft {
  q: string
  committee: string
  type: string
  from: string
  to: string
  outcome: Outcome | ''
  resolutions: boolean
  flag: Flag[]
  memoType: string
  state: RegisterState | ''
}

function draftOf(search: RegisterSearch, q: string): Draft {
  return {
    q,
    committee: search.committee ?? '',
    type: search.type ?? '',
    from: search.from ?? '',
    to: search.to ?? '',
    outcome: search.outcome ?? '',
    resolutions: search.resolutions ?? false,
    flag: search.flag ?? [],
    memoType: search.memoType ?? '',
    state: search.state ?? '',
  }
}

/**
 * The register's words and filters (flow AS1) as one form: Search applies them together, so a date typed digit by digit
 * does not search on every key, and the per-minute limit is not spent on half-made filters. Each filter applied shows as
 * a chip above the results, removable on its own.
 */
export function SearchForm({
  search,
  q,
  scope,
  refusal,
  onSearch,
}: {
  search: RegisterSearch
  q: string
  scope: RegisterScopeView
  refusal: { text?: MessageDescriptor | undefined; dates?: MessageDescriptor | undefined }
  onSearch: (next: RegisterSearch, words: string) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const id = useId()
  const [draft, setDraft] = useState(() => draftOf(search, q))
  const [datesError, setDatesError] = useState<MessageDescriptor>()
  const [more, setMore] = useState(
    () => Boolean(search.flag?.length) || Boolean(search.memoType) || Boolean(search.state),
  )
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }))
  }
  const datesMessage = datesError ?? refusal.dates

  const submit = (e: SyntheticEvent) => {
    e.preventDefault()
    if (draft.from && draft.to && draft.to < draft.from) {
      setDatesError(drm.toBeforeFrom)
      return
    }
    setDatesError(undefined)
    const sort = search.sort === 'number' && draft.committee !== search.committee ? undefined : search.sort
    onSearch(
      {
        committee: draft.committee || undefined,
        type: draft.type || undefined,
        from: draft.from || undefined,
        to: draft.to || undefined,
        outcome: draft.outcome || undefined,
        resolutions: draft.resolutions ? true : undefined,
        flag: draft.flag.length ? draft.flag : undefined,
        memoType: draft.memoType || undefined,
        state: draft.state || undefined,
        sort,
      },
      draft.q.trim(),
    )
  }

  const committees = [...scope.committees].sort((a, b) => a.name.localeCompare(b.name, intl.locale))
  const memoTypes = [...scope.memoTypes].sort((a, b) => a.name.localeCompare(b.name, intl.locale))

  return (
    <form
      noValidate
      role="search"
      aria-label={intl.formatMessage(drm.title)}
      onSubmit={submit}
      className="flex flex-col gap-4"
    >
      <Field
        label={intl.formatMessage(drm.queryLabel)}
        hint={intl.formatMessage(drm.queryHint, terms)}
        error={refusal.text ? intl.formatMessage(refusal.text) : undefined}
      >
        {(p) => (
          <div className="flex max-w-3xl gap-2">
            <Input
              {...p}
              type="search"
              name="q"
              value={draft.q}
              autoComplete="off"
              enterKeyHint="search"
              maxLength={400}
              onChange={(e) => {
                set('q', e.target.value)
              }}
            />
            <Button type="submit">
              <Search aria-hidden="true" />
              {intl.formatMessage(drm.search)}
            </Button>
          </div>
        )}
      </Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">{intl.formatMessage(drm.filters)}</legend>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={intl.formatMessage(drm.committee, terms)} className="w-full sm:w-64">
            {(p) => (
              // The organisation's committees, a growing list: a Combobox (redesign E02 design §5).
              <ComboboxSelect
                {...p}
                value={draft.committee}
                onValueChange={(next) => {
                  set('committee', next ?? '')
                }}
                options={[
                  { value: '', label: intl.formatMessage(drm.allCommittees, terms) },
                  ...committees.map((c) => ({ value: c.id, label: committeeName(intl, scope, c.id) ?? c.name })),
                ]}
                searchLabel={intl.formatMessage(drm.searchCommittees, terms)}
                emptyText={intl.formatMessage(drm.noCommittees, terms)}
              />
            )}
          </Field>
          {scope.committeeTypes.length > 1 ? (
            <Field label={intl.formatMessage(drm.committeeType)} className="w-full sm:w-48">
              {(p) => (
                <ComboboxSelect
                  {...p}
                  value={draft.type}
                  onValueChange={(next) => {
                    set('type', next ?? '')
                  }}
                  options={[
                    { value: '', label: intl.formatMessage(drm.any) },
                    ...scope.committeeTypes.map((t) => ({ value: t.id, label: t.name })),
                  ]}
                  searchLabel={intl.formatMessage(drm.searchTypes, terms)}
                  emptyText={intl.formatMessage(drm.noTypes, terms)}
                />
              )}
            </Field>
          ) : null}
          <Field label={intl.formatMessage(drm.from)} className="w-full sm:w-44">
            {(p) => (
              <DatePicker
                {...p}
                value={draft.from}
                onChange={(value) => {
                  set('from', value)
                }}
              />
            )}
          </Field>
          <Field
            label={intl.formatMessage(drm.to)}
            className="w-full sm:w-44"
            error={datesMessage ? intl.formatMessage(datesMessage) : undefined}
          >
            {(p) => (
              <DatePicker
                {...p}
                value={draft.to}
                onChange={(value) => {
                  set('to', value)
                }}
              />
            )}
          </Field>
          <Field label={intl.formatMessage(drm.outcome)} className="w-full sm:w-56">
            {(p) => (
              <SimpleSelect
                {...p}
                name="outcome"
                value={draft.outcome}
                onValueChange={(value) => {
                  set('outcome', scope.outcomes.find((o) => o === value) ?? '')
                }}
                options={[
                  { value: '', label: intl.formatMessage(drm.any) },
                  ...scope.outcomes.map((o) => ({ value: o, label: outcomeWords(intl, o) })),
                ]}
              />
            )}
          </Field>
          <Label className="font-normal">
            <Checkbox
              name="resolutions"
              checked={draft.resolutions}
              onCheckedChange={(checked) => {
                set('resolutions', checked)
              }}
            />
            {intl.formatMessage(drm.resolutionsOnly)}
          </Label>
          <Button
            type="button"
            variant="ghost"
            aria-expanded={more}
            aria-controls={`${id}-more`}
            onClick={() => {
              setMore((m) => !m)
            }}
          >
            {intl.formatMessage(drm.moreFilters)}
            <ChevronDown aria-hidden="true" className={more ? 'rotate-180' : undefined} />
          </Button>
        </div>
        <div id={`${id}-more`} hidden={!more} className="flex flex-wrap items-start gap-6">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{intl.formatMessage(drm.exceptions)}</legend>
            {scope.flags.map((flag) => (
              <Label key={flag} className="font-normal">
                <Checkbox
                  name="flag"
                  value={flag}
                  checked={draft.flag.includes(flag)}
                  onCheckedChange={(checked) => {
                    set('flag', checked ? [...draft.flag, flag] : draft.flag.filter((f) => f !== flag))
                  }}
                />
                {flagWords(intl, flag)}
              </Label>
            ))}
          </fieldset>
          <Field label={intl.formatMessage(drm.memoType)} className="w-full sm:w-56">
            {(p) => (
              <ComboboxSelect
                {...p}
                value={draft.memoType}
                onValueChange={(next) => {
                  set('memoType', next ?? '')
                }}
                options={[
                  { value: '', label: intl.formatMessage(drm.any) },
                  ...memoTypes.map((t) => ({ value: t.id, label: t.name })),
                ]}
                searchLabel={intl.formatMessage(drm.searchMemoTypes)}
                emptyText={intl.formatMessage(drm.noMemoTypes)}
              />
            )}
          </Field>
          <Field label={intl.formatMessage(drm.state)} className="w-full sm:w-56">
            {(p) => (
              <SimpleSelect
                {...p}
                name="state"
                value={draft.state}
                onValueChange={(value) => {
                  set('state', scope.states.find((s) => s === value) ?? '')
                }}
                options={[
                  { value: '', label: intl.formatMessage(drm.any) },
                  ...scope.states.map((s) => ({ value: s, label: stateWords(intl, s) })),
                ]}
              />
            )}
          </Field>
        </div>
      </fieldset>
    </form>
  )
}
