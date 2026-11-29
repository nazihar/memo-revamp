import { useQuery } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-form'
import { X } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { listClassificationLevelsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import type { AppForm } from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { PeoplePicker } from '@/features/org/PeoplePicker'
import { useTerms } from '@/features/terms/terms'
import { mm, mmt, mmv } from './messages'
import { timesBody, type MeetingFormValues, type PlaceValue } from './form'
import { MODES } from './shared'
import { instantOf, yourTimes } from './time'
import { TimeZonePicker } from './TimeZonePicker'

/** The meeting forms' fields (redesign E02 T6c): parts of one TanStack form (`useAppForm` of `MeetingFormValues`). */
type MeetingForm = AppForm<MeetingFormValues>

/**
 * Date, from, to, "ends on another day", the time zone by city, and the times on the viewer's clock when they differ.
 * The date and both times are needed ("Fill this in."); the server checks the rest, in words.
 */
export function TimesFields({ form }: { form: MeetingForm }) {
  const intl = useIntl()
  const filled = ({ value }: { value: string }) => (value ? undefined : intl.formatMessage(mm.required))
  const times = useSelector(form.store, (s) => s.values)
  const body = timesBody(times)
  const start = times.zone && times.date && times.from ? instantOf(body.startsAt, times.zone) : undefined
  const end = times.zone && times.date && times.to ? instantOf(body.endsAt, times.zone) : undefined
  const mine =
    start && end && end > start ? yourTimes(intl, { startsAt: start, endsAt: end, timeZone: times.zone }) : undefined
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <form.AppField name="date" validators={{ onDynamic: filled }}>
          {(field) => <field.DateField label={intl.formatMessage(mm.date)} required className="w-44" />}
        </form.AppField>
        <form.AppField name="from" validators={{ onDynamic: filled }}>
          {(field) => <field.TextField label={intl.formatMessage(mm.from)} required type="time" className="w-32" />}
        </form.AppField>
        <form.AppField name="to" validators={{ onDynamic: filled }}>
          {(field) => <field.TextField label={intl.formatMessage(mm.to)} required type="time" className="w-32" />}
        </form.AppField>
      </div>
      <form.AppField
        name="otherDay"
        listeners={{
          onChange: ({ value, fieldApi }) => {
            const { endDate, date } = fieldApi.form.state.values
            fieldApi.form.setFieldValue('endDate', value ? endDate || date : '')
          },
        }}
      >
        {(field) => <field.CheckboxField label={intl.formatMessage(mm.otherDay)} />}
      </form.AppField>
      {times.otherDay ? (
        <form.AppField name="endDate" validators={{ onDynamic: filled }}>
          {(field) => <field.DateField label={intl.formatMessage(mm.endDate)} required className="w-44" />}
        </form.AppField>
      ) : null}
      <form.AppField name="zone">
        {(field) => (
          <field.CustomField
            label={intl.formatMessage(mm.timeZone)}
            hint={
              mine
                ? `${intl.formatMessage(mm.timeZoneHint)} ${intl.formatMessage(mmv.onYourClock, { times: mine })}`
                : intl.formatMessage(mm.timeZoneHint)
            }
          >
            {(p) => (
              <TimeZonePicker
                id={p.id}
                describedBy={p['aria-describedby']}
                invalid={Boolean(p['aria-invalid'])}
                value={field.state.value}
                onChange={(zone) => {
                  field.handleChange(zone)
                  field.handleBlur()
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
    </>
  )
}

/** In person, online or both; where; the join link (a plain https field) and the joining instructions. */
export function PlaceFields({ form }: { form: MeetingForm }) {
  const intl = useIntl()
  const legendId = useId()
  const mode = useSelector(form.store, (s) => s.values.mode)
  return (
    <>
      <form.AppField name="mode">
        {(field) => (
          <div className="flex flex-col gap-2">
            <p id={legendId} className="text-sm font-medium">
              {intl.formatMessage(mm.howLegend)}
            </p>
            <RadioGroup
              aria-labelledby={legendId}
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(String(next) as PlaceValue['mode'])
              }}
              className="flex flex-wrap gap-x-6 gap-y-3"
            >
              {MODES.map((m) => (
                <Label key={m} className="font-normal">
                  <RadioGroupItem value={m} />
                  {intl.formatMessage(m === 'HYBRID' ? mm.hybridChoice : mm[m])}
                </Label>
              ))}
            </RadioGroup>
          </div>
        )}
      </form.AppField>
      {mode !== 'ONLINE' ? (
        <form.AppField name="location">
          {(field) => (
            <field.TextField
              label={intl.formatMessage(mm.location)}
              hint={intl.formatMessage(mm.locationHint)}
              required
              maxLength={500}
            />
          )}
        </form.AppField>
      ) : null}
      {mode !== 'IN_PERSON' ? (
        <>
          <form.AppField name="joinUrl">
            {(field) => (
              <field.TextField
                label={intl.formatMessage(mm.joinUrl)}
                hint={intl.formatMessage(mm.joinUrlHint)}
                required
                type="url"
                inputMode="url"
                dir="ltr"
                placeholder="https://"
                maxLength={2000}
              />
            )}
          </form.AppField>
          <form.AppField name="joinDetails">
            {(field) => (
              <field.TextareaField
                label={intl.formatMessage(mm.joinDetails)}
                hint={intl.formatMessage(mm.joinDetailsHint)}
                optionalLabel={intl.formatMessage(mm.optional)}
                rows={2}
                maxLength={1000}
              />
            )}
          </form.AppField>
        </>
      ) : null}
    </>
  )
}

/** Ordinary or special. */
export function KindField({ form }: { form: MeetingForm }) {
  const intl = useIntl()
  const legendId = useId()
  return (
    <form.AppField name="kind">
      {(field) => (
        <div className="flex flex-col gap-2">
          <p id={legendId} className="text-sm font-medium">
            {intl.formatMessage(mm.kindLegend)}
          </p>
          <RadioGroup
            aria-labelledby={legendId}
            value={field.state.value}
            onValueChange={(next) => {
              field.handleChange(String(next) as MeetingResponse['kind'])
            }}
            className="flex flex-wrap gap-x-6 gap-y-3"
          >
            {(['ORDINARY', 'SPECIAL'] as const).map((kind) => (
              <Label key={kind} className="font-normal">
                <RadioGroupItem value={kind} />
                {intl.formatMessage(mm[kind])}
              </Label>
            ))}
          </RadioGroup>
        </div>
      )}
    </form.AppField>
  )
}

/** The optional title. */
export function TitleField({ form }: { form: MeetingForm }) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <form.AppField name="title">
      {(field) => (
        <field.TextField
          label={intl.formatMessage(mm.title)}
          hint={intl.formatMessage(mmt.titleHint, terms)}
          optionalLabel={intl.formatMessage(mm.optional)}
          maxLength={200}
        />
      )}
    </form.AppField>
  )
}

/**
 * The classification: the committee's level by default ([floorId], shown by name when known) and never below it; the
 * server also refuses a level above the user's own clearance, in words. [withDefault] offers the committee's level as
 * an empty choice (a new meeting).
 */
export function ClassificationField({
  form,
  floorId,
  withDefault = false,
}: {
  form: MeetingForm
  floorId?: string | null
  withDefault?: boolean
}) {
  const intl = useIntl()
  const terms = useTerms()
  const levels = useQuery(listClassificationLevelsOptions())
  const floor = levels.data?.find((l) => l.id === floorId)
  const choices = (levels.data ?? []).filter((l) => !floor || l.rank >= floor.rank).sort((a, b) => a.rank - b.rank)
  return (
    <form.AppField name="classificationId">
      {(field) => (
        <field.CustomField
          label={intl.formatMessage(mm.classification)}
          hint={intl.formatMessage(mmt.classificationHint, terms)}
        >
          {(p) => (
            // The organisation's own levels: a Combobox (redesign E02 T3, design §5). Its "" choice is the committee's
            // level, so the value goes in as it is (the kit's ComboboxField takes "" for none).
            <ComboboxSelect
              {...p}
              className="w-72"
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(next ?? '')
                field.handleBlur()
              }}
              options={[
                ...(withDefault
                  ? [
                      {
                        value: '',
                        label: floor
                          ? intl.formatMessage(mmv.withDetail, {
                              label: intl.formatMessage(mmt.committeeLevel, terms),
                              detail: floor.name,
                            })
                          : intl.formatMessage(mmt.committeeLevel, terms),
                      },
                    ]
                  : []),
                ...choices.map((l) => ({ value: l.id, label: l.name })),
              ]}
              searchLabel={intl.formatMessage(mm.searchClassifications)}
              emptyText={intl.formatMessage(mm.noClassifications)}
            />
          )}
        </field.CustomField>
      )}
    </form.AppField>
  )
}

/** The reason for rescheduling or cancelling; with [needed], "Give a reason." while it is empty. */
export function ReasonField({ form, hint, needed }: { form: MeetingForm; hint: string; needed: boolean }) {
  const intl = useIntl()
  return (
    <form.AppField
      name="reason"
      validators={{
        onDynamic: ({ value }) => (needed && !value.trim() ? intl.formatMessage(mm.REASON_REQUIRED) : undefined),
      }}
    >
      {(field) => (
        <field.TextareaField label={intl.formatMessage(mm.reason)} hint={hint} required rows={2} maxLength={500} />
      )}
    </form.AppField>
  )
}

/** Guests for the whole meeting, chosen one by one in the directory; they are added once the meeting exists. */
export function GuestsField({ form }: { form: MeetingForm }) {
  const intl = useIntl()
  const guestsId = useId()
  // A fresh picker after each choice, so it is empty for the next guest.
  const [pickerKey, setPickerKey] = useState(0)
  return (
    <form.AppField name="guests">
      {(field) => (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={guestsId} className="flex gap-1 text-sm font-medium">
            {intl.formatMessage(mm.guests)}
            <span className="font-normal text-muted-foreground">{intl.formatMessage(mm.optional)}</span>
          </label>
          <PeoplePicker
            key={pickerKey}
            id={guestsId}
            kind="user"
            describedBy={`${guestsId}-hint`}
            onChange={(picked) => {
              if (!picked) return
              const guests = field.state.value
              if (!guests.some((g) => g.id === picked.id)) field.handleChange([...guests, picked])
              setPickerKey((k) => k + 1)
            }}
          />
          <p id={`${guestsId}-hint`} className="text-xs text-muted-foreground">
            {intl.formatMessage(mm.guestsHint)}
          </p>
          {field.state.value.length ? (
            <ul aria-label={intl.formatMessage(mm.guests)} className="flex flex-wrap gap-2">
              {field.state.value.map((g) => (
                <li key={g.id} className="flex items-center gap-1 rounded-full border bg-muted ps-3 text-sm">
                  {g.label}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={intl.formatMessage(mmv.removeGuest, { name: g.label })}
                    onClick={() => {
                      field.handleChange(field.state.value.filter((x) => x.id !== g.id))
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </form.AppField>
  )
}
