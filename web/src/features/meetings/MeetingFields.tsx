import { useQuery } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-form'
import { useIntl } from 'react-intl'
import { listClassificationLevelsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { ComboboxSelect } from '@/components/ui/combobox'
import { all, atMost, notBefore, required, webAddress, type AppForm } from '@/components/ui/form'
import { useTerms } from '@/features/terms/terms'
import { mm, mmo, mms, mmt, mmv } from './messages'
import { timesBody, type MeetingFormValues } from './form'
import { MODES } from './shared'
import { instantOf, yourTimes } from './time'
import { TimeZonePicker } from './TimeZonePicker'

/** The meeting forms' fields (redesign E02 T6c): parts of one TanStack form (`useAppForm` of `MeetingFormValues`). */
type MeetingForm = AppForm<MeetingFormValues>

/**
 * Date, from, to, "ends on another day", the time zone by city, and the times on the viewer's clock when they differ.
 * The date and both times are required. The end is checked against the start here too (owner feedback 2026-12-19): an
 * end date before the date says "Must be on or after …", and an end time not after the start on the same day "The
 * meeting must end after it starts."; the server checks the rest (a time the clocks skip, at most 7 days), in words.
 */
export function TimesFields({ form }: { form: MeetingForm }) {
  const intl = useIntl()
  const endsAfterStart = ({ value }: { value: unknown }) => {
    const { date, from, otherDay, endDate } = form.state.values
    const sameDay = !otherDay || !endDate || endDate === date
    return typeof value === 'string' && value && from && sameDay && value <= from
      ? intl.formatMessage(mm.END_BEFORE_START)
      : undefined
  }
  const times = useSelector(form.store, (s) => s.values)
  const body = timesBody(times)
  const start = times.zone && times.date && times.from ? instantOf(body.startsAt, times.zone) : undefined
  const end = times.zone && times.date && times.to ? instantOf(body.endsAt, times.zone) : undefined
  const mine =
    start && end && end > start ? yourTimes(intl, { startsAt: start, endsAt: end, timeZone: times.zone }) : undefined
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <form.AppField name="date" validators={{ onDynamic: required }}>
          {(field) => <field.DateField label={intl.formatMessage(mm.date)} required className="w-44" />}
        </form.AppField>
        <form.AppField name="from" validators={{ onDynamic: required }}>
          {(field) => <field.TimeField label={intl.formatMessage(mm.from)} required />}
        </form.AppField>
        <form.AppField
          name="to"
          validators={{ onDynamic: all(required, endsAfterStart), onChangeListenTo: ['from', 'otherDay', 'endDate'] }}
        >
          {(field) => <field.TimeField label={intl.formatMessage(mm.to)} required />}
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
        <form.AppField
          name="endDate"
          validators={{
            onDynamic: all(
              required,
              notBefore(() => form.state.values.date),
            ),
            onChangeListenTo: ['date'],
          }}
        >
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
  const mode = useSelector(form.store, (s) => s.values.mode)
  return (
    <>
      <form.AppField name="mode">
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(mm.howLegend)}
            inline
            listClassName="gap-x-6 gap-y-3"
            options={MODES.map((m) => ({
              value: m,
              label: intl.formatMessage(m === 'HYBRID' ? mm.hybridChoice : mms[m]),
            }))}
          />
        )}
      </form.AppField>
      {mode !== 'ONLINE' ? (
        <form.AppField name="location" validators={{ onDynamic: all(required, atMost(500)) }}>
          {(field) => (
            <field.TextField
              label={intl.formatMessage(mm.location)}
              hint={intl.formatMessage(mm.locationHint)}
              required
            />
          )}
        </form.AppField>
      ) : null}
      {mode !== 'IN_PERSON' ? (
        <>
          <form.AppField name="joinUrl" validators={{ onDynamic: all(required, webAddress, atMost(2000)) }}>
            {(field) => (
              <field.TextField
                label={intl.formatMessage(mm.joinUrl)}
                hint={intl.formatMessage(mm.joinUrlHint)}
                required
                type="url"
                inputMode="url"
                dir="ltr"
                placeholder="https://"
              />
            )}
          </form.AppField>
          <form.AppField name="joinDetails" validators={{ onDynamic: atMost(1000) }}>
            {(field) => (
              <field.TextareaField
                label={intl.formatMessage(mm.joinDetails)}
                hint={intl.formatMessage(mm.joinDetailsHint)}
                optional
                rows={2}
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
  return (
    <form.AppField name="kind">
      {(field) => (
        <field.RadioField
          label={intl.formatMessage(mm.kindLegend)}
          inline
          listClassName="gap-x-6 gap-y-3"
          options={(['ORDINARY', 'SPECIAL'] as const).map((kind) => ({
            value: kind,
            label: intl.formatMessage(mm[kind]),
          }))}
        />
      )}
    </form.AppField>
  )
}

/**
 * The title: optional for a committee's meeting, required for one without a committee ([open]), which has no other name.
 * [hintFor] says something else under it for some titles.
 */
export function TitleField({
  form,
  open = false,
  hintFor,
}: {
  form: MeetingForm
  open?: boolean
  hintFor?: (title: string) => string | undefined
}) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <form.AppField name="title" validators={{ onDynamic: open ? all(required, atMost(200)) : atMost(200) }}>
      {(field) => (
        <field.TextField
          label={intl.formatMessage(mm.title)}
          hint={
            hintFor?.(field.state.value) ??
            (open ? intl.formatMessage(mmo.titleHint) : intl.formatMessage(mmt.titleHint, terms))
          }
          required={open}
          optional={!open}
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
  open = false,
}: {
  form: MeetingForm
  floorId?: string | null
  withDefault?: boolean
  /** A meeting without a committee: any level up to the user's own; the default is the organisation's usual one. */
  open?: boolean
}) {
  const intl = useIntl()
  const terms = useTerms()
  const levels = useQuery(listClassificationLevelsOptions())
  const floor = levels.data?.find((l) => l.id === floorId)
  // Without a committee nothing chosen means the organisation's lowest level, so the first choice is it, by its name.
  const usual = open ? [...(levels.data ?? [])].sort((a, b) => a.rank - b.rank)[0] : undefined
  const choices = (levels.data ?? [])
    .filter((l) => (!floor || l.rank >= floor.rank) && !(withDefault && l.id === usual?.id))
    .sort((a, b) => a.rank - b.rank)
  return (
    <form.AppField name="classificationId">
      {(field) => (
        <field.CustomField
          label={intl.formatMessage(mm.classification)}
          hint={open ? intl.formatMessage(mmo.classificationHint) : intl.formatMessage(mmt.classificationHint, terms)}
        >
          {(p) => (
            // The organisation's own levels: a Combobox (redesign E02 T3, design §5). Its "" choice is the committee's
            // level, so the value goes in as it is (the kit's ComboboxField takes "" for none).
            <ComboboxSelect
              {...p}
              className="w-72 max-w-full"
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
                        label: open
                          ? (usual?.name ?? intl.formatMessage(mmo.usualLevel))
                          : floor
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

/** The reason for rescheduling or cancelling: required, at most 500 characters (the server's limit). */
export function ReasonField({ form, hint }: { form: MeetingForm; hint: string }) {
  const intl = useIntl()
  return (
    <form.AppField name="reason" validators={{ onDynamic: all(required, atMost(500)) }}>
      {(field) => <field.TextareaField label={intl.formatMessage(mm.reason)} hint={hint} required rows={2} />}
    </form.AppField>
  )
}
