import { ShieldCheck } from 'lucide-react'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Field } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { fbk, fbkv } from './book-policy-messages'
import { NumberInput } from './NumberInput'
import { MAX_IDLE_MINUTES, MIN_IDLE_MINUTES, shownNumber, typedNumber, type TypeSettings } from './settings'

type Book = TypeSettings['book']
type Use = Book['members']

/** When the example's member opens the book and leaves the desk: 14:00 and 14:05 on a working day. */
const OPENED = new Date(2026, 0, 5, 14, 0)
const LEFT_AFTER = 5

/**
 * The committee type's Board book section on the Meetings tab (Phase 5 E03 T6, board B6, design E03 §1.1): what members
 * may do with their own copy (Read only, Print, Print and download) and how many idle minutes close the viewer, with the
 * policy in words and an example, and what the settings do and do not do. Reviewed like every other part of the type;
 * read-only unless [onChange] is set. The server also refuses minutes longer than the organisation's sign-out after
 * inactivity (`book/idleMinutes`, ABOVE_SESSION_IDLE), shown under the field.
 */
/**
 * The radios' own box is 24 px (WCAG 2.5.8, axe `target-size`; Firefox at 390 px found the kit's 16 px box too small
 * here, Phase 5 nightly 2026-12-22), drawn as the kit's 16 px circle: a transparent 4 px border, the fill clipped to the
 * padding box, the ring an inset shadow, and -4 px margins so the rows keep their places.
 */
const TARGET_24 =
  'size-6 -m-1 border-4 border-transparent bg-clip-padding shadow-[inset_0_0_0_1px_var(--color-ring)] data-checked:border-transparent data-checked:shadow-none'

export function BookSection({
  book,
  onChange,
  errors,
}: {
  book: Book
  onChange?: (next: Book) => void
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const id = useId()
  const off = !onChange
  const set = (next: Partial<Book>) => onChange?.({ ...book, ...next })
  const minutes = shownNumber(book.idleMinutes)
  const valid = minutes != null && minutes >= MIN_IDLE_MINUTES && minutes <= MAX_IDLE_MINUTES
  const time = (d: Date) => intl.formatTime(d, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const choices: { value: Use; label: string; hint: string; usual?: boolean }[] = [
    { value: 'READ_ONLY', label: intl.formatMessage(fbk.readOnly), hint: intl.formatMessage(fbk.readOnlyHint) },
    { value: 'PRINT', label: intl.formatMessage(fbk.print), hint: intl.formatMessage(fbk.printHint), usual: true },
    {
      value: 'PRINT_AND_DOWNLOAD',
      label: intl.formatMessage(fbk.printAndDownload),
      hint: intl.formatMessage(fbk.printAndDownloadHint),
    },
  ]
  return (
    <fieldset className="flex flex-col gap-4 border-t pt-4" aria-describedby={`${id}-lead`}>
      <legend className="text-base font-semibold">{intl.formatMessage(fbk.title)}</legend>
      <p id={`${id}-lead`} className="text-xs text-muted-foreground">
        {intl.formatMessage(fbk.lead)}
      </p>
      <fieldset className="flex flex-col gap-1">
        <legend id={`${id}-members`} className="text-sm font-medium">
          {intl.formatMessage(fbk.members)}
        </legend>
        <RadioGroup
          aria-labelledby={`${id}-members`}
          disabled={off}
          value={book.members}
          onValueChange={(next) => {
            const chosen = choices.find((c) => c.value === next)
            if (chosen) set({ members: chosen.value })
          }}
          className="gap-3 py-1"
        >
          {choices.map((c) => (
            <div key={c.value} className="flex flex-col gap-0.5">
              <Label className="font-normal">
                <RadioGroupItem value={c.value} aria-describedby={`${id}-${c.value}`} className={TARGET_24} />
                <span>
                  {c.label}
                  {c.usual ? (
                    <>
                      {' '}
                      <span className="text-muted-foreground">{intl.formatMessage(fbk.usual)}</span>
                    </>
                  ) : null}
                </span>
              </Label>
              <p id={`${id}-${c.value}`} className="ps-6 text-xs text-muted-foreground">
                {c.hint}
              </p>
            </div>
          ))}
        </RadioGroup>
      </fieldset>
      <Field
        label={intl.formatMessage(fbk.idle)}
        hint={intl.formatMessage(fbk.idleHint)}
        error={errors['book/idleMinutes']}
        required
      >
        {(p) => (
          <span className="flex items-center gap-2">
            <NumberInput
              {...p}
              value={minutes}
              onChange={(v) => {
                set({ idleMinutes: typedNumber(v) })
              }}
            />
            <span aria-hidden="true">{intl.formatMessage(fbk.idleUnit)}</span>
          </span>
        )}
      </Field>
      {valid ? (
        <div className="flex flex-col gap-1.5 rounded-lg bg-muted/50 px-3 py-2.5">
          <h3 className="text-xs font-semibold text-muted-foreground">{intl.formatMessage(fbk.inWords)}</h3>
          <p className="text-sm" aria-live="polite">
            {intl.formatMessage(fbkv.words, { members: book.members, minutes })}
          </p>
          <h3 className="text-xs font-semibold text-muted-foreground">{intl.formatMessage(fbk.example)}</h3>
          <p className="text-sm">
            {intl.formatMessage(fbkv.example, {
              opened: time(OPENED),
              left: time(new Date(OPENED.getTime() + LEFT_AFTER * 60_000)),
              closes: time(new Date(OPENED.getTime() + (LEFT_AFTER + minutes) * 60_000)),
            })}
          </p>
        </div>
      ) : null}
      <Alert role={undefined}>
        <ShieldCheck aria-hidden="true" />
        <AlertTitle>{intl.formatMessage(fbk.whatTitle)}</AlertTitle>
        <AlertDescription>
          <ul className="list-disc ps-4">
            <li>{intl.formatMessage(fbk.whatMark)}</li>
            <li>{intl.formatMessage(fbk.whatRecord)}</li>
            <li>{intl.formatMessage(fbk.whatReadOnly)}</li>
            <li>{intl.formatMessage(fbk.whatEarlier)}</li>
          </ul>
        </AlertDescription>
      </Alert>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(fbk.pinned)}</p>
    </fieldset>
  )
}
