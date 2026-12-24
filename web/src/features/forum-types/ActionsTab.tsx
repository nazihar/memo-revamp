import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { listActionDefinitionsOptions, listForumTypePresetsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ActionsPolicy, ForumTypePresetResponse } from '@/api/generated/types.gen'
import { FORM_COLUMN, FORM_COLUMNS } from '@/components/page/widths'
import { Button } from '@/components/ui/button'
import { Field, FieldError } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { SimpleSelect } from '@/components/ui/select'
import { useTerms } from '@/features/terms/terms'
import { fam } from './actions-messages'
import { ft } from './messages'
import { NumberInput } from './NumberInput'
import { shownNumber, typedNumber } from './settings'

const DUE_CHANGES: ActionsPolicy['dueChange'][] = ['SECRETARY_AGREES', 'CHAIR_AGREES', 'OWNER_WITH_REASON']
const VERIFIERS: ActionsPolicy['verifiedBy'][] = ['SECRETARY', 'CHAIR']
const DEFAULTS: ActionsPolicy['defaultDue'][] = ['NEXT_MEETING', 'WORKING_DAYS']

/**
 * The committee type's Actions tab (flow AQ, design §1.13): amber within so many working days, the "no recent update"
 * rule (0 is off), who agrees a new date, who verifies, evidence on "Mark as done", the default due date, asking owners
 * for an update before the papers (0 is off), and the workflow the reminders and escalation follow, with a link to the
 * builder. A preset's values can be copied in. Changed on a draft ([onChange] set) and reviewed by a second
 * administrator like the rest of the type; the Changes tab lists what differs from the published version.
 */
export function ActionsTab({
  actions,
  onChange,
  errors,
}: {
  actions: ActionsPolicy
  onChange?: ((actions: ActionsPolicy) => void) | undefined
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const terms = useTerms()
  const set = (next: Partial<ActionsPolicy>) => onChange?.({ ...actions, ...next })
  // A rule switched off is 0 working days; switched on again, it comes back with what it had.
  const [lastStale, setLastStale] = useState(actions.staleWorkingDays || 20)
  const [lastUpdates, setLastUpdates] = useState(actions.updateRequestWorkingDays || 5)
  const definitions = useQuery({ ...listActionDefinitionsOptions(), staleTime: 60_000 })
  const presets = useQuery({ ...listForumTypePresetsOptions(), enabled: Boolean(onChange), staleTime: 5 * 60_000 })
  const [preset, setPreset] = useState<ForumTypePresetResponse['key'] | ''>('')
  const [said, setSaid] = useState('')
  const known = (definitions.data ?? []).some((d) => d.key === actions.definitionKey)
  const err = (field: string) => errors[`actions/${field}`]
  const off = !onChange
  const defaultDueId = useId()
  const staleId = useId()
  const updatesId = useId()
  // A rule switched off has no box: a problem with it (the server's) shows under its checkbox.
  const staleOffError = actions.staleWorkingDays === 0 ? err('staleWorkingDays') : undefined
  const updatesOffError = actions.updateRequestWorkingDays === 0 ? err('updateRequestWorkingDays') : undefined

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm">{intl.formatMessage(fam.lead, terms)}</p>
      {onChange ? (
        <div className="flex flex-wrap items-end gap-2 rounded-md bg-muted/30 p-3">
          <Field label={intl.formatMessage(fam.preset)} hint={intl.formatMessage(fam.presetHint)}>
            {(p) => (
              <SimpleSelect<ForumTypePresetResponse['key']>
                {...p}
                className="w-64"
                value={preset === '' ? null : preset}
                onValueChange={setPreset}
                placeholder={intl.formatMessage(fam.presetChoose)}
                options={(presets.data ?? []).map((x) => ({
                  value: x.key,
                  label: x.key in ft ? intl.formatMessage(ft[x.key]) : x.name,
                }))}
              />
            )}
          </Field>
          <Button
            variant="outline"
            disabled={!preset}
            onClick={() => {
              const chosen = presets.data?.find((p) => p.key === preset)?.settings.actions
              if (chosen) {
                set(chosen)
                setSaid(intl.formatMessage(fam.presetUsed))
              }
            }}
          >
            {intl.formatMessage(fam.presetUse)}
          </Button>
          <p aria-live="polite" className="w-full text-sm empty:hidden">
            {said}
          </p>
        </div>
      ) : null}
      <ReadOnlyFieldset className={FORM_COLUMNS}>
        <legend className="sr-only">{intl.formatMessage(fam.tab)}</legend>
        <div className={FORM_COLUMN}>
          <Field
            label={intl.formatMessage(fam.amber)}
            hint={intl.formatMessage(fam.amberHint)}
            error={err('amberWorkingDays')}
            required
          >
            {(p) => (
              <span className="flex items-center gap-2">
                <NumberInput
                  {...p}
                  value={shownNumber(actions.amberWorkingDays)}
                  onChange={(v) => {
                    set({ amberWorkingDays: typedNumber(v) })
                  }}
                />
                <span aria-hidden="true">{intl.formatMessage(fam.workingDays)}</span>
              </span>
            )}
          </Field>

          <fieldset
            className="flex flex-col gap-2 border-t pt-4"
            data-slot="field"
            data-invalid={staleOffError ? '' : undefined}
          >
            <legend className="text-base font-semibold">{intl.formatMessage(fam.stale)}</legend>
            <Label className="font-normal">
              <Checkbox
                disabled={off}
                aria-invalid={staleOffError ? true : undefined}
                aria-describedby={staleOffError ? `${staleId}-error` : undefined}
                checked={actions.staleWorkingDays !== 0}
                onCheckedChange={(checked) => {
                  if (checked) set({ staleWorkingDays: lastStale })
                  else {
                    setLastStale(actions.staleWorkingDays || lastStale)
                    set({ staleWorkingDays: 0 })
                  }
                }}
              />
              {intl.formatMessage(fam.staleUse)}
            </Label>
            {actions.staleWorkingDays !== 0 ? (
              <Field
                label={intl.formatMessage(fam.stale)}
                hint={intl.formatMessage(fam.staleHint)}
                error={err('staleWorkingDays')}
                required
              >
                {(p) => (
                  <NumberInput
                    {...p}
                    value={shownNumber(actions.staleWorkingDays)}
                    onChange={(v) => {
                      set({ staleWorkingDays: typedNumber(v) })
                    }}
                  />
                )}
              </Field>
            ) : (
              <FieldError id={`${staleId}-error`}>{staleOffError}</FieldError>
            )}
          </fieldset>

          <Choices
            name="actions-due-change"
            legend={intl.formatMessage(fam.dueChange)}
            hint={intl.formatMessage(fam.dueChangeHint)}
            choices={DUE_CHANGES.map((d) => ({ value: d, label: intl.formatMessage(fam[`due${d}`]) }))}
            value={actions.dueChange}
            onChange={(dueChange) => {
              set({ dueChange })
            }}
            error={err('dueChange')}
            disabled={off}
          />
          <Choices
            name="actions-verified-by"
            legend={intl.formatMessage(fam.verifiedBy)}
            hint={intl.formatMessage(fam.verifiedHint)}
            choices={VERIFIERS.map((v) => ({ value: v, label: intl.formatMessage(fam[`verified${v}`]) }))}
            value={actions.verifiedBy}
            onChange={(verifiedBy) => {
              set({ verifiedBy })
            }}
            error={err('verifiedBy')}
            disabled={off}
          />
        </div>
        <div className={FORM_COLUMN}>
          <Label className="border-t pt-4 font-normal">
            <Checkbox
              disabled={off}
              checked={actions.evidenceRequired}
              onCheckedChange={(checked) => {
                set({ evidenceRequired: checked })
              }}
            />
            {intl.formatMessage(fam.evidence)}
          </Label>

          <fieldset className="flex flex-col gap-2 border-t pt-4">
            <legend id={defaultDueId} className="text-base font-semibold">
              {intl.formatMessage(fam.defaultDue)}
            </legend>
            <RadioGroup
              aria-labelledby={defaultDueId}
              disabled={off}
              value={actions.defaultDue}
              onValueChange={(value) => {
                const next = DEFAULTS.find((d) => d === value)
                if (next) set({ defaultDue: next })
              }}
              className="gap-3"
            >
              {DEFAULTS.map((d) => (
                <Label key={d} className="font-normal">
                  <RadioGroupItem value={d} />
                  {intl.formatMessage(fam[`default${d}`])}
                </Label>
              ))}
            </RadioGroup>
            <Field
              label={intl.formatMessage(fam.defaultDays)}
              hint={intl.formatMessage(fam.defaultDaysHint)}
              error={err('defaultDueWorkingDays')}
              required
            >
              {(p) => (
                <NumberInput
                  {...p}
                  value={shownNumber(actions.defaultDueWorkingDays)}
                  onChange={(v) => {
                    set({ defaultDueWorkingDays: typedNumber(v) })
                  }}
                />
              )}
            </Field>
          </fieldset>

          <fieldset
            className="flex flex-col gap-2 border-t pt-4"
            data-slot="field"
            data-invalid={updatesOffError ? '' : undefined}
          >
            <legend className="text-base font-semibold">{intl.formatMessage(fam.updates)}</legend>
            <Label className="font-normal">
              <Checkbox
                disabled={off}
                aria-invalid={updatesOffError ? true : undefined}
                aria-describedby={updatesOffError ? `${updatesId}-error` : undefined}
                checked={actions.updateRequestWorkingDays !== 0}
                onCheckedChange={(checked) => {
                  if (checked) set({ updateRequestWorkingDays: lastUpdates })
                  else {
                    setLastUpdates(actions.updateRequestWorkingDays || lastUpdates)
                    set({ updateRequestWorkingDays: 0 })
                  }
                }}
              />
              {intl.formatMessage(fam.updatesUse)}
            </Label>
            {actions.updateRequestWorkingDays !== 0 ? (
              <Field
                label={intl.formatMessage(fam.updatesDays)}
                hint={intl.formatMessage(fam.updatesHint)}
                error={err('updateRequestWorkingDays')}
                required
              >
                {(p) => (
                  <NumberInput
                    {...p}
                    value={shownNumber(actions.updateRequestWorkingDays)}
                    onChange={(v) => {
                      set({ updateRequestWorkingDays: typedNumber(v) })
                    }}
                  />
                )}
              </Field>
            ) : (
              <FieldError id={`${updatesId}-error`}>{updatesOffError}</FieldError>
            )}
          </fieldset>

          <div className="flex flex-wrap items-end gap-3 border-t pt-4">
            <Field
              label={intl.formatMessage(fam.definition)}
              hint={intl.formatMessage(fam.definitionHint)}
              error={err('definitionKey')}
            >
              {(p) => (
                <ComboboxSelect
                  {...p}
                  className="w-72"
                  disabled={off}
                  value={actions.definitionKey}
                  onValueChange={(next) => {
                    if (next !== null) set({ definitionKey: next })
                  }}
                  options={[
                    ...(known
                      ? []
                      : [
                          {
                            value: actions.definitionKey,
                            label: intl.formatMessage(fam.definitionMissing, { key: actions.definitionKey }),
                          },
                        ]),
                    ...(definitions.data ?? []).map((d) => ({ value: d.key, label: d.name })),
                  ]}
                  searchLabel={intl.formatMessage(fam.searchWorkflows)}
                  emptyText={intl.formatMessage(fam.noWorkflows)}
                />
              )}
            </Field>
            <Link
              to="/admin/workflows/$key"
              params={{ key: actions.definitionKey }}
              className="inline-flex h-9 items-center text-primary underline underline-offset-4 touch:min-h-11"
            >
              {intl.formatMessage(fam.openBuilder)}
            </Link>
          </div>
        </div>
      </ReadOnlyFieldset>
    </div>
  )
}

/** A setting with a few choices that stay in view: radios in the kit's RadioGroup, named by the legend. */
function Choices<T extends string>({
  name,
  legend,
  hint,
  choices,
  value,
  onChange,
  error,
  disabled,
}: {
  name: string
  legend: string
  hint: string
  choices: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  error?: string | undefined
  disabled?: boolean
}) {
  const id = useId()
  return (
    <fieldset className="flex flex-col gap-1 border-t pt-4" data-slot="field" data-invalid={error ? '' : undefined}>
      <legend id={`${id}-legend`} className="text-base font-semibold">
        {legend}
      </legend>
      <RadioGroup
        name={name}
        aria-labelledby={`${id}-legend`}
        aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
        disabled={disabled}
        value={value}
        onValueChange={(next) => {
          const chosen = choices.find((c) => c.value === next)
          if (chosen) onChange(chosen.value)
        }}
        className="gap-3 py-1"
      >
        {choices.map((c) => (
          <Label key={c.value} className="font-normal">
            <RadioGroupItem value={c.value} aria-invalid={error ? true : undefined} />
            {c.label}
          </Label>
        ))}
      </RadioGroup>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </fieldset>
  )
}
