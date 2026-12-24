import { X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { useCloseQuestion } from '@/components/ui/close-question'
import { Dialog } from '@/components/ui/dialog'
import { Field, FieldError } from '@/components/ui/field'
import { all, atMost, formatFormError, required, useAppForm, useFormSubmit } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { locate, PURPOSES, type Item, type Purpose } from './draft'
import { useSaveItem, useTabForm, type TabForms } from './item-forms'
import { AccessTab, TabActions } from './ItemAccess'
import { PapersTab } from './ItemPapers'
import { ap, apv, purposeLabels } from './messages'
import { MAX_MINUTES, wholeBetween } from './problems'
import { useAgenda, type Person, type SheetTab } from './useAgenda'

/**
 * The item's side sheet (flow O3) in the review rooms: Details, Papers and "Who can see this" as tabs of one sheet, which
 * the agenda builder shows beside the agenda instead (`ItemPanel`). Each tab saves on its own; every save sends the whole item (the server
 * replaces it), so one tab never clears what another set.
 */
export function ItemSheet({ itemId, tab, onClose }: { itemId: string; tab: SheetTab; onClose: () => void }) {
  const intl = useIntl()
  const { draft, editable } = useAgenda()
  const at = locate(draft, itemId)
  const item = at?.siblings[at.index]
  const [current, setCurrent] = useState<SheetTab>(tab)
  // The tabs' forms stay while another tab is open, so nothing typed is lost by looking at the papers.
  const forms = useRef(new Map<SheetTab, () => boolean>())
  const { close, question } = useCloseQuestion(() => [...forms.current.values()].some((entered) => entered()), onClose)
  if (!item) return null
  const isBreak = item.kind === 'BREAK'
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
      title={item.number ? intl.formatMessage(apv.sheetTitle, { number: item.number, title: item.title }) : item.title}
      description={
        item.memoReference ? intl.formatMessage(apv.fromQueue, { reference: item.memoReference }) : undefined
      }
      side="end"
    >
      <Tabs
        value={current}
        onValueChange={(v) => {
          setCurrent(v as SheetTab)
        }}
      >
        <TabsList aria-label={intl.formatMessage(ap.sheetTabs)}>
          {editable ? <TabsTrigger value="details">{intl.formatMessage(ap.tabDetails)}</TabsTrigger> : null}
          {!isBreak ? <TabsTrigger value="papers">{intl.formatMessage(ap.tabPapers)}</TabsTrigger> : null}
          {editable && !isBreak ? <TabsTrigger value="access">{intl.formatMessage(ap.tabAccess)}</TabsTrigger> : null}
        </TabsList>
        {editable ? (
          <TabsContent value="details" keepMounted className="pt-4">
            <DetailsTab item={item} subItem={Boolean(at.parent)} forms={forms} onClose={onClose} />
          </TabsContent>
        ) : null}
        {!isBreak ? (
          <TabsContent value="papers" className="pt-4">
            <PapersTab item={item} />
          </TabsContent>
        ) : null}
        {editable && !isBreak ? (
          <TabsContent value="access" keepMounted className="pt-4">
            <AccessTab item={item} forms={forms} onClose={onClose} />
          </TabsContent>
        ) : null}
      </Tabs>
      {question}
    </Dialog>
  )
}

interface PresenterRow {
  key: string
  userId?: string
  name: string
}

interface DetailsValues {
  title: string
  purpose: Purpose
  resolutionSought: string
  description: string
  minutes: string
  presenters: PresenterRow[]
  attendees: Person[]
}

/** The longest presenter name typed in (the server's `MAX_NAME`). */
const MAX_NAME = 200

/**
 * Details (the kit's form, owner feedback 2026-12-19): checked on submit, then as the secretary types; the server's
 * field problems go under their fields (the presenters and attendees under their groups), the rest in "Not done".
 */
function DetailsTab({
  item,
  subItem,
  forms,
  onClose,
}: {
  item: Item
  subItem: boolean
  forms: TabForms
  onClose: () => void
}) {
  const intl = useIntl()
  const save = useSaveItem(item)
  const isBreak = item.kind === 'BREAK'
  const presenterIds = new Set(item.presenters.flatMap((p) => (p.userId ? [p.userId] : [])))
  const form = useAppForm<DetailsValues>({
    defaultValues: {
      title: item.title,
      purpose: item.purpose ?? 'INFORMATION',
      resolutionSought: item.resolutionSought ?? '',
      description: item.description ?? '',
      minutes: item.minutes == null ? '' : String(item.minutes),
      presenters: item.presenters.map((p, i) => ({
        key: String(i),
        ...(p.userId ? { userId: p.userId } : {}),
        name: p.name,
      })),
      attendees: item.attendees.filter((a) => !presenterIds.has(a.id)),
    },
  })
  useTabForm(forms, 'details', form)
  const { ref, submit, busy, notDone } = useFormSubmit(form)

  return (
    <form
      ref={ref}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        void submit((values) =>
          save({
            title: values.title.trim(),
            ...(isBreak ? {} : { purpose: values.purpose }),
            resolutionSought: values.resolutionSought.trim() || null,
            description: values.description.trim() || null,
            minutes: subItem || !values.minutes.trim() ? null : Number(values.minutes),
            presenters: values.presenters.map((p) => (p.userId ? { userId: p.userId } : { name: p.name })),
            attendees: [
              ...values.attendees.map((a) => a.id),
              ...values.presenters.flatMap((p) => (p.userId ? [p.userId] : [])),
            ],
          }),
        )
      }}
    >
      <form.AppField name="title" validators={{ onDynamic: all(required, atMost(300)) }}>
        {(field) => <field.TextField label={intl.formatMessage(ap.itemTitle)} required dir="auto" />}
      </form.AppField>
      {!isBreak ? (
        // Three fixed choices that always have one chosen: neither required nor optional.
        <form.AppField name="purpose">
          {(field) => (
            <field.RadioField
              label={intl.formatMessage(ap.purpose)}
              inline
              listClassName="gap-x-5 gap-y-3"
              options={PURPOSES.map((x) => ({ value: x, label: intl.formatMessage(purposeLabels[x]) }))}
            />
          )}
        </form.AppField>
      ) : null}
      {!isBreak ? (
        <form.AppField name="resolutionSought" validators={{ onDynamic: atMost(2000) }}>
          {(field) => (
            <field.TextareaField label={intl.formatMessage(ap.resolutionSought)} optional dir="auto" rows={3} />
          )}
        </form.AppField>
      ) : null}
      {!isBreak ? (
        <form.AppField name="description" validators={{ onDynamic: atMost(2000) }}>
          {(field) => <field.TextareaField label={intl.formatMessage(ap.description)} optional dir="auto" rows={2} />}
        </form.AppField>
      ) : null}
      {!subItem ? (
        <form.AppField name="minutes" validators={{ onDynamic: wholeBetween(0, MAX_MINUTES) }}>
          {(field) => (
            <field.TextField
              label={intl.formatMessage(ap.minutes)}
              optional
              type="number"
              inputMode="numeric"
              controlClassName="w-28"
            />
          )}
        </form.AppField>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ap.subItemNoTime)}</p>
      )}
      {!isBreak ? (
        <form.Field name="presenters">
          {(field) => (
            <Presenters
              presenters={field.state.value}
              onChange={(next) => {
                field.handleChange(next)
              }}
              error={formatFormError(intl, field.state.meta.errors[0])}
            />
          )}
        </form.Field>
      ) : null}
      {!isBreak ? (
        <form.Field name="attendees">
          {(field) => (
            <Attendees
              attendees={field.state.value}
              onChange={(next) => {
                field.handleChange(next)
              }}
              error={formatFormError(intl, field.state.meta.errors[0])}
            />
          )}
        </form.Field>
      ) : null}
      <TabActions busy={busy} notDone={notDone} label={intl.formatMessage(ap.save)} onCancel={onClose} />
    </form>
  )
}

/**
 * The presenters (up to five): chips, a person from the directory or a typed name. The group is a field box
 * (`data-slot="field"`) whose error ("Choose a person or type a name for each presenter.") sits under it, wired to its
 * controls, so a failed save moves focus here.
 */
function Presenters({
  presenters,
  onChange,
  error,
}: {
  presenters: PresenterRow[]
  onChange: (next: PresenterRow[]) => void
  error?: string | undefined
}) {
  const intl = useIntl()
  const id = useId()
  const errorId = `${id}-error`
  const [typed, setTyped] = useState('')
  const [typedError, setTypedError] = useState<string>()
  const [picking, setPicking] = useState<Picked>()
  const describedBy = error ? errorId : undefined
  return (
    <fieldset data-slot="field" data-invalid={error ? '' : undefined} className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{intl.formatMessage(ap.presentersField)}</legend>
      <PeopleChips
        people={presenters.map((p) => ({ id: p.key, name: p.name }))}
        onRemove={(key) => {
          onChange(presenters.filter((p) => p.key !== key))
        }}
      />
      {presenters.length < 5 ? (
        <div className="flex flex-col gap-2">
          <label className="text-sm" htmlFor={`${id}-person`}>
            {intl.formatMessage(ap.presenterPerson)}
          </label>
          <PeoplePicker
            id={`${id}-person`}
            kind="user"
            value={picking}
            invalid={Boolean(error)}
            {...(describedBy ? { describedBy } : {})}
            onChange={(picked) => {
              if (!picked) return
              setPicking(undefined)
              if (!presenters.some((p) => p.userId === picked.id)) {
                onChange([...presenters, { key: picked.id, userId: picked.id, name: picked.label }])
              }
            }}
          />
          {/* "Add the name" checks the typed name as a form would: the limit is said, never cut short. */}
          <Field label={intl.formatMessage(ap.presenterName)} error={typedError}>
            {(p) => (
              <div className="flex flex-wrap gap-2">
                <Input
                  {...p}
                  dir="auto"
                  className="flex-1"
                  value={typed}
                  onChange={(e) => {
                    setTyped(e.target.value)
                    if (typedError) setTypedError(undefined)
                  }}
                />
                <Button
                  variant="outline"
                  disabled={!typed.trim()}
                  onClick={() => {
                    const name = typed.trim()
                    const tooLong = atMost(MAX_NAME)({ value: name })
                    if (tooLong) {
                      setTypedError(formatFormError(intl, tooLong))
                      return
                    }
                    onChange([...presenters, { key: `name-${name}`, name }])
                    setTyped('')
                  }}
                >
                  {intl.formatMessage(ap.addName)}
                </Button>
              </div>
            )}
          </Field>
        </div>
      ) : null}
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  )
}

/** The people in attendance for this item: chips and a picker; the group's error under it, wired to the picker. */
function Attendees({
  attendees,
  onChange,
  error,
}: {
  attendees: Person[]
  onChange: (next: Person[]) => void
  error?: string | undefined
}) {
  const intl = useIntl()
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  return (
    <fieldset data-slot="field" data-invalid={error ? '' : undefined} className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{intl.formatMessage(ap.attendeesField)}</legend>
      <p id={hintId} className="text-xs text-muted-foreground">
        {intl.formatMessage(ap.attendeesHint)}
      </p>
      <PeopleChips
        people={attendees}
        onRemove={(personId) => {
          onChange(attendees.filter((a) => a.id !== personId))
        }}
      />
      <label className="text-sm" htmlFor={`${id}-attendee`}>
        {intl.formatMessage(ap.addAttendee)}
      </label>
      <PeoplePicker
        id={`${id}-attendee`}
        kind="user"
        invalid={Boolean(error)}
        describedBy={error ? `${hintId} ${errorId}` : hintId}
        onChange={(picked) => {
          if (picked && !attendees.some((a) => a.id === picked.id)) {
            onChange([...attendees, { id: picked.id, name: picked.label }])
          }
        }}
      />
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  )
}

function PeopleChips({ people, onRemove }: { people: Person[]; onRemove: (id: string) => void }) {
  const intl = useIntl()
  if (!people.length) return <p className="text-sm text-muted-foreground">{intl.formatMessage(ap.nobody)}</p>
  return (
    <ul className="flex flex-wrap gap-2">
      {people.map((p) => (
        <li key={p.id} className="flex items-center gap-1 rounded-md border ps-3">
          <span dir="auto" className="text-sm">
            {p.name}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={intl.formatMessage(apv.removePerson, { name: p.name })}
            onClick={() => {
              onRemove(p.id)
            }}
          >
            <X aria-hidden="true" />
          </Button>
        </li>
      ))}
    </ul>
  )
}
