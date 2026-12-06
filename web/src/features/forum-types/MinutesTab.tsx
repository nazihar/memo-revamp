import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Copy, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getForumTypeMinutesTemplateOptions,
  getForumTypeMinutesTemplateQueryKey,
  getForumTypeVersionQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { previewResolutionNumbering } from '@/api/generated/sdk.gen'
import type {
  ForumTypeVersionResponse,
  MinutesPolicy,
  MinutesTemplateProblemView,
  ResolutionNumberPart,
  ResolutionNumbering,
} from '@/api/generated/types.gen'
import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { DocViewer } from '@/components/doc-viewer/DocViewer'
import { FileUpload } from '@/components/page/FileUpload'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { SimpleSelect } from '@/components/ui/select'
import { useToast } from '@/components/ui/toast-context'
import { useTerms } from '@/features/terms/terms'
import { ftl } from './messages'
import { fmm, fmmt, fmmv } from './minutes-messages'
import { NumberInput } from './NumberInput'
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
  state,
  unsaved,
}: {
  minutes: MinutesPolicy
  onChange?: (minutes: MinutesPolicy) => void
  errors: Record<string, string>
  typeId: string
  number: number
  /** The version's state: a sample preview is made from a draft only (the server's rule). */
  state: ForumTypeVersionResponse['state']
  unsaved: boolean
}) {
  const intl = useIntl()
  const terms = useTerms()
  const id = useId()
  const set = (next: Partial<MinutesPolicy>) => onChange?.({ ...minutes, ...next })
  // The kit's radios are not form elements, so the disabled fieldset does not reach them: each says so.
  const off = !onChange
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <ReadOnlyFieldset className="flex flex-col gap-5">
        <legend className="sr-only">{intl.formatMessage(fmm.tab)}</legend>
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
            >
              {(p) => (
                <NumberInput
                  {...p}
                  min={1}
                  max={20}
                  value={minutes.circulationWorkingDays}
                  onChange={(v) => {
                    set({ circulationWorkingDays: v ?? 0 })
                  }}
                />
              )}
            </Field>
            <Field
              label={intl.formatMessage(fmm.draftDays)}
              hint={intl.formatMessage(fmm.draftDaysHint)}
              error={errors['minutes/draftWorkingDays']}
            >
              {(p) => (
                <NumberInput
                  {...p}
                  min={1}
                  max={30}
                  value={minutes.draftWorkingDays}
                  onChange={(v) => {
                    set({ draftWorkingDays: v ?? 0 })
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
      </ReadOnlyFieldset>
      <Template
        typeId={typeId}
        number={number}
        draft={Boolean(onChange)}
        state={state}
        unsaved={unsaved}
        error={errors['minutes/templateFileId']}
      />
    </div>
  )
}

/** Radios in the kit's RadioGroup, named by the fieldset's legend ([labelledBy]). */
function Choices<T extends string>({
  labelledBy,
  disabled,
  value,
  choices,
  onChange,
}: {
  labelledBy: string
  disabled: boolean
  value: T
  choices: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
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
          <RadioGroupItem value={c.value} />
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
  const numberingErrors = Object.entries(errors).filter(([k]) => k.startsWith('minutes/resolutionNumbering'))

  return (
    <section aria-labelledby="resolution-numbers" className="flex flex-col gap-3 border-t pt-4">
      <h3 id="resolution-numbers" className="text-base font-semibold">
        {intl.formatMessage(fmm.numbers)}
      </h3>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(fmm.numbersLead)}</p>
      <ol className="flex flex-col gap-2">
        {parts.map((part, i) => {
          const name = intl.formatMessage(PART_LABELS[part.kind])
          return (
            <li key={`${String(i)}-${part.kind}`} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
              <span className="w-36 text-sm font-medium">{name}</span>
              {part.kind === 'TEXT' ? (
                <Input
                  aria-label={name}
                  dir="ltr"
                  className="w-32"
                  maxLength={20}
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
                  <Input
                    inputMode="numeric"
                    className="w-20"
                    value={String(part.digits ?? 3)}
                    onChange={(e) => {
                      setPart(i, { ...part, digits: Number.parseInt(e.target.value, 10) || 1 })
                    }}
                  />
                </label>
              ) : null}
              {onChange ? (
                <span className="ms-auto flex gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={i === 0}
                    aria-label={intl.formatMessage(fmmv.moveUp, { name })}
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
                    aria-label={intl.formatMessage(fmmv.moveDown, { name })}
                    onClick={() => {
                      move(i, i + 1)
                    }}
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={intl.formatMessage(fmmv.remove, { name })}
                    onClick={() => {
                      set({ parts: parts.filter((_, j) => j !== i) })
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </span>
              ) : null}
            </li>
          )
        })}
      </ol>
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
      <fieldset className="flex flex-col gap-1">
        <legend id={`${id}-reset`} className="text-sm font-medium">
          {intl.formatMessage(fmm.reset)}
        </legend>
        <Choices
          labelledBy={`${id}-reset`}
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
      </fieldset>
      {numbering.reset === 'FINANCIAL_YEAR' || parts.some((p) => p.kind === 'FINANCIAL_YEAR') ? (
        <Field label={intl.formatMessage(fmm.fyStart)} className="w-56">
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
        {sample?.problems.length || numberingErrors.length ? (
          <ul className="mt-1 list-disc ps-5 text-sm text-destructive">
            {[...(sample?.problems ?? []), ...numberingErrors.map(([, m]) => m)].map((p) => (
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
 * tags and Copy work on every version; a sample is made from a draft only (the server's rule).
 */
function Template({
  typeId,
  number,
  draft,
  state,
  unsaved,
  error,
}: {
  typeId: string
  number: number
  draft: boolean
  state: ForumTypeVersionResponse['state']
  unsaved: boolean
  error?: string
}) {
  const intl = useIntl()
  const terms = useTerms()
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
      <h3 id="minutes-template" className="text-base font-semibold">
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
        {draft ? (
          <Button
            ref={previewButton}
            variant="outline"
            onClick={() => {
              setPreviewing(true)
            }}
          >
            {intl.formatMessage(fmm.preview)}
          </Button>
        ) : null}
      </div>
      {state !== 'DRAFT' ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ftl.previewOnDraft, terms)}</p>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {refusals.length ? (
        <div role="alert" className="rounded-md border border-destructive p-3 text-sm">
          <p className="font-medium text-destructive">{intl.formatMessage(fmm.refusals)}</p>
          <ul className="mt-1 list-disc ps-5">
            {refusals.map((r) => (
              <li key={`${r.rule}-${r.where}`}>{intl.formatMessage(fmmv.refusal, { rule: r.rule, where: r.where })}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {problems.length ? (
        <div role="alert" className="rounded-md border border-destructive p-3 text-sm">
          <p className="font-medium text-destructive">{intl.formatMessage(fmm.problems)}</p>
          <ul className="mt-1 flex list-disc flex-col gap-1 ps-5">
            {problems.map((p, i) => (
              <ProblemItem key={`${p.part}-${String(p.paragraph)}-${String(i)}`} problem={p} />
            ))}
          </ul>
        </div>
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
            onUploaded={() => void refresh()}
          />
        )
      ) : null}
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
