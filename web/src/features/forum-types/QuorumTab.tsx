import { EditOnly, ReadOnlyFieldset } from '@/components/admin/read-only'
import { Check, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { previewQuorum } from '@/api/generated/sdk.gen'
import type { QuorumResult } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { Field, FieldError } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { SimpleSelect } from '@/components/ui/select'
import { ft, ftv } from './messages'
import { NumberInput } from './NumberInput'
import { quorumNotes, quorumSentence, rolesText, whoText } from './quorum-words'
import {
  MAX_COMPOSITION,
  MAX_REQUIRED,
  REQUIRED_ROLES,
  ruleRequest,
  sampleMembers,
  type Attribute,
  type Role,
  type Rule,
  type ThresholdKind,
} from './settings'

/**
 * The Quorum tab (flow J4, ADR-0057): the rule built from plain choices on one side; on the other, the rule read back as
 * a sentence, a worked example and a tester. The example and the tester ask the server (`POST /forums/quorum-preview`),
 * so the numbers are the ones meetings will use. Read-only unless the version is a draft ([onChange] set).
 */
export function QuorumTab({
  rule,
  attributes,
  onChange,
  errors,
}: {
  rule: Rule
  attributes: Attribute[]
  onChange?: (rule: Rule) => void
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const labels = Object.fromEntries(attributes.map((a) => [a.key, a.label]))
  const [preview, setPreview] = useState<{ result?: QuorumResult; problems: Record<string, string> }>({
    problems: {},
  })
  const [tester, setTester] = useState<TesterState>(() => ({
    inOffice: 7,
    present: 4,
    rolesPresent: rule.required.map(() => true),
    attributes: Object.fromEntries(rule.composition.map((c) => [c.attribute, 2])),
  }))

  const counts = Object.fromEntries(
    rule.composition.map((c) => [c.attribute, tester.attributes[c.attribute] ?? 2] as const),
  )
  const body = {
    rule: ruleRequest(rule),
    attributes: attributes.map((a) => a.key),
    members: sampleMembers(
      rule,
      tester.inOffice ?? 0,
      tester.present ?? 0,
      rule.required.map((_, i) => tester.rolesPresent[i] ?? true),
      counts,
    ),
  }
  const key = JSON.stringify(body)
  useEffect(() => {
    const timer = setTimeout(() => {
      previewQuorum({ body, throwOnError: true })
        .then((r) => {
          setPreview({ result: r.data, problems: {} })
        })
        .catch((problem: unknown) => {
          const found = isProblem(problem) ? (problem.errors ?? []) : []
          setPreview({ problems: Object.fromEntries(found.map((e) => [e.field, e.message])) })
        })
    }, 300)
    return () => {
      clearTimeout(timer)
    }
    // The body string stands for the request, so an equal rule and sample do not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const shown = { ...preview.problems, ...errors }
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <Builder rule={rule} attributes={attributes} onChange={onChange} errors={shown} />
      <aside
        aria-labelledby="quorum-words"
        className="flex flex-col gap-4 self-start rounded-md border bg-muted/30 p-4 lg:sticky lg:top-4"
      >
        <section className="flex flex-col gap-1">
          <h3 id="quorum-words" className="text-sm font-semibold">
            {intl.formatMessage(ft.inWords)}
          </h3>
          <p className="text-base leading-relaxed" aria-live="polite">
            {quorumSentence(intl, rule, labels)}
          </p>
          <ul className="list-disc ps-5 text-sm text-muted-foreground">
            {quorumNotes(intl, rule).map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="quorum-example" className="flex flex-col gap-1 border-t pt-3">
          <h3 id="quorum-example" className="text-sm font-semibold">
            {intl.formatMessage(ft.example)}
          </h3>
          <p className="text-sm">
            {preview.result
              ? rule.basis === 'SEATS'
                ? intl.formatMessage(ftv.exampleSeats, {
                    basis: preview.result.basis ?? 0,
                    needed: preview.result.needed ?? 0,
                  })
                : intl.formatMessage(ftv.exampleInOffice, {
                    basis: preview.result.basis ?? 0,
                    who: whoText(intl, rule),
                    needed: preview.result.needed ?? 0,
                  })
              : intl.formatMessage(ft.previewUnavailable)}
          </p>
        </section>
        <Tester
          rule={rule}
          labels={labels}
          tester={tester}
          onChange={(next) => {
            setTester({ ...tester, ...next })
          }}
          result={preview.result}
        />
      </aside>
    </div>
  )
}

interface TesterState {
  inOffice: number | null
  present: number | null
  rolesPresent: boolean[]
  attributes: Record<string, number | null>
}

function Tester({
  rule,
  labels,
  tester,
  onChange,
  result,
}: {
  rule: Rule
  labels: Record<string, string>
  tester: TesterState
  onChange: (next: Partial<TesterState>) => void
  result?: QuorumResult
}) {
  const intl = useIntl()
  const attributes = [...new Set(rule.composition.map((c) => c.attribute))]
  return (
    <section aria-labelledby="quorum-try" className="flex flex-col gap-3 border-t pt-3">
      <div>
        <h3 id="quorum-try" className="text-sm font-semibold">
          {intl.formatMessage(ft.tryIt)}
        </h3>
        <p className="text-xs text-muted-foreground">{intl.formatMessage(ft.tryItLead)}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Field label={intl.formatMessage(rule.counts === 'VOTING' ? ft.testerInOfficeVoting : ft.testerInOfficeAll)}>
          {(p) => (
            <NumberInput
              {...p}
              min={0}
              max={100}
              value={tester.inOffice}
              onChange={(inOffice) => {
                onChange({ inOffice })
              }}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(ft.testerPresent)}>
          {(p) => (
            <NumberInput
              {...p}
              min={0}
              max={100}
              value={tester.present}
              onChange={(present) => {
                onChange({ present })
              }}
            />
          )}
        </Field>
      </div>
      {rule.required.map((roles, i) =>
        roles.length ? (
          <Label key={roles.join('-')} className="py-1 font-normal">
            <Checkbox
              checked={tester.rolesPresent[i] ?? true}
              onCheckedChange={(checked) => {
                const rolesPresent = rule.required.map((_, j) => tester.rolesPresent[j] ?? true)
                rolesPresent[i] = checked
                onChange({ rolesPresent })
              }}
            />
            {intl.formatMessage(ftv.rolePresent, { roles: capitalise(rolesText(intl, roles), intl.locale) })}
          </Label>
        ) : null,
      )}
      {attributes.map((attribute) => (
        <Field
          key={attribute}
          label={intl.formatMessage(ftv.attributePresent, { label: labels[attribute] ?? attribute })}
        >
          {(p) => (
            <NumberInput
              {...p}
              min={0}
              max={100}
              value={tester.attributes[attribute] ?? 2}
              onChange={(count) => {
                onChange({ attributes: { ...tester.attributes, [attribute]: count } })
              }}
            />
          )}
        </Field>
      ))}
      <div role="status" aria-live="polite">
        {result ? <Verdict result={result} labels={labels} /> : null}
      </div>
    </section>
  )
}

function Verdict({ result, labels }: { result: QuorumResult; labels: Record<string, string> }) {
  const intl = useIntl()
  if (result.quorate) {
    return (
      <p className="flex items-start gap-2 rounded-md bg-status-ok-bg p-2 text-sm font-medium text-status-ok-fg">
        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          {intl.formatMessage(ftv.quorateDetail, { present: result.present ?? 0, needed: result.needed ?? 0 })}
        </span>
      </p>
    )
  }
  return (
    <div className="flex items-start gap-2 rounded-md bg-status-danger-bg p-2 text-sm text-status-danger-fg">
      <X aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-medium">{intl.formatMessage(ft.notQuorate)}</p>
        <ul className="list-disc ps-5">
          {(result.unmet ?? []).map((u, i) => (
            <li key={`${u.kind ?? ''}-${String(i)}`}>
              {u.kind === 'ROLE'
                ? intl.formatMessage(ftv.unmetRole, { roles: rolesText(intl, u.roles ?? []) })
                : u.kind === 'COMPOSITION'
                  ? intl.formatMessage(ftv.unmetComposition, {
                      needed: u.needed ?? 0,
                      label: (labels[u.attribute ?? ''] ?? u.attribute ?? '').toLocaleLowerCase(intl.locale),
                      actual: u.actual ?? 0,
                    })
                  : intl.formatMessage(ftv.unmetCount, { needed: u.needed ?? 0, actual: u.actual ?? 0 })}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function capitalise(text: string, locale: string): string {
  return text.slice(0, 1).toLocaleUpperCase(locale) + text.slice(1)
}

const roleLabels = {
  CHAIR: ft.CHAIR,
  VICE_CHAIR: ft.VICE_CHAIR,
  SECRETARY: ft.SECRETARY,
  MEMBER: ft.MEMBER,
} as const

function roleLabel(role: Role) {
  return role in roleLabels ? roleLabels[role as keyof typeof roleLabels] : ft.MEMBER
}

/** What a row gives the controls its problem is about: the error's id and the invalid state. */
interface Wiring {
  'aria-describedby'?: string
  'aria-invalid'?: true
}

/**
 * One row of the builder: a label column and the controls (stacked on a phone). With [choice], the row's radios are one
 * kit RadioGroup named by the legend (the number fields beside some radios sit inside it). The row's problem shows under
 * it in the kit's look; [children] as a function get its wiring for the controls it is about (owner feedback
 * 2026-12-19: every error in its slot, named by its control).
 */
function Row({
  legend,
  hint,
  error,
  choice,
  children,
}: {
  legend: string
  hint?: string
  error?: string
  choice?: { value: string; onValueChange: (value: string) => void; disabled: boolean }
  children: ReactNode | ((wiring: Wiring) => ReactNode)
}) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  const wiring: Wiring = errorId ? { 'aria-describedby': errorId, 'aria-invalid': true } : {}
  const body = typeof children === 'function' ? children(wiring) : children
  return (
    <fieldset
      className="grid gap-2 border-b pb-4 sm:grid-cols-[10rem_minmax(0,1fr)]"
      aria-describedby={choice ? undefined : describedBy}
      data-slot="field"
      data-invalid={error ? '' : undefined}
    >
      <legend id={id} className="float-start pt-2 text-sm font-medium sm:w-40">
        {legend}
      </legend>
      <div className="flex flex-col gap-2 sm:col-start-2">
        {choice ? (
          <RadioGroup
            aria-labelledby={id}
            aria-describedby={describedBy}
            disabled={choice.disabled}
            value={choice.value}
            onValueChange={(value) => {
              choice.onValueChange(String(value))
            }}
            className="gap-3 py-1"
          >
            {body}
          </RadioGroup>
        ) : (
          body
        )}
        {hint ? (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        ) : null}
        <FieldError id={errorId}>{error}</FieldError>
      </div>
    </fieldset>
  )
}

/** One radio of a [Row]'s choice. */
function Radio({ value, children }: { value: string; children: ReactNode }) {
  return (
    <Label className="flex-wrap font-normal">
      <RadioGroupItem value={value} />
      {children}
    </Label>
  )
}

function Builder({
  rule,
  attributes,
  onChange,
  errors,
}: {
  rule: Rule
  attributes: Attribute[]
  onChange?: (rule: Rule) => void
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const set = (next: Partial<Rule>) => onChange?.({ ...rule, ...next })
  const t = rule.threshold
  const threshold = (kind: ThresholdKind) => {
    set({
      threshold: {
        kind,
        numerator: kind === 'FRACTION' ? (t.numerator ?? 2) : null,
        denominator: kind === 'FRACTION' ? (t.denominator ?? 3) : null,
        count: kind === 'COUNT' ? (t.count ?? 3) : null,
      },
    })
  }
  const setRequired = (required: Role[][]) => {
    set({ required })
  }
  const setComposition = (composition: Rule['composition']) => {
    set({ composition })
  }
  const keys = attributes.map((a) => a.key)
  const rowId = useId()
  // The kit's radios, checkboxes and selects do not read the disabled fieldset: each is told.
  const off = !onChange

  return (
    <ReadOnlyFieldset className="flex min-w-0 flex-col gap-4">
      <legend className="sr-only">{intl.formatMessage(ft.quorumBuilder)}</legend>
      <Row
        legend={intl.formatMessage(ft.whoCounts)}
        hint={intl.formatMessage(ft.countsHint)}
        choice={{
          value: rule.counts,
          disabled: off,
          onValueChange: (value) => {
            set({ counts: value === 'ALL' ? 'ALL' : 'VOTING' })
          },
        }}
      >
        <Radio value="VOTING">{intl.formatMessage(ft.countsVoting)}</Radio>
        <Radio value="ALL">{intl.formatMessage(ft.countsAll)}</Radio>
      </Row>
      <Row
        legend={intl.formatMessage(ft.outOf)}
        error={errors['quorum.seats']}
        choice={{
          value: rule.basis,
          disabled: off,
          onValueChange: (value) => {
            if (value === 'SEATS') set({ basis: 'SEATS', seats: rule.seats ?? 9 })
            else set({ basis: 'IN_OFFICE', seats: null })
          },
        }}
      >
        {(wiring) => (
          <>
            <Radio value="IN_OFFICE">{intl.formatMessage(ft.basisInOffice)}</Radio>
            <div className="flex flex-wrap items-center gap-3">
              <Radio value="SEATS">{intl.formatMessage(ft.basisSeats)}</Radio>
              {rule.basis === 'SEATS' ? (
                <NumberInput
                  {...wiring}
                  aria-label={intl.formatMessage(ft.seats)}
                  aria-required
                  value={rule.seats}
                  onChange={(seats) => {
                    set({ seats })
                  }}
                />
              ) : null}
            </div>
          </>
        )}
      </Row>
      <Row
        legend={intl.formatMessage(ft.howMany)}
        error={errors['quorum.threshold'] ?? errors['quorum.threshold.count']}
        choice={{
          value: t.kind,
          disabled: off,
          onValueChange: (value) => {
            threshold(value === 'FRACTION' ? 'FRACTION' : value === 'COUNT' ? 'COUNT' : 'MAJORITY')
          },
        }}
      >
        {(wiring) => (
          <>
            <Radio value="MAJORITY">{intl.formatMessage(ft.thresholdMajority)}</Radio>
            <div className="flex flex-wrap items-center gap-3">
              <Radio value="FRACTION">{intl.formatMessage(ft.thresholdFraction)}</Radio>
              {t.kind === 'FRACTION' ? (
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <NumberInput
                    {...wiring}
                    className="w-20"
                    aria-label={intl.formatMessage(ft.numerator)}
                    aria-required
                    value={t.numerator}
                    onChange={(numerator) => {
                      set({ threshold: { ...t, numerator } })
                    }}
                  />
                  <span aria-hidden="true">{intl.formatMessage(ft.fractionBar)}</span>
                  <NumberInput
                    {...wiring}
                    className="w-20"
                    aria-label={intl.formatMessage(ft.denominator)}
                    aria-required
                    value={t.denominator}
                    onChange={(denominator) => {
                      set({ threshold: { ...t, denominator } })
                    }}
                  />
                  {intl.formatMessage(ft.roundedUp)}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Radio value="COUNT">{intl.formatMessage(ft.thresholdCount)}</Radio>
              {t.kind === 'COUNT' ? (
                <NumberInput
                  {...wiring}
                  aria-label={intl.formatMessage(ft.fixedNumber)}
                  aria-required
                  value={t.count}
                  onChange={(count) => {
                    set({ threshold: { ...t, count } })
                  }}
                />
              ) : null}
            </div>
          </>
        )}
      </Row>
      <div className="grid gap-2 border-b pb-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Field
          label={intl.formatMessage(ft.minimum)}
          error={errors['quorum.minimum']}
          required
          className="sm:col-span-2"
        >
          {(p) => (
            <NumberInput
              {...p}
              value={rule.minimum}
              onChange={(minimum) => {
                set({ minimum })
              }}
            />
          )}
        </Field>
      </div>
      <Row legend={intl.formatMessage(ft.mustInclude)} error={errors['quorum.required']}>
        {rule.required.length === 0 ? (
          <p className="text-sm text-muted-foreground">{intl.formatMessage(ft.noRequirement)}</p>
        ) : null}
        {rule.required.map((roles, i) => {
          const n = i + 1
          const left = REQUIRED_ROLES.filter((r) => !roles.includes(r))
          const error = errors[`quorum.required[${String(i)}]`]
          const errorId = `${rowId}-required-${String(i)}-error`
          return (
            <div
              key={`${String(i)}-${roles.join('-')}`}
              role="group"
              aria-label={intl.formatMessage(ftv.requirement, { n })}
              aria-describedby={error ? errorId : undefined}
              className="flex flex-col gap-1"
              data-slot="field"
              data-invalid={error ? '' : undefined}
            >
              <div className="flex flex-wrap items-center gap-2">
                {roles.map((role) => {
                  const name = intl.formatMessage(roleLabel(role))
                  // Read-only: the role as text; removing it is an edit (EditOnly, Rules §9).
                  if (off) {
                    return (
                      <span key={role} className="rounded-md border px-2.5 py-1 text-sm">
                        {name}
                      </span>
                    )
                  }
                  return (
                    <Button
                      key={role}
                      variant="outline"
                      aria-label={intl.formatMessage(ftv.removeNamed, { name })}
                      onClick={() => {
                        setRequired(rule.required.map((r, j) => (j === i ? r.filter((x) => x !== role) : r)))
                      }}
                    >
                      {name}
                      <X aria-hidden="true" />
                    </Button>
                  )
                })}
                {left.length && !off ? (
                  // Nothing stays chosen: choosing a role adds it to the requirement.
                  <SimpleSelect<Role>
                    className="w-auto"
                    aria-label={intl.formatMessage(ftv.requirementAddRole, { n })}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    disabled={off}
                    value={null}
                    placeholder={intl.formatMessage(ft.addRole)}
                    onValueChange={(value) => {
                      setRequired(rule.required.map((r, j) => (j === i ? [...r, value] : r)))
                    }}
                    options={left.map((r) => ({ value: r, label: intl.formatMessage(roleLabel(r)) }))}
                  />
                ) : null}
                <span className="text-sm text-muted-foreground">{intl.formatMessage(ft.anyOne)}</span>
                <EditOnly>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={intl.formatMessage(ftv.requirementRemove, { n })}
                    onClick={() => {
                      setRequired(rule.required.filter((_, j) => j !== i))
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </EditOnly>
              </div>
              <FieldError id={errorId}>{error}</FieldError>
            </div>
          )
        })}
        {onChange && rule.required.length < MAX_REQUIRED ? (
          <div>
            <Button
              variant="outline"
              onClick={() => {
                const used = rule.required.flat()
                const first = REQUIRED_ROLES.find((r) => !used.includes(r)) ?? 'CHAIR'
                setRequired([...rule.required, [first]])
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(rule.required.length ? ft.addAnotherRequirement : ft.addRequirement)}
            </Button>
          </div>
        ) : null}
      </Row>
      <Row legend={intl.formatMessage(ft.ofThosePresent)} error={errors['quorum.composition']}>
        {rule.composition.length === 0 ? (
          <p className="text-sm text-muted-foreground">{intl.formatMessage(ft.noCondition)}</p>
        ) : null}
        {rule.composition.map((c, i) => {
          const n = i + 1
          const at = `quorum.composition[${String(i)}]`
          const error = errors[`${at}.attribute`] ?? errors[`${at}.atLeast`] ?? errors[at]
          const errorId = `${rowId}-composition-${String(i)}-error`
          const numberWrong = Boolean(errors[`${at}.atLeast`] ?? errors[at])
          const change = (next: Partial<Rule['composition'][number]>) => {
            setComposition(rule.composition.map((x, j) => (j === i ? { ...x, ...next } : x)))
          }
          return (
            <div
              key={String(i)}
              className="flex flex-col gap-1"
              data-slot="field"
              data-invalid={error ? '' : undefined}
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <SimpleSelect<'atLeast' | 'majority'>
                  className="w-auto"
                  aria-label={intl.formatMessage(ftv.conditionHowMany, { n })}
                  disabled={off}
                  value={c.majority ? 'majority' : 'atLeast'}
                  onValueChange={(value) => {
                    const majority = value === 'majority'
                    change({ majority, atLeast: majority ? null : (c.atLeast ?? 2) })
                  }}
                  options={[
                    { value: 'atLeast', label: intl.formatMessage(ft.atLeast) },
                    { value: 'majority', label: intl.formatMessage(ft.aMajority) },
                  ]}
                />
                {c.majority ? null : (
                  <NumberInput
                    className="w-20"
                    aria-label={intl.formatMessage(ftv.conditionNumber, { n })}
                    aria-required
                    aria-invalid={numberWrong ? true : undefined}
                    aria-describedby={numberWrong ? errorId : undefined}
                    value={c.atLeast}
                    onChange={(atLeast) => {
                      change({ atLeast })
                    }}
                  />
                )}
                <span>{intl.formatMessage(ft.mustBe)}</span>
                <ComboboxSelect
                  className="w-auto"
                  aria-label={intl.formatMessage(ftv.conditionAttribute, { n })}
                  aria-invalid={errors[`${at}.attribute`] ? true : undefined}
                  aria-describedby={errors[`${at}.attribute`] ? errorId : undefined}
                  disabled={off}
                  value={c.attribute}
                  onValueChange={(next) => {
                    if (next !== null) change({ attribute: next })
                  }}
                  options={[
                    ...(keys.includes(c.attribute) ? [] : [{ value: c.attribute, label: c.attribute }]),
                    ...attributes.map((a) => ({ value: a.key, label: a.label || a.key })),
                  ]}
                  searchLabel={intl.formatMessage(ft.searchAttributes)}
                  emptyText={intl.formatMessage(ft.noAttributes)}
                />
                <EditOnly>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={intl.formatMessage(ftv.conditionRemove, { n })}
                    onClick={() => {
                      setComposition(rule.composition.filter((_, j) => j !== i))
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </EditOnly>
              </div>
              <FieldError id={errorId}>{error}</FieldError>
            </div>
          )
        })}
        {onChange && rule.composition.length < MAX_COMPOSITION ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              disabled={attributes.length === 0}
              onClick={() => {
                setComposition([...rule.composition, { attribute: keys[0] ?? '', atLeast: 2, majority: false }])
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(ft.addCondition)}
            </Button>
            {attributes.length === 0 ? (
              <span className="text-xs text-muted-foreground">{intl.formatMessage(ft.needAttributes)}</span>
            ) : null}
          </div>
        ) : null}
        {(
          [
            ['alternatesCount', ft.alternatesCount],
            ['remoteCounts', ft.remoteCounts],
            ['recusedCount', ft.recusedCount],
          ] as const
        ).map(([flag, label]) => (
          <Label key={flag} className="py-1 font-normal">
            <Checkbox
              disabled={off}
              checked={rule[flag]}
              onCheckedChange={(checked) => {
                set({ [flag]: checked })
              }}
            />
            {intl.formatMessage(label)}
          </Label>
        ))}
      </Row>
    </ReadOnlyFieldset>
  )
}
