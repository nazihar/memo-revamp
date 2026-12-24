import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { FORM_COLUMN, FORM_COLUMNS } from '@/components/page/widths'
import { Button } from '@/components/ui/button'
import { Field, FieldError } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { ft, ftv } from './messages'
import { NumberInput } from './NumberInput'
import { LATE_MODES, MAX_REMINDERS, type Papers, type TypeSettings } from './settings'

/**
 * The Terms tab (flow J6): the usual term of office, the most consecutive terms (a warning, never a block) and when the
 * secretary is reminded before a term ends; then papers for meetings (Phase 4 E02 T4, flow M, ADR-0059): when papers are
 * due, what happens to a late one, and when the secretaries are reminded of a paper waiting for triage. Read-only unless
 * the version is a draft ([onChange] set).
 */
export function TermsTab({
  settings,
  onChange,
  errors,
}: {
  settings: TypeSettings
  onChange?: (next: Partial<TypeSettings>) => void
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const id = useId()
  const set = (next: Partial<TypeSettings>) => onChange?.(next)
  const days = settings.reminderDays
  // The server names the list as a whole ("At most 3 reminders."); the editor names each row.
  const remindersError = errors['termPolicy.reminderDays']
  const papers = settings.submissionPolicy
  const setPapers = (next: Partial<Papers>) => {
    set({ submissionPolicy: { ...papers, ...next } })
  }
  return (
    <ReadOnlyFieldset className={FORM_COLUMNS}>
      <legend className="sr-only">{intl.formatMessage(ft.tabTerms)}</legend>
      <div className={FORM_COLUMN}>
        <Field
          label={intl.formatMessage(ft.termMonths)}
          hint={intl.formatMessage(ft.termMonthsHint)}
          optional
          error={errors['termPolicy.termMonths']}
        >
          {(p) => (
            <NumberInput
              {...p}
              value={settings.termMonths}
              onChange={(termMonths) => {
                set({ termMonths })
              }}
            />
          )}
        </Field>
        <Field
          label={intl.formatMessage(ft.maxTerms)}
          hint={intl.formatMessage(ft.maxTermsHint)}
          optional
          error={errors['termPolicy.maxTerms']}
        >
          {(p) => (
            <NumberInput
              {...p}
              value={settings.maxTerms}
              onChange={(maxTerms) => {
                set({ maxTerms })
              }}
            />
          )}
        </Field>
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={remindersError ? `${id}-hint ${id}-error` : `${id}-hint`}
          data-slot="field"
          data-invalid={remindersError ? '' : undefined}
        >
          <legend className="text-sm font-medium">{intl.formatMessage(ft.reminders)}</legend>
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {intl.formatMessage(ft.remindersHint)}
          </p>
          {days.length === 0 ? <p className="text-sm">{intl.formatMessage(ft.noReminders)}</p> : null}
          <ul className="flex flex-col gap-2">
            {days.map((d, i) => {
              const n = i + 1
              const error = errors[`termPolicy.reminderDays[${String(i)}]`]
              const errorId = `${id}-${String(i)}-error`
              const describedBy = [error ? errorId : '', remindersError ? `${id}-error` : ''].filter(Boolean).join(' ')
              return (
                <li
                  key={String(i)}
                  className="flex flex-col gap-1"
                  data-slot="field"
                  data-invalid={error ? '' : undefined}
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <NumberInput
                      aria-label={intl.formatMessage(ftv.reminder, { n })}
                      aria-invalid={error || remindersError ? true : undefined}
                      aria-describedby={describedBy || undefined}
                      value={d}
                      onChange={(value) => {
                        set({ reminderDays: days.map((x, j) => (j === i ? value : x)) })
                      }}
                    />
                    <span>{intl.formatMessage(ft.daysBefore)}</span>
                    {onChange ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={intl.formatMessage(ftv.reminderRemove, { n })}
                        onClick={() => {
                          set({ reminderDays: days.filter((_, j) => j !== i) })
                        }}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                  <FieldError id={errorId}>{error}</FieldError>
                </li>
              )
            })}
          </ul>
          <FieldError id={`${id}-error`}>{remindersError}</FieldError>
          {onChange && days.length < MAX_REMINDERS ? (
            <div>
              <Button
                variant="outline"
                onClick={() => {
                  set({ reminderDays: [...days, null] })
                }}
              >
                <Plus aria-hidden="true" />
                {intl.formatMessage(ft.addReminder)}
              </Button>
            </div>
          ) : null}
        </fieldset>
      </div>
      <div className={FORM_COLUMN}>
        <fieldset className="flex flex-col gap-4 border-t pt-4" aria-describedby="papers-lead">
          <legend className="text-base font-semibold">{intl.formatMessage(ft.papers)}</legend>
          <p id="papers-lead" className="text-xs text-muted-foreground">
            {intl.formatMessage(ft.papersLead)}
          </p>
          <Field
            label={intl.formatMessage(ft.deadline)}
            hint={intl.formatMessage(ft.deadlineHint)}
            required
            error={errors['submissionPolicy.deadlineWorkingDays']}
          >
            {(p) => (
              <NumberInput
                {...p}
                value={papers.deadlineWorkingDays}
                onChange={(deadlineWorkingDays) => {
                  setPapers({ deadlineWorkingDays })
                }}
              />
            )}
          </Field>
          {/* Three choices that stay in view: radios (redesign E02 T3, design §5). */}
          <div className="flex flex-col gap-1.5">
            <p id="late-mode-label" className="text-sm font-medium">
              {intl.formatMessage(ft.lateMode)}
            </p>
            <RadioGroup
              aria-labelledby="late-mode-label"
              aria-describedby="late-mode-hint"
              disabled={!onChange}
              value={papers.lateMode}
              onValueChange={(value) => {
                setPapers({ lateMode: LATE_MODES.find((m) => m === value) ?? 'CHAIR_APPROVAL' })
              }}
              className="gap-3 py-1"
            >
              {LATE_MODES.map((m) => (
                <Label key={m} className="font-normal">
                  <RadioGroupItem value={m} />
                  {intl.formatMessage(ft[m])}
                </Label>
              ))}
            </RadioGroup>
            <p id="late-mode-hint" className="text-xs text-muted-foreground">
              {intl.formatMessage(ft.lateHint)}
            </p>
          </div>
          <Field
            label={intl.formatMessage(ft.triage)}
            hint={intl.formatMessage(ft.triageHint)}
            required
            error={errors['submissionPolicy.triageWorkingDays']}
          >
            {(p) => (
              <NumberInput
                {...p}
                value={papers.triageWorkingDays}
                onChange={(triageWorkingDays) => {
                  setPapers({ triageWorkingDays })
                }}
              />
            )}
          </Field>
        </fieldset>
      </div>
    </ReadOnlyFieldset>
  )
}
