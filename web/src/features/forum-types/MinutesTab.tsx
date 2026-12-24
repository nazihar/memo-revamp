import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Copy, Plus, TriangleAlert, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getForumTypeMinutesTemplateOptions,
  getForumTypeMinutesTemplateQueryKey,
  getForumTypeVersionQueryKey,
  signingStatusOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import { previewResolutionNumbering } from '@/api/generated/sdk.gen'
import type {
  MinutesPolicy,
  MinutesTemplateProblemView,
  ResolutionNumberPart,
  ResolutionNumbering,
  SigningPolicy,
} from '@/api/generated/types.gen'
import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { DocViewer } from '@/components/doc-viewer/DocViewer'
import { FileUpload } from '@/components/page/FileUpload'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { FORM_COLUMN, FORM_COLUMNS } from '@/components/page/widths'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldError } from '@/components/ui/field'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { SimpleSelect } from '@/components/ui/select'
import { useToast } from '@/components/ui/toast-context'
import { cn } from '@/lib/utils'
import { useTerms } from '@/features/terms/terms'
import { fmm, fmmt, fmmv } from './minutes-messages'
import { NumberInput } from './NumberInput'
import { shownNumber, typedNumber } from './settings'
import { templatePreview } from './template-preview'

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx'
const MAX_BYTES = 10 * 1024 * 1024
const KINDS: ResolutionNumberPart['kind'][] = [
  'TEXT',
  'COMMITTEE_CODE',
  'YEAR',
  'FINANCIAL_YEAR',
  'MEETING_NUMBER',
  'SEQUENCE',
]
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)
/** How a year looks with 4 or 2 digits: numbers, the same in every language. */
const YEAR_SAMPLE = { long: '2026', short: '26' }
const written = (tag: string) => `{{${tag}}}`

const PART_LABELS = {
  TEXT: fmm.partTEXT,
  COMMITTEE_CODE: fmm.partCOMMITTEE_CODE,
  YEAR: fmm.partYEAR,
  FINANCIAL_YEAR: fmm.partFINANCIAL_YEAR,
  MEETING_NUMBER: fmm.partMEETING_NUMBER,
  SEQUENCE: fmm.partSEQUENCE,
}

/**
 * The committee type's Minutes tab (flow AI, design §1.8): how minutes are approved (at the next meeting, or by
 * circulation then noted), the working days members have to comment and after which the secretary is reminded, when a
 * memo moves on after the committee decides, the resolution numbers (parts, when they start again, and a live example
 * from the server's own renderer), and the minutes template (built-in or uploaded, what its check found in words,
 * deprecated tags, a preview with a sample meeting and the list of tags). Changed on a draft ([onChange] set), reviewed
 * by a second administrator like the rest of the type.
 */
export function MinutesTab({
  minutes,
  onChange,
  errors,
  typeId,
  number,
  unsaved,
}: {
  minutes: MinutesPolicy
  onChange?: (minutes: MinutesPolicy) => void
  errors: Record<string, string>
  typeId: string
  number: number
  unsaved: boolean
}) {
  const intl = useIntl()
  const terms = useTerms()
  const id = useId()
  const set = (next: Partial<MinutesPolicy>) => onChange?.({ ...minutes, ...next })
  // The kit's radios are not form elements, so the disabled fieldset does not reach them: each says so.
  const off = !onChange
  return (
    <div className="flex flex-col gap-6">
      <ReadOnlyFieldset className={FORM_COLUMNS}>
        <legend className="sr-only">{intl.formatMessage(fmm.tab)}</legend>
        <div className={FORM_COLUMN}>
          <fieldset className="flex flex-col gap-2">
            <legend id={`${id}-approval`} className="text-base font-semibold">
              {intl.formatMessage(fmm.approval)}
            </legend>
            <p className="text-xs text-muted-foreground">{intl.formatMessage(fmmt.approvalLead, terms)}</p>
            <Choices
              labelledBy={`${id}-approval`}
              disabled={off}
              value={minutes.approval}
              choices={[
                { value: 'AT_NEXT_MEETING', label: intl.formatMessage(fmm.atNextMeeting) },
                { value: 'BY_CIRCULATION', label: intl.formatMessage(fmm.byCirculation) },
              ]}
              onChange={(approval) => {
                set({ approval })
              }}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={intl.formatMessage(fmm.circulationDays)}
                hint={intl.formatMessage(fmm.circulationDaysHint)}
                error={errors['minutes/circulationWorkingDays']}
                required
              >
                {(p) => (
                  <NumberInput
                    {...p}
                    value={shownNumber(minutes.circulationWorkingDays)}
                    onChange={(v) => {
                      set({ circulationWorkingDays: typedNumber(v) })
                    }}
                  />
                )}
              </Field>
              <Field
                label={intl.formatMessage(fmm.draftDays)}
                hint={intl.formatMessage(fmm.draftDaysHint)}
                error={errors['minutes/draftWorkingDays']}
                required
              >
                {(p) => (
                  <NumberInput
                    {...p}
                    value={shownNumber(minutes.draftWorkingDays)}
                    onChange={(v) => {
                      set({ draftWorkingDays: typedNumber(v) })
                    }}
                  />
                )}
              </Field>
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-1 border-t pt-4">
            <legend id={`${id}-memo`} className="text-base font-semibold">
              {intl.formatMessage(fmm.memoResumes)}
            </legend>
            <Choices
              labelledBy={`${id}-memo`}
              disabled={off}
              value={minutes.memoResumes}
              choices={[
                { value: 'AT_MEETING_END', label: intl.formatMessage(fmm.atMeetingEnd) },
                { value: 'ON_MINUTES_APPROVAL', label: intl.formatMessage(fmm.onApproval) },
              ]}
              onChange={(memoResumes) => {
                set({ memoResumes })
              }}
            />
            <p className="text-xs text-muted-foreground">{intl.formatMessage(fmmt.memoResumesLead, terms)}</p>
          </fieldset>
        </div>
        <div className={FORM_COLUMN}>
          <Numbering
            numbering={minutes.resolutionNumbering}
            errors={errors}
            {...(onChange
              ? {
                  onChange: (resolutionNumbering: ResolutionNumbering) => {
                    set({ resolutionNumbering })
                  },
                }
              : {})}
          />
          <Signing
            signing={minutes.signing}
            errors={errors}
            {...(onChange
              ? {
                  onChange: (signing: SigningPolicy) => {
                    set({ signing })
                  },
                }
              : {})}
          />
        </div>
      </ReadOnlyFieldset>
      <Template
        typeId={typeId}
        number={number}
        draft={Boolean(onChange)}
        unsaved={unsaved}
        error={errors['minutes/templateFileId']}
      />
    </div>
  )
}

/** The roles each list offers, in the order they are stored and shown (design E06 §4.4). */
const SIGNING_ROLES: Record<keyof SigningPolicy, SigningPolicy['minutes']> = {
  minutes: ['CHAIR', 'SECRETARY'],
  extracts: ['ISSUER', 'CHAIR'],
}

/**
 * Who signs (Phase 5 E06 T5, flow S6): the record's signers (the chair, a secretary) and an extract's (the secretary who
 * issues it, the chair), as ticks; an empty list asks for no signatures. When the installation has signing switched
 * off, it says so: the choice is kept for when it is switched on.
 */
function Signing({
  signing,
  errors,
  onChange,
}: {
  signing: SigningPolicy
  errors: Record<string, string>
  onChange?: (signing: SigningPolicy) => void
}) {
  const intl = useIntl()
  const id = useId()
  const status = useQuery({ ...signingStatusOptions(), staleTime: 5 * 60_000 })
  const words = { CHAIR: fmm.signingChair, SECRETARY: fmm.signingSecretary, ISSUER: fmm.signingIssuer } as const
  const group = (list: keyof SigningPolicy, legend: string) => {
    const error = errors[`minutes/signing/${list}`]
    const errorId = `${id}-${list}-error`
    const chosen = signing[list]
    return (
      <fieldset
        className="flex flex-col gap-1"
        data-slot="field"
        data-invalid={error ? '' : undefined}
        aria-describedby={error ? errorId : undefined}
      >
        <legend className="text-sm font-medium">{legend}</legend>
        {SIGNING_ROLES[list].map((role) => (
          <label key={role} className="flex items-center gap-2.5 py-1 text-sm touch:min-h-11">
            <Checkbox
              checked={chosen.includes(role)}
              disabled={!onChange}
              aria-invalid={error ? true : undefined}
              onCheckedChange={(checked) => {
                // Kept in the list's own order, whatever order they are ticked in.
                const next = SIGNING_ROLES[list].filter((r) => (r === role ? checked : chosen.includes(r)))
                onChange?.({ ...signing, [list]: next })
              }}
            />
            {intl.formatMessage(words[role])}
          </label>
        ))}
        <FieldError id={errorId}>{error}</FieldError>
      </fieldset>
    )
  }
  return (
    <section aria-labelledby={`${id}-signing`} className="flex flex-col gap-3 border-t pt-4">
      <h3 id={`${id}-signing`} className="text-sm font-semibold">
        {intl.formatMessage(fmm.signatures)}
      </h3>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(fmm.signingLead)}</p>
      {status.data && !status.data.enabled ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(fmm.signingOff)}</p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {group('minutes', intl.formatMessage(fmm.signingMinutes))}
        {group('extracts', intl.formatMessage(fmm.signingExtracts))}
      </div>
    </section>
  )
}

/** Radios in the kit's RadioGroup, named by the fieldset's legend ([labelledBy]). */
function Choices<T extends string>({
  labelledBy,
  errorId,
  disabled,
  value,
  choices,
  onChange,
}: {
  labelledBy: string
  /** The id of the problem under the radios: they say it and turn red. */
  errorId?: string
  disabled: boolean
  value: T
  choices: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      aria-describedby={errorId}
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
          <RadioGroupItem value={c.value} aria-invalid={errorId ? true : undefined} />
          {c.label}
        </Label>
      ))}
    </RadioGroup>
  )
}

/** The resolution number's parts in order, when it starts again, and the server's example ("BRC/2026/014"). */
function Numbering({
  numbering,
  errors,
  onChange,
}: {
  numbering: ResolutionNumbering
  errors: Record<string, string>
  onChange?: (numbering: ResolutionNumbering) => void
}) {
  const intl = useIntl()
  const id = useId()
  const off = !onChange
  const [sample, setSample] = useState<{ samples: string[]; problems: string[] }>()
  const set = (next: Partial<ResolutionNumbering>) => onChange?.({ ...numbering, ...next })
  const parts = numbering.parts
  const setPart = (i: number, part: ResolutionNumberPart) => {
    set({ parts: parts.map((p, j) => (i === j ? part : p)) })
  }
  const move = (from: number, to: number) => {
    const next = [...parts]
    const [item] = next.splice(from, 1)
    if (item) next.splice(to, 0, item)
    set({ parts: next })
  }
  const body = JSON.stringify(numbering)
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      previewResolutionNumbering({ body: { numbering }, throwOnError: true })
        .then((r) => {
          if (!cancelled) {
            setSample({ samples: r.data.samples, problems: r.data.problems.map((p) => p.message ?? p.code ?? '') })
          }
        })
        .catch(() => {
          if (!cancelled) setSample(undefined)
        })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // The body string stands for the numbering, so equal numberings do not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body])
  // Problems with the numbering (the editor's and the server's), each under what it is about.
  const at = 'minutes/resolutionNumbering'
  const partsError = errors[`${at}/parts`]
  const resetError = errors[`${at}/reset`]
  const fyError = errors[`${at}/fyStartMonth`]

  return (
    <section aria-labelledby="resolution-numbers" className="flex flex-col gap-3 border-t pt-4">
      <h3 id="resolution-numbers" className="text-sm font-semibold">
        {intl.formatMessage(fmm.numbers)}
      </h3>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(fmm.numbersLead)}</p>
      <div className="flex flex-col gap-1.5" data-slot="field" data-invalid={partsError ? '' : undefined}>
        <ol className="flex flex-col gap-2" aria-describedby={partsError ? `${id}-parts-error` : undefined}>
          {parts.map((part, i) => {
            const name = intl.formatMessage(PART_LABELS[part.kind])
            const error =
              errors[`${at}/parts/${String(i)}/text`] ??
              errors[`${at}/parts/${String(i)}/digits`] ??
              errors[`${at}/parts/${String(i)}/style`]
            const errorId = `${id}-part-${String(i)}-error`
            const wiring = error ? { 'aria-invalid': true as const, 'aria-describedby': errorId } : {}
            return (
              <li
                key={`${String(i)}-${part.kind}`}
                className={cn('flex flex-col gap-1 rounded-md border p-2', error && 'border-destructive')}
                data-slot="field"
                data-invalid={error ? '' : undefined}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-36 text-sm font-medium">{name}</span>
                  {part.kind === 'TEXT' ? (
                    <Input
                      {...wiring}
                      aria-label={name}
                      aria-required
                      dir="ltr"
                      className="w-32"
                      value={part.text ?? ''}
                      onChange={(e) => {
                        setPart(i, { ...part, text: e.target.value })
                      }}
                    />
                  ) : null}
                  {part.kind === 'YEAR' ? (
                    <SimpleSelect
                      aria-label={intl.formatMessage(fmm.digits)}
                      className="w-24"
                      disabled={off}
                      value={String(part.digits ?? 4)}
                      onValueChange={(next) => {
                        setPart(i, { ...part, digits: Number(next) })
                      }}
                      options={[
                        { value: '4', label: YEAR_SAMPLE.long },
                        { value: '2', label: YEAR_SAMPLE.short },
                      ]}
                    />
                  ) : null}
                  {part.kind === 'FINANCIAL_YEAR' ? (
                    <SimpleSelect<'LONG' | 'SHORT'>
                      {...wiring}
                      aria-label={name}
                      className="w-28"
                      disabled={off}
                      value={part.style ?? 'LONG'}
                      onValueChange={(style) => {
                        setPart(i, { ...part, style })
                      }}
                      options={[
                        { value: 'LONG', label: intl.formatMessage(fmm.styleLong) },
                        { value: 'SHORT', label: intl.formatMessage(fmm.styleShort) },
                      ]}
                    />
                  ) : null}
                  {part.kind === 'SEQUENCE' ? (
                    <label className="flex items-center gap-2 text-sm">
                      {intl.formatMessage(fmm.digits)}
                      <NumberInput
                        {...wiring}
                        aria-required
                        className="w-20"
                        value={shownNumber(part.digits)}
                        onChange={(digits) => {
                          setPart(i, { ...part, digits })
                        }}
                      />
                    </label>
                  ) : null}
                  {onChange ? (
                    <span className="ms-auto flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={i === 0}
                        aria-label={intl.formatMessage(fmmv.moveUp, { name })}
                        onClick={() => {
                          move(i, i - 1)
                        }}
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={i === parts.length - 1}
                        aria-label={intl.formatMessage(fmmv.moveDown, { name })}
                        onClick={() => {
                          move(i, i + 1)
                        }}
                      >
                        <ArrowDown aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={intl.formatMessage(fmmv.remove, { name })}
                        onClick={() => {
                          set({ parts: parts.filter((_, j) => j !== i) })
                        }}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </span>
                  ) : null}
                </div>
                <FieldError id={errorId}>{error}</FieldError>
              </li>
            )
          })}
        </ol>
        <FieldError id={`${id}-parts-error`}>{partsError}</FieldError>
      </div>
      {onChange ? (
        <div className="flex flex-wrap gap-2">
          {KINDS.map((kind) => (
            <Button
              key={kind}
              variant="outline"
              aria-label={intl.formatMessage(fmmv.add, { name: intl.formatMessage(PART_LABELS[kind]) })}
              onClick={() => {
                const part: ResolutionNumberPart =
                  kind === 'TEXT'
                    ? { kind, text: '/' }
                    : kind === 'YEAR'
                      ? { kind, digits: 4 }
                      : kind === 'SEQUENCE'
                        ? { kind, digits: 3 }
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
      ) : null}
      <fieldset className="flex flex-col gap-1" data-slot="field" data-invalid={resetError ? '' : undefined}>
        <legend id={`${id}-reset`} className="text-sm font-medium">
          {intl.formatMessage(fmm.reset)}
        </legend>
        <Choices
          labelledBy={`${id}-reset`}
          {...(resetError ? { errorId: `${id}-reset-error` } : {})}
          disabled={off}
          value={numbering.reset}
          choices={[
            { value: 'YEARLY', label: intl.formatMessage(fmm.resetYearly) },
            { value: 'FINANCIAL_YEAR', label: intl.formatMessage(fmm.resetFinancial) },
            { value: 'NEVER', label: intl.formatMessage(fmm.resetNever) },
          ]}
          onChange={(reset) => {
            set({ reset })
          }}
        />
        <FieldError id={`${id}-reset-error`}>{resetError}</FieldError>
      </fieldset>
      {numbering.reset === 'FINANCIAL_YEAR' || parts.some((p) => p.kind === 'FINANCIAL_YEAR') ? (
        <Field label={intl.formatMessage(fmm.fyStart)} error={fyError} className="w-56">
          {(p) => (
            <ComboboxSelect
              {...p}
              disabled={off}
              value={String(numbering.fyStartMonth)}
              onValueChange={(next) => {
                if (next !== null) set({ fyStartMonth: Number(next) })
              }}
              options={MONTHS.map((month) => ({
                value: String(month),
                label: intl.formatDate(new Date(Date.UTC(2026, month - 1, 1)), { month: 'long', timeZone: 'UTC' }),
              }))}
              searchLabel={intl.formatMessage(fmm.searchMonths)}
              emptyText={intl.formatMessage(fmm.noMonths)}
            />
          )}
        </Field>
      ) : null}
      <div aria-live="polite" className="rounded-md border bg-muted/30 p-3">
        <p className="text-sm font-medium">{intl.formatMessage(fmm.example)}</p>
        {sample?.samples.length ? (
          <p className="mt-1 font-mono text-base" dir="ltr">
            {sample.samples[1]
              ? intl.formatMessage(fmmv.exampleLine, { now: sample.samples[0] ?? '', next: sample.samples[1] })
              : intl.formatMessage(fmmv.exampleOne, { now: sample.samples[0] ?? '' })}
          </p>
        ) : !sample ? (
          <p className="mt-1 text-sm text-muted-foreground">{intl.formatMessage(fmm.exampleLoading)}</p>
        ) : null}
        {/* Why no example can be shown yet, in the example's own words: the problems themselves show under their
            parts once Save is pressed (owner feedback 2026-12-19: no errors before the first save). */}
        {sample?.problems.length ? (
          <ul className="mt-1 list-disc ps-5 text-sm text-muted-foreground">
            {sample.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  )
}

/**
 * The minutes template of the version: the built-in one or the upload, its problems in words ("word/document.xml,
 * paragraph 12: … is not a known tag. Did you mean {{item.notes}}?"), deprecated tags as warnings, refusals, upload on a
 * saved draft, a preview with the sample meeting in the document viewer, and the list of tags with Copy. The preview
 * stays enabled while the template has problems: the viewer says they must be fixed first (decision 3, Rules §6). The
 * preview, the tags and Copy work on every version, for a manager and an approver alike (E09-b, redesign E11 T6): a
 * published version's sample is filled from its own template.
 */
function Template({
  typeId,
  number,
  draft,
  unsaved,
  error,
}: {
  typeId: string
  number: number
  draft: boolean
  unsaved: boolean
  error?: string
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const path = { path: { typeId, number: String(number) } }
  const info = useQuery(getForumTypeMinutesTemplateOptions(path))
  const [previewing, setPreviewing] = useState(false)
  const previewButton = useRef<HTMLButtonElement>(null)
  // After an upload the draft's revision has moved on: the version is read again so the next Save's If-Match is current.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getForumTypeMinutesTemplateQueryKey(path) }),
      queryClient.invalidateQueries({ queryKey: getForumTypeVersionQueryKey(path) }),
    ])
  const copy = (tag: string) => {
    void navigator.clipboard.writeText(written(tag)).then(() => {
      toast.show(intl.formatMessage(fmm.copied), 'success')
    })
  }
  if (info.isPending) return <LoadingState rows={2} />
  if (info.isError) return <ErrorState error={info.error} onRetry={() => void info.refetch()} />
  const { template, problems, warnings, refusals, available, tags, owner } = info.data
  return (
    <section aria-labelledby="minutes-template" className="flex flex-col gap-3 border-t pt-4">
      <h3 id="minutes-template" className="text-sm font-semibold">
        {intl.formatMessage(fmm.template)}
      </h3>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>
          {template
            ? intl.formatMessage(fmmv.file, {
                name: template.name,
                size: `${intl.formatNumber(template.sizeBytes / 1024, { maximumFractionDigits: 0 })} KB`,
              })
            : intl.formatMessage(fmm.builtIn)}
        </span>
        <Button
          ref={previewButton}
          variant="outline"
          onClick={() => {
            setPreviewing(true)
          }}
        >
          {intl.formatMessage(fmm.preview)}
        </Button>
      </div>
      {/* The stored template's check, in the kit's alert: a report on the file, not a refusal of a save. */}
      {refusals.length ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>{intl.formatMessage(fmm.refusals)}</AlertTitle>
          <AlertDescription>
            <ul className="list-disc ps-5">
              {refusals.map((r) => (
                <li key={`${r.rule}-${r.where}`}>
                  {intl.formatMessage(fmmv.refusal, { rule: r.rule, where: r.where })}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      {problems.length ? (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>{intl.formatMessage(fmm.problems)}</AlertTitle>
          <AlertDescription>
            <ul className="flex list-disc flex-col gap-1 ps-5">
              {problems.map((p, i) => (
                <ProblemItem key={`${p.part}-${String(p.paragraph)}-${String(i)}`} problem={p} />
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      {warnings.length ? (
        <div className="rounded-md border border-status-warn-fg/40 bg-status-warn-bg p-3 text-sm">
          <p className="font-medium">{intl.formatMessage(fmm.warnings)}</p>
          <ul className="mt-1 flex list-disc flex-col gap-1 ps-5">
            {warnings.map((p, i) => (
              <ProblemItem key={`${p.part}-${String(p.paragraph)}-${String(i)}`} problem={p} />
            ))}
          </ul>
        </div>
      ) : null}
      {draft ? (
        unsaved ? (
          <p className="text-sm text-muted-foreground">{intl.formatMessage(fmm.uploadSaveFirst)}</p>
        ) : (
          <FileUpload
            label={intl.formatMessage(template ? fmm.replace : fmm.upload)}
            hint={intl.formatMessage(fmm.uploadHint)}
            purpose="forum.minutes-template"
            owner={owner}
            accept={DOCX}
            maxBytes={MAX_BYTES}
            error={error}
            onUploaded={() => void refresh()}
          />
        )
      ) : null}
      {/* Without the upload on screen, the version's problem with its template file still shows, in the kit's look. */}
      {draft && !unsaved ? null : <FieldError>{error}</FieldError>}
      {tags.length ? (
        <div className="text-sm">
          <p className="font-medium">{intl.formatMessage(fmm.used)}</p>
          <p className="font-mono text-xs text-muted-foreground" dir="ltr">
            {tags.map(written).join(' ')}
          </p>
        </div>
      ) : null}
      <details className="text-sm">
        <summary className="flex cursor-pointer items-center py-1 font-medium touch:min-h-11">
          {intl.formatMessage(fmm.tags)}
        </summary>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {available.map((t) => (
            <li key={t.tag} className="flex items-center justify-between gap-2 rounded border px-2 py-1">
              <span>
                <span className="font-mono text-xs" dir="ltr">
                  {written(t.tag)}
                </span>
                <span className="block text-xs text-muted-foreground">{t.label}</span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={intl.formatMessage(fmmv.copy, { tag: written(t.tag) })}
                onClick={() => {
                  copy(t.tag)
                }}
              >
                <Copy aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      </details>
      {previewing ? (
        <DocViewer
          use="template"
          title={intl.formatMessage(fmm.previewTitle)}
          open={templatePreview(typeId, number)}
          onClose={() => {
            setPreviewing(false)
            previewButton.current?.focus()
          }}
        />
      ) : null}
    </section>
  )
}

function ProblemItem({ problem }: { problem: MinutesTemplateProblemView }) {
  const intl = useIntl()
  return (
    <li>
      {intl.formatMessage(fmmv.problem, { code: problem.code, tag: problem.tag ? written(problem.tag) : '' })}
      <span className="block text-xs text-muted-foreground">
        {intl.formatMessage(fmmv.where, { part: problem.part, paragraph: problem.paragraph, excerpt: problem.excerpt })}
        {problem.suggestion ? (
          <span className="ms-1">
            {intl.formatMessage(fmmv.suggestion, { suggestion: written(problem.suggestion) })}
          </span>
        ) : null}
        {problem.note ? <span className="ms-1">{problem.note}</span> : null}
      </span>
    </li>
  )
}
