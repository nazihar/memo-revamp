import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { previewNumbering } from '@/api/generated/sdk.gen'
import type { NumberPart, Numbering } from '@/api/generated/types.gen'
import { EditOnly, ReadOnlyFieldset } from '@/components/admin/read-only'
import { useEditable } from '@/components/admin/read-only-context'
import { useVersionProblems } from '@/components/admin/version-problems'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioField } from '@/components/ui/radio-field'
import { SimpleSelect } from '@/components/ui/select'
import { monthName, PART_LABELS } from './labels'
import { tm, tmv } from './messages'

const KINDS: NumberPart['kind'][] = ['TYPE_CODE', 'UNIT_CODE', 'YEAR', 'FINANCIAL_YEAR', 'SEQUENCE']
/** How a year looks with 4 or 2 digits: numbers, the same in every language. */
const YEAR_SAMPLE = { long: '2026', short: '26' }
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)

/**
 * The Numbering tab (design E01 §10 flow A5, ADR-0044; redesign E07 T5): two cards. "Number parts" holds the parts in
 * order and an example from the server's own renderer (D5: an example of the form, not the next numbers); "How it
 * counts" holds the series, when it restarts, the financial year's first month, whether it counts per unit and when
 * memos are numbered. Read-only outside an editable draft.
 */
export function NumberingTab({
  numbering,
  code,
  onChange,
}: {
  numbering: Numbering
  code: string
  onChange: (numbering: Numbering) => void
}) {
  const intl = useIntl()
  const editable = useEditable()
  const errors = useVersionProblems()
  const [sample, setSample] = useState<{ samples: string[]; problems: string[] }>()
  const set = (next: Partial<Numbering>) => {
    if (editable) onChange({ ...numbering, ...next })
  }
  const parts = numbering.parts
  const setPart = (i: number, part: NumberPart) => {
    set({ parts: parts.map((p, j) => (i === j ? part : p)) })
  }
  const move = (from: number, to: number) => {
    const next = [...parts]
    const [item] = next.splice(from, 1)
    if (item) next.splice(to, 0, item)
    set({ parts: next })
  }
  // The financial year's first month matters only when something follows the financial year.
  const financial = numbering.reset === 'FINANCIAL_YEAR' || parts.some((p) => p.kind === 'FINANCIAL_YEAR')

  const body = JSON.stringify(numbering)
  useEffect(() => {
    const timer = setTimeout(() => {
      previewNumbering({ body: { numbering, typeCode: code || 'CODE' }, throwOnError: true })
        .then((r) => {
          setSample({ samples: r.data.samples, problems: r.data.problems.map((p) => p.message ?? p.code ?? '') })
        })
        .catch(() => {
          setSample(undefined)
        })
    }, 300)
    return () => {
      clearTimeout(timer)
    }
    // The body string stands for the numbering object, so equal numberings do not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, code])

  return (
    <ReadOnlyFieldset className="flex max-w-3xl flex-col gap-4" legend={intl.formatMessage(tm.tabNumbering)}>
      <Card role="group" aria-labelledby="numbering-parts">
        <CardHeader>
          <CardTitle as="h2" id="numbering-parts" className="text-base">
            {intl.formatMessage(tm.parts)}
          </CardTitle>
          <CardDescription>{intl.formatMessage(tm.numberingLead)}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <ol className="flex flex-col gap-2">
            {parts.map((part, i) => {
              const name = intl.formatMessage(PART_LABELS[part.kind])
              return (
                <li
                  key={`${String(i)}-${part.kind}`}
                  className="flex flex-wrap items-center gap-2 rounded-md border p-2"
                >
                  <span className="w-32 text-sm font-medium">{name}</span>
                  {part.kind === 'TEXT' ? (
                    <Input
                      aria-label={name}
                      className="w-40"
                      maxLength={20}
                      value={part.text ?? ''}
                      onChange={(e) => {
                        setPart(i, { ...part, text: e.target.value })
                      }}
                    />
                  ) : null}
                  {part.kind === 'YEAR' ? (
                    <SimpleSelect
                      aria-label={intl.formatMessage(tm.digits)}
                      className="w-24"
                      disabled={!editable}
                      value={String(part.digits ?? 4)}
                      onValueChange={(digits) => {
                        setPart(i, { ...part, digits: Number(digits) })
                      }}
                      options={[
                        { value: '4', label: YEAR_SAMPLE.long },
                        { value: '2', label: YEAR_SAMPLE.short },
                      ]}
                    />
                  ) : null}
                  {part.kind === 'FINANCIAL_YEAR' ? (
                    <SimpleSelect<'LONG' | 'SHORT'>
                      aria-label={name}
                      className="w-28"
                      disabled={!editable}
                      value={part.style ?? 'LONG'}
                      onValueChange={(style) => {
                        setPart(i, { ...part, style })
                      }}
                      options={[
                        { value: 'LONG', label: intl.formatMessage(tm.styleLong) },
                        { value: 'SHORT', label: intl.formatMessage(tm.styleShort) },
                      ]}
                    />
                  ) : null}
                  {part.kind === 'SEQUENCE' ? (
                    <label className="flex items-center gap-2 text-sm">
                      {intl.formatMessage(tm.digits)}
                      <Input
                        inputMode="numeric"
                        className="w-20"
                        value={String(part.digits ?? 4)}
                        onChange={(e) => {
                          setPart(i, { ...part, digits: Number.parseInt(e.target.value, 10) || 1 })
                        }}
                      />
                    </label>
                  ) : null}
                  <EditOnly>
                    <span className="ms-auto flex gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        disabled={i === 0}
                        aria-label={intl.formatMessage(tmv.moveUp, { name })}
                        onClick={() => {
                          move(i, i - 1)
                        }}
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        disabled={i === parts.length - 1}
                        aria-label={intl.formatMessage(tmv.moveDown, { name })}
                        onClick={() => {
                          move(i, i + 1)
                        }}
                      >
                        <ArrowDown aria-hidden="true" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={intl.formatMessage(tmv.remove, { name })}
                        onClick={() => {
                          set({ parts: parts.filter((_, j) => j !== i) })
                        }}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </span>
                  </EditOnly>
                </li>
              )
            })}
          </ol>
          <EditOnly>
            <div role="group" aria-label={intl.formatMessage(tm.addPart)} className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">{intl.formatMessage(tm.addPart)}</span>
              {(['TEXT', ...KINDS] as NumberPart['kind'][]).map((kind) => (
                <Button
                  key={kind}
                  variant="outline"
                  onClick={() => {
                    const part: NumberPart =
                      kind === 'TEXT'
                        ? { kind, text: '-' }
                        : kind === 'YEAR'
                          ? { kind, digits: 4 }
                          : kind === 'SEQUENCE'
                            ? { kind, digits: 4 }
                            : kind === 'FINANCIAL_YEAR'
                              ? { kind, style: 'LONG' }
                              : { kind }
                    set({ parts: [...parts, part] })
                  }}
                >
                  <Plus aria-hidden="true" />
                  {intl.formatMessage(PART_LABELS[kind])}
                </Button>
              ))}
            </div>
          </EditOnly>

          <section
            aria-labelledby="sample-title"
            aria-live="polite"
            className="flex flex-col gap-1 rounded-md border bg-muted/30 p-3"
          >
            <h3 id="sample-title" className="text-sm font-medium">
              {intl.formatMessage(tm.sample)}
            </h3>
            {sample?.samples.length ? (
              <ul className="flex flex-wrap gap-4 font-mono text-base" dir="ltr">
                {sample.samples.map((s, i) => (
                  <li key={`${String(i)}-${s}`}>{s}</li>
                ))}
              </ul>
            ) : null}
            {sample?.problems.length ? (
              <ul className="list-disc ps-5 text-sm text-destructive">
                {sample.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : null}
            {errors['numbering/parts'] ? <p className="text-sm text-destructive">{errors['numbering/parts']}</p> : null}
            <p className="text-xs text-muted-foreground">
              {intl.formatMessage(numbering.reset === 'NEVER' ? tm.sampleNote : tm.sampleNoteRestart)}
            </p>
          </section>
        </CardContent>
      </Card>

      <Card role="group" aria-labelledby="numbering-counts">
        <CardHeader>
          <CardTitle as="h2" id="numbering-counts" className="text-base">
            {intl.formatMessage(tm.howItCounts)}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field
            label={intl.formatMessage(tm.series)}
            hint={intl.formatMessage(tm.seriesHint)}
            error={errors['numbering/series']}
          >
            {(p) => (
              <Input
                {...p}
                maxLength={50}
                value={numbering.series}
                onChange={(e) => {
                  set({ series: e.target.value.toLowerCase() })
                }}
              />
            )}
          </Field>
          <RadioField<Numbering['reset']>
            label={intl.formatMessage(tm.reset)}
            error={errors['numbering/reset']}
            disabled={!editable}
            value={numbering.reset}
            onValueChange={(reset) => {
              set({ reset })
            }}
            options={[
              { value: 'NEVER', label: intl.formatMessage(tm.resetNever) },
              { value: 'YEARLY', label: intl.formatMessage(tm.resetYearly) },
              { value: 'FINANCIAL_YEAR', label: intl.formatMessage(tm.resetFinancial) },
            ]}
          />
          {financial ? (
            <Field label={intl.formatMessage(tm.fyStart)}>
              {(p) => (
                // Twelve months: a Combobox, so a month can be typed (redesign E02 T6b, design §5).
                <ComboboxSelect
                  {...p}
                  disabled={!editable}
                  value={String(numbering.fyStartMonth)}
                  onValueChange={(month) => {
                    if (month !== null) set({ fyStartMonth: Number(month) })
                  }}
                  options={MONTHS.map((month) => ({ value: String(month), label: monthName(intl, month) }))}
                  searchLabel={intl.formatMessage(tm.searchMonths)}
                  emptyText={intl.formatMessage(tm.noMonths)}
                />
              )}
            </Field>
          ) : null}
          <RadioField<Numbering['countPer']>
            label={intl.formatMessage(tm.countPer)}
            error={errors['numbering/countPer']}
            disabled={!editable}
            value={numbering.countPer}
            onValueChange={(countPer) => {
              set({ countPer })
            }}
            options={[
              { value: 'SERIES', label: intl.formatMessage(tm.countSeries) },
              { value: 'UNIT', label: intl.formatMessage(tm.countUnit) },
            ]}
          />
          <RadioField<Numbering['moment']>
            label={intl.formatMessage(tm.moment)}
            disabled={!editable}
            value={numbering.moment}
            onValueChange={(moment) => {
              set({ moment })
            }}
            options={[
              { value: 'ON_SUBMIT', label: intl.formatMessage(tm.onSubmit) },
              { value: 'ON_APPROVAL', label: intl.formatMessage(tm.onApproval) },
            ]}
          />
        </CardContent>
      </Card>
    </ReadOnlyFieldset>
  )
}
