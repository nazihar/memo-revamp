import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { useId } from 'react'
import { useIntl } from 'react-intl'
import { FORM_COLUMN, FORM_COLUMNS } from '@/components/page/widths'
import { Checkbox } from '@/components/ui/checkbox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useTerms } from '@/features/terms/terms'
import { BookSection } from './BookSection'
import { ft, ftt } from './messages'
import { NumberInput } from './NumberInput'
import { type Meetings, type TypeSettings } from './settings'

/**
 * The Meetings tab (Phase 4 E05 T8, flow Z, design E05 §1.8): what calendar invitations are called (the meeting's title
 * or the committee's name, or a neutral title for committees whose name should not appear in calendars), the reply
 * deadline and its reminder, the reminder the working day before, and whether a decision may be recorded without a
 * quorum (with a reason, to be ratified); and the Board book section (Phase 5 E03 T6, board B6). Changed on a draft and
 * reviewed by a second administrator like every other part of the type; read-only unless the version is a draft
 * ([onChange] set).
 */
export function MeetingsTab({
  settings,
  onChange,
  errors,
}: {
  settings: TypeSettings
  onChange?: (next: Partial<TypeSettings>) => void
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const terms = useTerms()
  const id = useId()
  const policy = settings.meetings
  const set = (next: Partial<Meetings>) => onChange?.({ meetings: { ...policy, ...next } })
  const neutral = policy.invitationTitle === 'NEUTRAL'
  // The kit's checkboxes and radios are not form elements, so the disabled fieldset does not reach them: each says so.
  const off = !onChange
  return (
    <ReadOnlyFieldset className={FORM_COLUMNS}>
      <legend className="sr-only">{intl.formatMessage(ft.tabMeetings)}</legend>
      <div className={FORM_COLUMN}>
        <fieldset className="flex flex-col gap-3" aria-describedby="meetings-neutral-lead">
          <legend className="text-base font-semibold">{intl.formatMessage(ft.meetingsInvitations)}</legend>
          <p id="meetings-neutral-lead" className="text-xs text-muted-foreground">
            {intl.formatMessage(ftt.meetingsNeutralLead, terms)}
          </p>
          <fieldset className="flex flex-col gap-1">
            <legend id={`${id}-title`} className="text-sm font-medium">
              {intl.formatMessage(ft.meetingsTitle)}
            </legend>
            <Choices
              labelledBy={`${id}-title`}
              disabled={off}
              value={policy.invitationTitle}
              choices={[
                { value: 'NAME', label: intl.formatMessage(ftt.invitationName, terms) },
                { value: 'NEUTRAL', label: intl.formatMessage(ft.meetingsTitleNeutral) },
              ]}
              onChange={(invitationTitle) => {
                set({ invitationTitle })
              }}
            />
          </fieldset>
          {neutral ? (
            <Field
              label={intl.formatMessage(ft.meetingsNeutralTitle)}
              hint={intl.formatMessage(ft.meetingsNeutralTitleHint)}
              error={errors['meetings.neutralTitle']}
              required
            >
              {(p) => (
                <Input
                  {...p}
                  dir="auto"
                  value={policy.neutralTitle}
                  onChange={(e) => {
                    set({ neutralTitle: e.target.value })
                  }}
                />
              )}
            </Field>
          ) : null}
        </fieldset>
        <fieldset className="flex flex-col gap-3 border-t pt-4">
          <legend className="text-base font-semibold">{intl.formatMessage(ft.meetingsReplies)}</legend>
          <Field
            label={intl.formatMessage(ft.meetingsDeadline)}
            hint={intl.formatMessage(ft.meetingsDeadlineHint)}
            required
            error={errors['meetings.replyDeadlineWorkingDays']}
          >
            {(p) => (
              <NumberInput
                {...p}
                value={policy.replyDeadlineWorkingDays}
                onChange={(replyDeadlineWorkingDays) => {
                  set({ replyDeadlineWorkingDays })
                }}
              />
            )}
          </Field>
          <Check
            checked={policy.replyReminder}
            disabled={off}
            label={intl.formatMessage(ft.meetingsReplyReminder)}
            onChange={(replyReminder) => {
              set({ replyReminder })
            }}
          />
          <Check
            checked={policy.meetingReminder}
            disabled={off}
            label={intl.formatMessage(ft.meetingsMeetingReminder)}
            onChange={(meetingReminder) => {
              set({ meetingReminder })
            }}
          />
        </fieldset>
      </div>
      <div className={FORM_COLUMN}>
        <fieldset className="flex flex-col gap-1 border-t pt-4" aria-describedby="meetings-override-hint">
          <legend id={`${id}-override`} className="text-base font-semibold">
            {intl.formatMessage(ft.meetingsOverride)}
          </legend>
          <Choices
            labelledBy={`${id}-override`}
            disabled={off}
            value={policy.quorumOverride}
            choices={[
              { value: 'NEVER', label: intl.formatMessage(ft.meetingsOverrideNever) },
              { value: 'WITH_REASON', label: intl.formatMessage(ft.meetingsOverrideWithReason) },
            ]}
            onChange={(quorumOverride) => {
              set({ quorumOverride })
            }}
          />
          <p id="meetings-override-hint" className="text-xs text-muted-foreground">
            {intl.formatMessage(ft.meetingsOverrideHint)}
          </p>
        </fieldset>
        <BookSection
          book={settings.book}
          {...(onChange
            ? {
                onChange: (book: TypeSettings['book']) => {
                  onChange({ book })
                },
              }
            : {})}
          errors={errors}
        />
      </div>
    </ReadOnlyFieldset>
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
  choices: { value: T; label: string }[]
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

function Check({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean
  disabled: boolean
  label: string
  onChange: (value: boolean) => void
}) {
  return (
    <Label className="font-normal">
      <Checkbox
        disabled={disabled}
        checked={checked}
        onCheckedChange={(next) => {
          onChange(next)
        }}
      />
      {label}
    </Label>
  )
}
