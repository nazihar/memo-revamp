import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { DefinitionChoice } from '@/api/generated/types.gen'
import { EditOnly, ReadOnlyFieldset } from '@/components/admin/read-only'
import { useEditable } from '@/components/admin/read-only-context'
import { useVersionProblems } from '@/components/admin/version-problems'
import { FORM_COLUMN, FORM_COLUMNS } from '@/components/page/widths'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioField } from '@/components/ui/radio-field'
import { Textarea } from '@/components/ui/textarea'
import { AllowedApproversEditor } from '@/features/memo/AllowedApproversEditor'
import { PeoplePicker } from '@/features/org/PeoplePicker'
import { policyLabels } from './labels'
import { NumberText } from './NumberText'
import { tm, tmv } from './messages'
import type { TypeSettings } from './settings'

/** One of the Settings tab's four cards (design §4.3): a titled group of fields. */
function SettingsCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card aria-labelledby={id} role="group">
      <CardHeader>
        <CardTitle as="h2" id={id} className="text-base">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  )
}

/**
 * The Settings tab (design E01 §10 flow A3; redesign E07 T5): four cards, Basics (name, code, classification), Approval
 * (workflow, who chooses approvers, the delegation-of-authority check, step-up), Who may raise it, and Records
 * (retention, auto-close, attachments). Read-only outside an editable draft (the editor shell's `ReadOnlyProvider`):
 * the controls are greyed and the add and remove buttons hidden. The server's problems show under their fields.
 */
export function SettingsTab({
  settings,
  onChange,
  levels,
  definitions,
  names,
  onNames,
}: {
  settings: TypeSettings
  onChange: (next: Partial<TypeSettings>) => void
  levels: { id: string; name: string }[]
  definitions: DefinitionChoice[]
  /** Names of the people, positions and units the settings name, by id. */
  names: Record<string, string>
  /** Names picked here, for the changes table. */
  onNames: (names: Record<string, string>) => void
}) {
  const intl = useIntl()
  const editable = useEditable()
  const errors = useVersionProblems()
  const set = (next: Partial<TypeSettings>) => {
    if (editable) onChange(next)
  }
  const routed = definitions.find((d) => d.key === settings.definitionKey)?.routed ?? true
  const policies: TypeSettings['routePolicy'][] = routed ? ['INITIATOR_DEFINED', 'BOTH'] : ['FIXED']
  const scopeUnits = settings.raiseScope.units ?? []
  const retention = settings.retention ?? null
  const rules = settings.attachmentRules

  return (
    <ReadOnlyFieldset className={FORM_COLUMNS} legend={intl.formatMessage(tm.tabSettings)}>
      <div className={FORM_COLUMN}>
        <SettingsCard id="settings-basics" title={intl.formatMessage(tm.cardBasics)}>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,13rem)]">
            <Field label={intl.formatMessage(tm.name)} required error={errors.name}>
              {(p) => (
                <Input
                  {...p}
                  value={settings.name}
                  onChange={(e) => {
                    set({ name: e.target.value })
                  }}
                />
              )}
            </Field>
            <Field
              label={intl.formatMessage(tm.code)}
              hint={intl.formatMessage(tm.codeHint)}
              required
              error={errors.code}
            >
              {(p) => (
                <Input
                  {...p}
                  className="w-40 uppercase"
                  value={settings.code}
                  onChange={(e) => {
                    set({ code: e.target.value.toUpperCase() })
                  }}
                />
              )}
            </Field>
          </div>
          <Field label={intl.formatMessage(tm.classification)} error={errors.defaultClassificationId}>
            {(p) => (
              // The organisation's own levels: a Combobox (redesign E02 T6b, design §5).
              <ComboboxSelect
                {...p}
                disabled={!editable}
                value={settings.defaultClassificationId ?? ''}
                onValueChange={(next) => {
                  set({ defaultClassificationId: next === '' ? null : next })
                }}
                options={[
                  { value: '', label: intl.formatMessage(tm.lowest) },
                  ...levels.map((l) => ({ value: l.id, label: l.name })),
                ]}
                searchLabel={intl.formatMessage(tm.searchClassifications)}
                emptyText={intl.formatMessage(tm.noClassifications)}
              />
            )}
          </Field>
        </SettingsCard>

        <SettingsCard id="settings-approval" title={intl.formatMessage(tm.cardApproval)}>
          <Field
            label={intl.formatMessage(tm.workflow)}
            hint={intl.formatMessage(tm.workflowHint)}
            error={errors.definitionKey}
          >
            {(p) => (
              <ComboboxSelect
                {...p}
                disabled={!editable}
                value={settings.definitionKey}
                onValueChange={(next) => {
                  if (next === null) return
                  // The policy has to fit the definition: FIXED exactly when it has no route step.
                  const nextRouted = definitions.find((d) => d.key === next)?.routed ?? true
                  const policy = settings.routePolicy
                  set({
                    definitionKey: next,
                    routePolicy: nextRouted ? (policy === 'FIXED' ? 'INITIATOR_DEFINED' : policy) : 'FIXED',
                  })
                }}
                options={[
                  ...(definitions.some((d) => d.key === settings.definitionKey)
                    ? []
                    : [{ value: settings.definitionKey, label: settings.definitionKey }]),
                  ...definitions.map((d) => ({ value: d.key, label: d.name })),
                ]}
                searchLabel={intl.formatMessage(tm.searchWorkflows)}
                emptyText={intl.formatMessage(tm.noWorkflows)}
              />
            )}
          </Field>
          <RadioField<TypeSettings['routePolicy']>
            label={intl.formatMessage(tm.policy)}
            error={errors.routePolicy}
            disabled={!editable}
            value={settings.routePolicy}
            onValueChange={(routePolicy) => {
              set({ routePolicy })
            }}
            options={policies.map((option) => ({ value: option, label: intl.formatMessage(policyLabels[option]) }))}
          />
          {settings.routePolicy !== 'FIXED' ? (
            <>
              <AllowedApproversEditor
                value={settings.allowedApprovers}
                names={names}
                onChange={(next, picked) => {
                  onNames(picked)
                  set({ allowedApprovers: next })
                }}
              />
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={settings.doaCheck}
                  disabled={!editable}
                  onCheckedChange={(checked) => {
                    set({ doaCheck: checked })
                  }}
                />
                {intl.formatMessage(tm.doaCheck)}
              </label>
            </>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={settings.stepUpOnApprove}
              disabled={!editable}
              onCheckedChange={(checked) => {
                set({ stepUpOnApprove: checked })
              }}
            />
            {intl.formatMessage(tm.stepUp)}
          </label>
          <RadioField
            label={intl.formatMessage(tm.signatures)}
            value={settings.signatureRequired ? 'required' : 'optional'}
            disabled={!editable}
            onValueChange={(value) => {
              set({ signatureRequired: value === 'required' })
            }}
            options={[
              { value: 'required', label: intl.formatMessage(tm.signatureRequired) },
              { value: 'optional', label: intl.formatMessage(tm.signatureOptional) },
            ]}
          />
          <Field
            label={intl.formatMessage(tm.stepDue)}
            hint={intl.formatMessage(tm.stepDueHint)}
            optional
            error={errors.stepDueDays}
          >
            {(p) => (
              <NumberText
                {...p}
                className="w-24"
                value={settings.stepDueDays ?? null}
                onChange={(days) => {
                  set({ stepDueDays: days })
                }}
              />
            )}
          </Field>
        </SettingsCard>
      </div>
      <div className={FORM_COLUMN}>
        <SettingsCard id="settings-scope" title={intl.formatMessage(tm.scope)}>
          <p className="text-sm text-muted-foreground">
            {intl.formatMessage(scopeUnits.length ? tm.scopeSome : tm.scopeEveryone)}
          </p>
          {scopeUnits.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {scopeUnits.map((unit, i) => {
                const label = names[unit.id] ?? unit.id
                return (
                  <li key={unit.id} className="flex flex-wrap items-center gap-3 text-sm">
                    <span className="font-medium">{label}</span>
                    <label className="flex items-center gap-2">
                      <Checkbox
                        checked={unit.subtree}
                        disabled={!editable}
                        onCheckedChange={(checked) => {
                          set({
                            raiseScope: {
                              ...settings.raiseScope,
                              units: scopeUnits.map((u, j) => (i === j ? { ...u, subtree: checked } : u)),
                            },
                          })
                        }}
                      />
                      {intl.formatMessage(tm.scopeSubtree)}
                    </label>
                    <EditOnly>
                      <Button
                        variant="outline"
                        aria-label={intl.formatMessage(tmv.remove, { name: label })}
                        onClick={() => {
                          set({ raiseScope: { ...settings.raiseScope, units: scopeUnits.filter((_, j) => j !== i) } })
                        }}
                      >
                        {intl.formatMessage(tm.remove)}
                      </Button>
                    </EditOnly>
                  </li>
                )
              })}
            </ul>
          ) : null}
          <EditOnly>
            <Field label={intl.formatMessage(tm.scopeUnit)} error={errors.raiseScope} className="max-w-md">
              {(p) => (
                <PeoplePicker
                  id={p.id}
                  kind="unit"
                  describedBy={p['aria-describedby']}
                  onChange={(picked) => {
                    if (!picked || scopeUnits.some((u) => u.id === picked.id)) return
                    onNames({ ...names, [picked.id]: picked.label })
                    set({
                      raiseScope: { ...settings.raiseScope, units: [...scopeUnits, { id: picked.id, subtree: true }] },
                    })
                  }}
                />
              )}
            </Field>
          </EditOnly>
        </SettingsCard>

        <SettingsCard id="settings-records" title={intl.formatMessage(tm.cardRecords)}>
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
            <legend className="text-sm font-medium">{intl.formatMessage(tm.retention)}</legend>
            <p className="text-xs text-muted-foreground">{intl.formatMessage(tm.retentionHint)}</p>
            <div className="flex flex-wrap items-end gap-3">
              <Field label={intl.formatMessage(tm.years)} optional error={errors['retention/years']}>
                {(p) => (
                  <NumberText
                    {...p}
                    className="w-24"
                    placeholder={intl.formatMessage(tm.retentionNone)}
                    value={retention ? retention.years : null}
                    onChange={(years) => {
                      set({ retention: years === null ? null : { years, from: retention?.from ?? 'CLOSURE' } })
                    }}
                  />
                )}
              </Field>
              <RadioField<'APPROVAL' | 'CLOSURE'>
                label={intl.formatMessage(tm.retentionFrom)}
                inline
                disabled={!editable || !retention}
                value={retention?.from ?? 'CLOSURE'}
                onValueChange={(from) => {
                  if (retention) set({ retention: { ...retention, from } })
                }}
                options={[
                  { value: 'APPROVAL', label: intl.formatMessage(tm.fromApproval) },
                  { value: 'CLOSURE', label: intl.formatMessage(tm.fromClosure) },
                ]}
              />
            </div>
          </fieldset>

          <Field
            label={intl.formatMessage(tm.autoClose)}
            hint={intl.formatMessage(tm.autoCloseHint)}
            optional
            error={errors.autoCloseDays}
          >
            {(p) => (
              <NumberText
                {...p}
                className="w-24"
                value={settings.autoCloseDays ?? null}
                onChange={(days) => {
                  set({ autoCloseDays: days })
                }}
              />
            )}
          </Field>

          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={rules.required}
                disabled={!editable}
                onCheckedChange={(checked) => {
                  set({
                    attachmentRules: {
                      ...rules,
                      required: checked,
                      min: checked ? Math.max(rules.min, 1) : 0,
                    },
                  })
                }}
              />
              {intl.formatMessage(tm.attachments)}
            </label>
            {rules.required ? (
              <div className="flex flex-wrap items-end gap-3 ps-6">
                <Field label={intl.formatMessage(tm.attachmentsMin)} required error={errors['attachmentRules/min']}>
                  {(p) => (
                    <NumberText
                      {...p}
                      className="w-20"
                      value={rules.min}
                      onChange={(min) => {
                        // An empty box stays empty and says "Required." (null in the draft, which the editor's check stops
                        // before anything is sent).
                        // eslint-disable-next-line @typescript-eslint/non-nullable-type-assertion-style -- null is kept on purpose
                        set({ attachmentRules: { ...rules, min: min as number } })
                      }}
                    />
                  )}
                </Field>
                <Field
                  label={intl.formatMessage(tm.attachmentsNote)}
                  optional
                  error={errors['attachmentRules/note']}
                  className="min-w-64 flex-1"
                >
                  {(p) => (
                    <Textarea
                      {...p}
                      rows={2}
                      value={rules.note ?? ''}
                      onChange={(e) => {
                        set({ attachmentRules: { ...rules, note: e.target.value || null } })
                      }}
                    />
                  )}
                </Field>
              </div>
            ) : null}
          </div>
        </SettingsCard>
      </div>
    </ReadOnlyFieldset>
  )
}
