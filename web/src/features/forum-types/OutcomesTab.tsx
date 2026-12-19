import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { Checkbox } from '@/components/ui/checkbox'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from '@/components/ui/table'
import type { TermValues } from '@/features/terms/terms'
import { effects, meaningLabels } from './labels'
import { ft, ftt, ftv } from './messages'
import { OUTCOME_KINDS, type OutcomeKind, type TypeSettings } from './settings'
import { TableScroll } from '@/components/page/TableScroll'

type Outcomes = TypeSettings['outcomes']

/** On phones the headers wrap, so the four columns fit the width without a sideways scroll. */
const phoneWrap = 'max-sm:h-auto max-sm:py-2 max-sm:whitespace-normal'

/** Kinds numbered as resolutions when switched on, as the presets do (ADR-0056). */
const NUMBERED_BY_DEFAULT: OutcomeKind[] = ['APPROVED', 'APPROVED_WITH_CONDITIONS', 'REJECTED']

/**
 * The Outcomes tab (flow J5): which decisions the committee records, the organisation's label for each and whether it
 * is numbered as a resolution. Meanings are fixed in code; labels are the organisation's. Read-only unless a draft.
 */
export function OutcomesTab({
  outcomes,
  onChange,
  errors,
  terms,
}: {
  outcomes: Outcomes
  onChange?: (outcomes: Outcomes) => void
  errors: Record<string, string>
  terms: TermValues
}) {
  const intl = useIntl()
  const id = useId()
  // Which outcomes are on, as a whole ("Use at least Approved or Noted."): under the table, on every "On" box.
  const listError = errors.outcomes
  const listErrorId = `${id}-error`
  // A kind switched off and on again gets back the label it had.
  const [remembered, setRemembered] = useState(() => new Map(outcomes.map((o) => [o.kind, o])))
  const meaning = (kind: OutcomeKind) => intl.formatMessage(meaningLabels[kind], terms)
  const index = (kind: OutcomeKind) => outcomes.findIndex((o) => o.kind === kind)

  const toggle = (kind: OutcomeKind, on: boolean) => {
    if (!onChange) return
    if (!on) {
      onChange(outcomes.filter((o) => o.kind !== kind))
      return
    }
    const back = remembered.get(kind) ?? {
      kind,
      label: meaning(kind),
      resolution: NUMBERED_BY_DEFAULT.includes(kind),
    }
    // Kept in the fixed order of the kinds.
    onChange(OUTCOME_KINDS.flatMap((k) => (k === kind ? [back] : outcomes.filter((o) => o.kind === k))))
  }
  const update = (kind: OutcomeKind, next: Partial<Outcomes[number]>) => {
    if (!onChange) return
    const changed = outcomes.map((o) => (o.kind === kind ? { ...o, ...next } : o))
    setRemembered(new Map([...remembered, ...changed.map((o) => [o.kind, o] as const)]))
    onChange(changed)
  }

  return (
    <ReadOnlyFieldset className="flex max-w-4xl flex-col gap-3">
      <legend className="sr-only">{intl.formatMessage(ft.tabOutcomes)}</legend>
      <p className="text-sm text-muted-foreground">{intl.formatMessage(ftt.outcomesLead, terms)}</p>
      <div className="flex flex-col gap-1.5" data-slot="field" data-invalid={listError ? '' : undefined}>
        {/* On phones the four columns share the width (no sideways scroll); wider, the table keeps 36rem and its scroll area can take the focus. The kit's table parts on DataTable's card (owner feedback 2026-12-19). */}
        <TableScroll
          role="region"
          aria-label={intl.formatMessage(ft.outcomesCaption)}
          tabIndex={0}
          className="rounded-lg border bg-card outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <table data-slot="table" className="w-full text-sm sm:min-w-[36rem]">
            <caption className="sr-only">{intl.formatMessage(ft.outcomesCaption)}</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead scope="col" className={`w-16 ${phoneWrap}`}>
                  {intl.formatMessage(ft.colOn)}
                </TableHead>
                <TableHead scope="col" className={phoneWrap}>
                  {intl.formatMessage(ft.colMeaning)}
                </TableHead>
                <TableHead scope="col" className={phoneWrap}>
                  {intl.formatMessage(ft.colLabel)}
                </TableHead>
                <TableHead scope="col" className={phoneWrap}>
                  {intl.formatMessage(ft.colResolution)}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {OUTCOME_KINDS.map((kind) => {
                const i = index(kind)
                const outcome = i >= 0 ? outcomes[i] : undefined
                const name = meaning(kind)
                const error =
                  i >= 0 ? (errors[`outcomes[${String(i)}].label`] ?? errors[`outcomes[${String(i)}].kind`]) : undefined
                const errorId = `${id}-${kind}-error`
                return (
                  <TableRow key={kind} className="align-top hover:bg-transparent">
                    <TableCell className="align-top">
                      <Checkbox
                        className="mt-2"
                        aria-label={intl.formatMessage(ftv.outcomeUse, { meaning: name })}
                        aria-invalid={listError ? true : undefined}
                        aria-describedby={listError ? listErrorId : undefined}
                        disabled={!onChange}
                        checked={Boolean(outcome)}
                        onCheckedChange={(checked) => {
                          toggle(kind, checked)
                        }}
                      />
                    </TableCell>
                    <TableRowHead className="pt-4 align-top font-normal">{name}</TableRowHead>
                    <TableCell className="align-top">
                      <div className="flex flex-col gap-1" data-slot="field" data-invalid={error ? '' : undefined}>
                        <Input
                          aria-label={intl.formatMessage(ftv.outcomeLabel, { meaning: name })}
                          aria-invalid={error ? true : undefined}
                          aria-describedby={error ? errorId : undefined}
                          disabled={!outcome}
                          value={outcome?.label ?? remembered.get(kind)?.label ?? name}
                          onChange={(e) => {
                            update(kind, { label: e.target.value })
                          }}
                        />
                        <FieldError id={errorId}>{error}</FieldError>
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <Checkbox
                        className="mt-2"
                        aria-label={intl.formatMessage(ftv.outcomeResolution, { meaning: name })}
                        disabled={!onChange || !outcome}
                        checked={outcome?.resolution ?? false}
                        onCheckedChange={(checked) => {
                          update(kind, { resolution: checked })
                        }}
                      />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </table>
        </TableScroll>
        <FieldError id={listErrorId}>{listError}</FieldError>
      </div>
      <details className="rounded-md border p-3 text-sm">
        <summary className="min-h-8 cursor-pointer font-medium">{intl.formatMessage(ft.outcomesHelp)}</summary>
        <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
          {OUTCOME_KINDS.map((kind) => (
            <div key={kind} className="contents">
              <dt className="font-medium">{meaning(kind)}</dt>
              <dd className="text-muted-foreground">{intl.formatMessage(effects[kind], terms)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </ReadOnlyFieldset>
  )
}
