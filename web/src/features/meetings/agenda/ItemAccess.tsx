import { useSelector } from '@tanstack/react-form'
import { useEffect, useId } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { hasEntries } from '@/components/ui/close-question'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { FieldError } from '@/components/ui/field'
import { formatFormError, FormRefusal, useAppForm, useFormSubmit } from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'
import { mm } from '../messages'
import { CheckField } from './CheckField'
import type { Item } from './draft'
import { restrictionProblem, useLevels, useSaveItem, useTabForm, type TabForms } from './item-forms'
import { ap } from './messages'
import { AudienceField } from './PeopleField'
import { useAgenda } from './useAgenda'

/**
 * The buttons of a tab, with the form's refusal above them in the kit's "Not done" alert (owner feedback 2026-12-19:
 * refusals in one place).
 */
export function TabActions({
  busy,
  notDone,
  label,
  cancelLabel,
  onCancel,
}: {
  busy: boolean
  notDone: readonly string[]
  label: string
  /** "Close" without it. */
  cancelLabel?: string
  onCancel: () => void
}) {
  const intl = useIntl()
  return (
    <>
      <FormRefusal sentences={notDone} />
      <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
        <Button variant="outline" onClick={onCancel}>
          {cancelLabel ?? intl.formatMessage(ap.close)}
        </Button>
        <Button type="submit" disabled={busy}>
          {label}
        </Button>
      </div>
    </>
  )
}

/**
 * "Who can see this": everyone, or only the people ticked in a list of the meeting's audience. The group is a field
 * box (`data-slot="field"`, `data-invalid`): while "Only these people" has an error the list's border is red, its boxes
 * are `aria-invalid` and name the error, so a failed save moves focus to the first box.
 */
export function Restriction({
  name,
  only,
  chosen,
  onOnly,
  onChosen,
  error,
  everyoneLabel,
  chips = false,
}: {
  name: string
  only: boolean
  chosen: string[]
  onOnly: (only: boolean) => void
  onChosen: (ids: string[]) => void
  error?: string | undefined
  everyoneLabel: string
  /** The people as chips with a field to add one, in the item beside the agenda, instead of a list to tick. */
  chips?: boolean
}) {
  const intl = useIntl()
  const { audience } = useAgenda()
  const legendId = useId()
  const hintId = `${legendId}-hint`
  const errorId = `${legendId}-error`
  const shown = only ? error : undefined
  return (
    <fieldset data-slot="field" data-invalid={shown ? '' : undefined} className="flex flex-col gap-2">
      <legend id={legendId} className="mb-1 text-sm font-medium">
        {intl.formatMessage(ap.whoCanSeeField)}
      </legend>
      <RadioGroup
        name={name}
        aria-labelledby={legendId}
        value={only ? 'only' : 'everyone'}
        onValueChange={(next) => {
          onOnly(next === 'only')
        }}
      >
        {[false, true].map((value) => (
          <Label key={String(value)} className="font-normal">
            <RadioGroupItem value={value ? 'only' : 'everyone'} />
            {value ? intl.formatMessage(ap.onlyThese) : everyoneLabel}
          </Label>
        ))}
      </RadioGroup>
      {only && chips ? (
        <AudienceField
          label={intl.formatMessage(ap.peopleChosen)}
          placeholder={intl.formatMessage(ap.searchPeople)}
          hint={intl.formatMessage(ap.onlyTheseHint)}
          error={shown}
          audience={audience}
          people={chosen.map((id) => ({
            key: id,
            userId: id,
            name: audience.find((p) => p.id === id)?.name ?? id,
          }))}
          onChange={(next) => {
            onChosen(next.map((p) => p.key))
          }}
        />
      ) : only ? (
        <div className="ms-6 flex flex-col gap-1">
          <p id={hintId} className="text-xs text-muted-foreground">
            {intl.formatMessage(ap.onlyTheseHint)}
          </p>
          <ul
            aria-label={intl.formatMessage(ap.onlyThese)}
            className={cn(
              'flex max-h-64 flex-col overflow-y-auto rounded-md border p-1',
              shown && 'border-destructive',
            )}
          >
            {audience.map((person) => (
              <li key={person.id}>
                <label className="flex items-center gap-2 px-2 py-1.5 text-sm">
                  <Checkbox
                    checked={chosen.includes(person.id)}
                    aria-invalid={shown ? true : undefined}
                    aria-describedby={shown ? `${hintId} ${errorId}` : hintId}
                    onCheckedChange={(checked) => {
                      onChosen(checked ? [...chosen, person.id] : chosen.filter((id) => id !== person.id))
                    }}
                  />
                  <span dir="auto">{person.name}</span>
                </label>
              </li>
            ))}
          </ul>
          <FieldError id={errorId}>{shown}</FieldError>
        </div>
      ) : null}
    </fieldset>
  )
}

interface AccessValues {
  only: boolean
  restrictedTo: string[]
  titleHidden: boolean
  classificationId: string
}

/** Who can see this (the kit's form, owner feedback 2026-12-19): the restriction, the hidden title and the level. */
export function AccessTab({ item, forms, onClose }: { item: Item; forms: TabForms; onClose: () => void }) {
  return <AccessForm item={item} forms={forms} onCancel={onClose} />
}

/**
 * The same form in the item beside the agenda (feature updates, item 30), the one part of it with a Save button, so
 * nobody is shown an item by accident: without [forms], which are the side sheet's, it tells [onDirty] of its entries.
 */
export function AccessForm({
  item,
  forms,
  onDirty,
  onSaved,
  onCancel,
}: {
  item: Item
  forms?: TabForms
  onDirty?: (dirty: boolean) => void
  onSaved?: () => void
  onCancel: () => void
}) {
  const intl = useIntl()
  const { meeting } = useAgenda()
  const save = useSaveItem(item)
  const levels = useLevels(meeting.classificationId)
  const form = useAppForm<AccessValues>({
    defaultValues: {
      only: Boolean(item.restrictedTo),
      restrictedTo: item.restrictedTo?.map((p) => p.id) ?? [],
      titleHidden: item.titleHidden,
      classificationId: item.classificationId,
    },
  })
  useTabForm(forms, 'access', form)
  const { ref, submit, busy, notDone } = useFormSubmit(form)
  const only = useSelector(form.store, (s) => s.values.only)
  const dirty = useSelector(form.store, (s) => hasEntries({ state: s }))
  useEffect(() => {
    onDirty?.(dirty)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- told when it changes, not when the page draws again
  }, [dirty])

  return (
    <form
      ref={ref}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(async (values) => {
          const refused = await save({
            restrictedTo: values.only ? values.restrictedTo : null,
            titleHidden: values.titleHidden,
            classificationId: values.classificationId,
          })
          if (!refused) onSaved?.()
          return refused
        })
      }}
    >
      <form.Field
        name="restrictedTo"
        validators={{
          onDynamic: ({ value, fieldApi }) => restrictionProblem(fieldApi.form.getFieldValue('only'), value),
        }}
      >
        {(field) => (
          <Restriction
            name="item-access"
            only={only}
            chosen={field.state.value}
            onOnly={(next) => {
              form.setFieldValue('only', next)
            }}
            onChosen={(ids) => {
              field.handleChange(ids)
            }}
            error={formatFormError(intl, field.state.meta.errors[0])}
            everyoneLabel={intl.formatMessage(ap.everyone)}
            chips={!forms}
          />
        )}
      </form.Field>
      <form.Field name="titleHidden">
        {(field) => (
          <CheckField
            label={intl.formatMessage(ap.hideTitle)}
            hint={intl.formatMessage(ap.hideTitleHint)}
            checked={field.state.value}
            onChange={(next) => {
              field.handleChange(next)
            }}
          />
        )}
      </form.Field>
      <form.AppField name="classificationId">
        {(field) => (
          <field.CustomField label={intl.formatMessage(ap.classification)}>
            {(p) => (
              <ComboboxSelect
                {...p}
                value={field.state.value || null}
                onValueChange={(next) => {
                  if (next !== null) field.handleChange(next)
                }}
                options={levels.map((l) => ({ value: l.id, label: l.name }))}
                searchLabel={intl.formatMessage(mm.searchClassifications)}
                emptyText={intl.formatMessage(mm.noClassifications)}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <TabActions
        busy={busy}
        notDone={notDone}
        label={intl.formatMessage(ap.save)}
        {...(forms ? {} : { cancelLabel: intl.formatMessage(ap.cancel) })}
        onCancel={onCancel}
      />
    </form>
  )
}
