import { isProblem } from '@/api/http'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useIntl } from 'react-intl'
import { useSelector } from '@tanstack/react-form'
import { getAgendaDraftQueryKey, getFileOptions } from '@/api/generated/@tanstack/react-query.gen'
import { addAgendaPaper, removeAgendaPaper, updateAgendaItem, updateAgendaPaper } from '@/api/generated/sdk.gen'
import type { AgendaItemChangeRequest } from '@/api/generated/types.gen'
import { FileUpload } from '@/components/page/FileUpload'
import type { Placed, Uploaded } from '@/components/page/file-queue'
import { FilesUpload } from '@/components/page/FilesUpload'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { hasEntries, useCloseQuestion } from '@/components/ui/close-question'
import { AlertDialog, Dialog } from '@/components/ui/dialog'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { Field, FieldError } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { mm } from '../messages'
import {
  all,
  atMost,
  formatFormError,
  FormRefusal,
  required,
  useAppForm,
  useFormSubmit,
  type AppForm,
  type Refusal,
} from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { newIdempotencyKey } from '@/lib/idempotency'
import { cn } from '@/lib/utils'
import { focusWhenGone, neighbours, paperMenuId, papersLeadId } from './focus'
import { CheckField } from './CheckField'
import { itemChange, locate, paperChange, PURPOSES, type Item, type Paper, type Purpose } from './draft'
import { ap, apv, purposeLabels, sourceLabels } from './messages'
import { MAX_MINUTES, wholeBetween } from './problems'
import { useAgenda, type Person, type SheetTab } from './useAgenda'

const PAPER_TYPES = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.docx,.xlsx,.pptx,.odt,.ods,.odp'
const PAPER_MAX_BYTES = 50 * 1024 * 1024

/**
 * The item's side sheet (flow O3): Details, Papers and "Who can see this" as tabs of one sheet, opened by the row's
 * Edit…, Papers… and "Who can see this…". Each tab saves on its own; every save sends the whole item (the server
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

/** What each tab's form says about unsaved entries, for the question before the sheet closes. */
type TabForms = RefObject<Map<SheetTab, () => boolean>>

function useTabForm(forms: TabForms, tab: SheetTab, form: Parameters<typeof hasEntries>[0]) {
  useEffect(() => {
    const all = forms.current
    all.set(tab, () => hasEntries(form))
    return () => {
      all.delete(tab)
    }
  }, [forms, tab, form])
}

/** Saves the item with [overrides]; answers nothing when it worked, else the refusal for the tab's form. */
function useSaveItem(item: Item) {
  const { meeting, change, announce } = useAgenda()
  const intl = useIntl()
  return async (overrides: Partial<AgendaItemChangeRequest>): Promise<Refusal | undefined> => {
    const out = await change((headers) =>
      updateAgendaItem({
        path: { meetingId: meeting.id, itemId: item.id },
        headers,
        body: itemChange(item, overrides),
        throwOnError: true,
      }),
    )
    if (out.draft) {
      announce(intl.formatMessage(apv.itemSaved, { title: overrides.title ?? item.title }))
      return undefined
    }
    return Object.keys(out.fields).length ? { fields: out.fields } : out.refusal
  }
}

/**
 * The buttons of a tab, with the form's refusal above them in the kit's "Not done" alert (owner feedback 2026-12-19:
 * refusals in one place).
 */
function TabActions({
  busy,
  notDone,
  label,
  onCancel,
}: {
  busy: boolean
  notDone: readonly string[]
  label: string
  onCancel: () => void
}) {
  const intl = useIntl()
  return (
    <>
      <FormRefusal sentences={notDone} />
      <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
        <Button variant="outline" onClick={onCancel}>
          {intl.formatMessage(ap.close)}
        </Button>
        <Button type="submit" disabled={busy}>
          {label}
        </Button>
      </div>
    </>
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

/** The levels an item or paper may take: never below the meeting's (design E03 §1.2, `CLASSIFICATION`). */
function useLevels(floorId: string) {
  const { levels } = useAgenda()
  const floor = levels.find((l) => l.id === floorId)?.rank ?? 0
  return levels.filter((l) => l.rank >= floor).sort((a, b) => a.rank - b.rank)
}

/**
 * "Only these people" with nobody chosen is an empty choice: "Required." (owner feedback 2026-12-19, one message for
 * nothing given), checked only while that choice is made.
 */
function restrictionProblem(only: boolean, chosen: string[]) {
  return only ? required({ value: chosen }) : undefined
}

/**
 * "Who can see this": everyone, or only the people ticked in a list of the meeting's audience. The group is a field
 * box (`data-slot="field"`, `data-invalid`): while "Only these people" has an error the list's border is red, its boxes
 * are `aria-invalid` and name the error, so a failed save moves focus to the first box.
 */
function Restriction({
  name,
  only,
  chosen,
  onOnly,
  onChosen,
  error,
  everyoneLabel,
}: {
  name: string
  only: boolean
  chosen: string[]
  onOnly: (only: boolean) => void
  onChosen: (ids: string[]) => void
  error?: string | undefined
  everyoneLabel: string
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
      {only ? (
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
function AccessTab({ item, forms, onClose }: { item: Item; forms: TabForms; onClose: () => void }) {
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

  return (
    <form
      ref={ref}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        void submit((values) =>
          save({
            restrictedTo: values.only ? values.restrictedTo : null,
            titleHidden: values.titleHidden,
            classificationId: values.classificationId,
          }),
        )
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
      <TabActions busy={busy} notDone={notDone} label={intl.formatMessage(ap.save)} onCancel={onClose} />
    </form>
  )
}

/** The most papers an item takes; the server checks again. */
const MAX_PAPERS = 20

/** Papers (flow O3): the pack in the order members see it, memo files left out, uploads, and each paper's ⋯ menu. */
function PapersTab({ item }: { item: Item }) {
  const intl = useIntl()
  const { meeting, editable, canAdd, change, announce } = useAgenda()
  const [refusal, setRefusal] = useState<string>()
  const add = async (fileId: string, title?: string) => {
    setRefusal(undefined)
    const out = await change((headers) =>
      addAgendaPaper({
        path: { meetingId: meeting.id, itemId: item.id },
        headers: { ...headers, 'Idempotency-Key': newIdempotencyKey() },
        body: { fileId, ...(title ? { title } : {}) },
        throwOnError: true,
      }),
    )
    if (out.draft) announce(intl.formatMessage(ap.paperAdded))
    return out
  }
  /** An uploaded paper joins the item; what the server refuses is said on its own line, anything else is tried again. */
  const place = async (uploaded: Uploaded): Promise<Placed> => {
    const out = await add(uploaded.fileId)
    if (out.draft) return undefined
    if (!isProblem(out.problem) || out.problem.status === 412 || (out.problem.status ?? 500) >= 500)
      throw new Error(out.refusal)
    return { refused: out.refusal }
  }
  const putBack = async (fileId: string) => {
    const out = await add(fileId)
    if (!out.draft) setRefusal(out.refusal)
  }
  return (
    <div className="flex flex-col gap-4">
      {/* Focus comes here when the last paper is removed (focus.ts). */}
      <p id={papersLeadId(item.id)} tabIndex={-1} className="text-sm text-muted-foreground">
        {intl.formatMessage(ap.papersLead)}
      </p>
      {item.papers.length ? (
        <ol aria-label={intl.formatMessage(ap.tabPapers)} className="flex flex-col divide-y rounded-md border">
          {item.papers.map((paper) => (
            <PaperRow key={paper.id} paper={paper} item={item} onRefusal={setRefusal} />
          ))}
        </ol>
      ) : (
        <p>{intl.formatMessage(ap.noPapers)}</p>
      )}
      {item.outOfPack.length ? (
        <section aria-labelledby={`out-${item.id}`} className="flex flex-col gap-2">
          <h3 id={`out-${item.id}`} className="text-sm font-semibold">
            {intl.formatMessage(ap.outOfPack)}
          </h3>
          <ul className="flex flex-col divide-y rounded-md border">
            {item.outOfPack.map((f) => (
              <li key={f.fileId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                <span dir="auto" className="text-sm">
                  {intl.formatMessage(apv.outOfPackFile, {
                    title: f.title,
                    source: intl.formatMessage(sourceLabels[f.source]),
                  })}
                </span>
                {editable ? (
                  <Button variant="outline" onClick={() => void putBack(f.fileId)}>
                    {intl.formatMessage(ap.putBack)}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {/* A refused upload, put-back or removal: the kit's "Not done" alert (owner feedback 2026-12-19). */}
      <FormRefusal sentences={refusal ? [refusal] : []} />
      {canAdd && item.papers.length < MAX_PAPERS ? (
        <FilesUpload
          label={intl.formatMessage(ap.uploadPaper)}
          hint={intl.formatMessage(meeting.status === 'IN_PROGRESS' ? ap.uploadTabledHint : ap.uploadHint)}
          purpose="meeting.paper"
          owner={meeting.id}
          accept={PAPER_TYPES}
          maxBytes={PAPER_MAX_BYTES}
          room={MAX_PAPERS - item.papers.length}
          onUploaded={place}
        />
      ) : null}
    </div>
  )
}

function PaperRow({ paper, item, onRefusal }: { paper: Paper; item: Item; onRefusal: (text?: string) => void }) {
  const intl = useIntl()
  const { meeting, editable, change, announce } = useAgenda()
  const [dialog, setDialog] = useState<'rename' | 'replace' | 'access' | 'remove'>()
  const facts = [
    intl.formatMessage(sourceLabels[paper.source]),
    paper.pages ? intl.formatMessage(apv.pages, { count: paper.pages }) : undefined,
    paper.late === 'AWAITING_CHAIR'
      ? intl.formatMessage(ap.paperAwaitingChair)
      : paper.late !== 'NONE'
        ? intl.formatMessage(ap[`late${paper.late}`])
        : undefined,
  ].filter(Boolean)
  const close = () => {
    setDialog(undefined)
  }
  return (
    <li className="flex items-start gap-2 px-3 py-1">
      <FileText aria-hidden="true" className="mt-2 size-4 shrink-0 text-muted-foreground touch:mt-3" />
      <div className="mt-1.5 flex min-w-0 flex-1 flex-col gap-0.5 touch:mt-2">
        <span dir="auto" className="text-sm font-medium">
          {paper.title}
        </span>
        <span className="text-xs text-muted-foreground">{facts.join(' · ')}</span>
        {paper.restrictedTo ? (
          <Badge tone="warn" className="w-fit">
            {intl.formatMessage(apv.paperRestricted, { count: paper.restrictedTo.length })}
          </Badge>
        ) : null}
      </div>
      {editable ? (
        <ResponsiveMenu
          id={paperMenuId(paper.id)}
          label={intl.formatMessage(apv.paperActions, { title: paper.title })}
          className="min-w-60"
        >
          <ResponsiveMenuItem
            onSelect={() => {
              setDialog('rename')
            }}
          >
            {intl.formatMessage(ap.rename)}
          </ResponsiveMenuItem>
          {paper.source === 'UPLOAD' ? (
            <ResponsiveMenuItem
              onSelect={() => {
                setDialog('replace')
              }}
            >
              {intl.formatMessage(ap.replace)}
            </ResponsiveMenuItem>
          ) : null}
          <ResponsiveMenuItem
            onSelect={() => {
              setDialog('access')
            }}
          >
            {intl.formatMessage(ap.onlyTheseAction)}
          </ResponsiveMenuItem>
          <ResponsiveMenuSeparator />
          <ResponsiveMenuItem
            destructive
            onSelect={() => {
              setDialog('remove')
            }}
          >
            {intl.formatMessage(ap.removeFromPack)}
          </ResponsiveMenuItem>
        </ResponsiveMenu>
      ) : null}
      {dialog === 'rename' ? <RenamePaperDialog paper={paper} onClose={close} /> : null}
      {dialog === 'replace' ? <ReplacePaperDialog paper={paper} onClose={close} /> : null}
      {dialog === 'access' ? <PaperAccessDialog paper={paper} item={item} onClose={close} /> : null}
      {dialog === 'remove' ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
          title={intl.formatMessage(apv.removePaperTitle, { title: paper.title })}
          description={intl.formatMessage(paper.source === 'UPLOAD' ? ap.removeUploadText : ap.removeMemoPaperText)}
          confirmLabel={intl.formatMessage(ap.removeFromPack)}
          cancelLabel={intl.formatMessage(ap.keep)}
          destructive
          onConfirm={() => {
            // The paper's own ⋯ button goes with it: focus moves to the next paper's, else the one before, else the lead.
            const next = neighbours(
              item.papers.map((p) => p.id),
              paper.id,
            ).map(paperMenuId)
            void change((headers) =>
              removeAgendaPaper({ path: { meetingId: meeting.id, paperId: paper.id }, headers, throwOnError: true }),
            ).then((out) => {
              onRefusal(out.refusal)
              announce(out.draft ? intl.formatMessage(apv.removed, { title: paper.title }) : out.refusal)
              if (out.draft) focusWhenGone(paperMenuId(paper.id), next, papersLeadId(item.id))
            })
          }}
        />
      ) : null}
    </li>
  )
}

function PaperDialog<TValues>({
  form,
  title,
  description,
  onSubmit,
  onClose,
  children,
}: {
  form: AppForm<TValues>
  title: string
  description?: string
  onSubmit: (values: TValues) => Promise<Refusal | undefined>
  onClose: () => void
  children: ReactNode
}) {
  const intl = useIntl()
  return (
    <FormDialog
      form={form}
      title={title}
      description={description}
      submitLabel={intl.formatMessage(ap.save)}
      cancelLabel={intl.formatMessage(ap.cancel)}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      {children}
    </FormDialog>
  )
}

/** Saves the paper; a refusal comes back with the server's field problems under the form's fields ([names] maps them). */
function useSavePaper(paper: Paper, onClose: () => void) {
  const { meeting, change, announce } = useAgenda()
  const intl = useIntl()
  return async (
    overrides: Parameters<typeof paperChange>[1],
    names: Record<string, string> = {},
  ): Promise<Refusal | undefined> => {
    const out = await change((headers) =>
      updateAgendaPaper({
        path: { meetingId: meeting.id, paperId: paper.id },
        headers,
        body: paperChange(paper, overrides),
        throwOnError: true,
      }),
    )
    if (out.draft) {
      announce(intl.formatMessage(ap.saved))
      onClose()
      return undefined
    }
    const fields = Object.fromEntries(Object.entries(out.fields).map(([k, v]) => [names[k] ?? k, v]))
    return Object.keys(fields).length ? { fields } : out.refusal
  }
}

function RenamePaperDialog({ paper, onClose }: { paper: Paper; onClose: () => void }) {
  const intl = useIntl()
  const save = useSavePaper(paper, onClose)
  const form = useAppForm({ defaultValues: { title: paper.title } })
  return (
    <PaperDialog
      form={form}
      title={intl.formatMessage(apv.renamePaperTitle, { title: paper.title })}
      onClose={onClose}
      onSubmit={({ title }) => save({ title: title.trim() })}
    >
      <form.AppField name="title" validators={{ onDynamic: all(required, atMost(300)) }}>
        {(field) => <field.TextField label={intl.formatMessage(ap.paperTitle)} required dir="auto" />}
      </form.AppField>
    </PaperDialog>
  )
}

function PaperAccessDialog({ paper, item, onClose }: { paper: Paper; item: Item; onClose: () => void }) {
  const intl = useIntl()
  const save = useSavePaper(paper, onClose)
  const levels = useLevels(item.classificationId)
  const form = useAppForm({
    defaultValues: {
      only: Boolean(paper.restrictedTo),
      restrictedTo: paper.restrictedTo?.map((p) => p.id) ?? [],
      classificationId: paper.classificationId,
    },
  })
  const only = useSelector(form.store, (s) => s.values.only)
  return (
    <PaperDialog
      form={form}
      title={intl.formatMessage(apv.paperAccessTitle, { title: paper.title })}
      description={intl.formatMessage(ap.paperAccessLead)}
      onClose={onClose}
      onSubmit={(values) =>
        save({ restrictedTo: values.only ? values.restrictedTo : null, classificationId: values.classificationId })
      }
    >
      <form.AppField
        name="restrictedTo"
        validators={{
          onDynamic: ({ value, fieldApi }) => restrictionProblem(fieldApi.form.getFieldValue('only'), value),
        }}
      >
        {(field) => (
          <Restriction
            name="paper-access"
            only={only}
            chosen={field.state.value}
            onOnly={(next) => {
              form.setFieldValue('only', next)
            }}
            onChosen={(ids) => {
              field.handleChange(ids)
            }}
            error={formatFormError(intl, field.state.meta.errors[0])}
            everyoneLabel={intl.formatMessage(ap.everyoneWhoSeesItem)}
          />
        )}
      </form.AppField>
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
    </PaperDialog>
  )
}

/** "Replace with a new version…": a new version of the uploaded file; members see "Paper replaced" when published. */
function ReplacePaperDialog({ paper, onClose }: { paper: Paper; onClose: () => void }) {
  const intl = useIntl()
  const { meeting, announce } = useAgenda()
  const file = useQuery(getFileOptions({ path: { fileId: paper.fileId } }))
  const queryClient = useQueryClient()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(apv.replaceTitle, { title: paper.title })}
      description={intl.formatMessage(ap.replaceLead)}
    >
      {file.data ? (
        <FileUpload
          label={intl.formatMessage(ap.newVersion)}
          purpose="meeting.paper"
          owner={meeting.id}
          accept={PAPER_TYPES}
          maxBytes={PAPER_MAX_BYTES}
          version={{ fileId: paper.fileId, fileVersion: file.data.version }}
          onUploaded={() => {
            // The draft's papers take the new version on the server; reload it to show the new pages.
            void queryClient
              .invalidateQueries({ queryKey: getAgendaDraftQueryKey({ path: { meetingId: meeting.id } }) })
              .finally(() => {
                announce(intl.formatMessage(ap.replaced))
                onClose()
              })
          }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ap.loading)}</p>
      )}
    </Dialog>
  )
}
