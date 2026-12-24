import { Plus } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { AgendaPolicy, AgendaTemplateItem, AgendaTemplateSection } from '@/api/generated/types.gen'
import { EditOnly, ReadOnlyFieldset, ReadOnlyProvider } from '@/components/admin/read-only'
import { useEditable } from '@/components/admin/read-only-context'
import { useVersionProblems } from '@/components/admin/version-problems'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { Field, FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SimpleSelect } from '@/components/ui/select'
import { CheckField } from './CheckField'
import { PURPOSES, type Purpose } from './draft'
import { purposeLabels, STANDING_KINDS, standingLabels } from './messages'
import { tm, tmv } from './template-messages'

/** The purpose a section gives its new items when none is set, as the server reads it. */
const usualPurpose = (section: AgendaTemplateSection): Purpose =>
  section.purpose ?? (section.kind === 'CONSENT' || section.receivesSubmissions ? 'DECISION' : 'INFORMATION')

type StandingKind = (typeof STANDING_KINDS)[number]

/** Moves [list]'s entry at [from] one place up or down; the list is unchanged at its edge. */
function shift<T>(list: T[], from: number, up: boolean): T[] {
  const to = up ? from - 1 : from + 1
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  const [moved] = next.splice(from, 1)
  if (moved !== undefined) next.splice(to, 0, moved)
  return next
}

/**
 * The committee type's Agenda tab (flow R): whether the chair agrees the agenda before its first publication, and the
 * standard agenda new meetings start from: sections (approved together, members only, where waiting papers go, the usual
 * purpose of new items) and their regular items, each with its Move menu. Only a draft version changes; meetings already started keep their agenda.
 *
 * Each problem the versioned editor has for the tab (the server's, and `templateProblems` once the page merges them)
 * shows under its field; nothing is cut short as it is typed (owner feedback 2026-12-19: no silent limits).
 */
export function TemplateTab({
  agenda,
  onChange,
}: {
  agenda: AgendaPolicy
  /** Absent when the version cannot be changed (not a draft, or no right). */
  onChange?: (agenda: AgendaPolicy) => void
}) {
  const intl = useIntl()
  const problems = useVersionProblems()
  const sections = agenda.sections ?? []
  const chair = agenda.chairAgreement ?? true
  const set = (next: Partial<AgendaPolicy>) => onChange?.({ ...agenda, chairAgreement: chair, sections, ...next })
  const setSections = (next: AgendaTemplateSection[]) => {
    set({ sections: next })
  }
  const setSection = (index: number, next: Partial<AgendaTemplateSection>) => {
    setSections(
      sections.map((s, i) => {
        if (i === index) return { ...s, ...next }
        // At most one section receives new items.
        return next.receivesSubmissions ? { ...s, receivesSubmissions: false } : s
      }),
    )
  }
  const used = new Set(sections.flatMap((s) => (s.items ?? []).map((i) => i.standingKind)).filter(Boolean))
  // Read-only (redesign E09 T12, Rules §9): the same form greyed, without the add, move and remove controls.
  const editable = useEditable() && Boolean(onChange)
  const off = !editable

  return (
    <ReadOnlyProvider editable={editable}>
      <ReadOnlyFieldset className="flex max-w-4xl flex-col gap-5" legend={intl.formatMessage(tm.tab)}>
        <CheckField
          disabled={off}
          label={intl.formatMessage(tm.chairAgreement)}
          hint={intl.formatMessage(tm.chairAgreementHint)}
          checked={chair}
          onChange={(checked) => {
            set({ chairAgreement: checked })
          }}
        />
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">{intl.formatMessage(tm.standard)}</h3>
          <p className="text-sm text-muted-foreground">{intl.formatMessage(tm.standardHint)}</p>
        </div>
        {sections.length === 0 ? <p>{intl.formatMessage(tm.noSections)}</p> : null}
        <ol className="flex flex-col gap-4">
          {sections.map((section, index) => (
            <li
              key={`${String(index)}-${section.title}`}
              aria-label={section.title || intl.formatMessage(tmv.sectionNumber, { number: index + 1 })}
              className="flex flex-col gap-3 rounded-md border p-3"
            >
              <div className="flex flex-wrap items-end gap-3">
                <Field
                  label={intl.formatMessage(tm.sectionTitle)}
                  required
                  className="min-w-56 flex-1"
                  error={problems[`agenda.sections[${String(index)}].title`]}
                >
                  {(p) => (
                    <Input
                      {...p}
                      dir="auto"
                      defaultValue={section.title}
                      onBlur={(e) => {
                        if (e.target.value !== section.title) setSection(index, { title: e.target.value })
                      }}
                    />
                  )}
                </Field>
                <EditOnly>
                  <ListMenu
                    label={intl.formatMessage(tmv.sectionActions, { title: section.title })}
                    first={index === 0}
                    last={index === sections.length - 1}
                    upLabel={intl.formatMessage(tm.moveSectionUp)}
                    downLabel={intl.formatMessage(tm.moveSectionDown)}
                    removeLabel={intl.formatMessage(tm.removeSection)}
                    onMove={(up) => {
                      setSections(shift(sections, index, up))
                    }}
                    onRemove={() => {
                      setSections(sections.filter((_, i) => i !== index))
                    }}
                  />
                </EditOnly>
              </div>
              <div className="flex flex-wrap gap-x-6">
                <CheckField
                  disabled={off}
                  label={intl.formatMessage(tm.consent)}
                  checked={section.kind === 'CONSENT'}
                  onChange={(checked) => {
                    setSection(index, { kind: checked ? 'CONSENT' : 'STANDARD' })
                  }}
                />
                <CheckField
                  disabled={off}
                  label={intl.formatMessage(tm.membersOnly)}
                  checked={section.membersOnly ?? false}
                  onChange={(checked) => {
                    setSection(index, { membersOnly: checked })
                  }}
                />
                <CheckField
                  disabled={off}
                  label={intl.formatMessage(tm.landsHere)}
                  checked={section.receivesSubmissions ?? false}
                  onChange={(checked) => {
                    setSection(index, { receivesSubmissions: checked })
                  }}
                />
              </div>
              <Field
                label={intl.formatMessage(tm.usualPurpose)}
                hint={intl.formatMessage(tm.usualPurposeHint)}
                className="max-w-80"
              >
                {(p) => (
                  <SimpleSelect<Purpose>
                    {...p}
                    disabled={off}
                    value={usualPurpose(section)}
                    onValueChange={(purpose) => {
                      setSection(index, { purpose })
                    }}
                    options={PURPOSES.map((x) => ({ value: x, label: intl.formatMessage(purposeLabels[x]) }))}
                  />
                )}
              </Field>
              <StandingItems
                at={`agenda.sections[${String(index)}]`}
                section={section}
                used={used}
                onChange={(items) => {
                  setSection(index, { items })
                }}
              />
            </li>
          ))}
        </ol>
        {/* The list's own problems: too many sections or items, more than one for waiting papers, too large. */}
        <FieldError>{problems['agenda.sections'] ?? problems.agenda}</FieldError>
        <EditOnly>
          <div>
            <Button
              variant="outline"
              disabled={sections.length >= 30}
              onClick={() => {
                setSections([
                  ...sections,
                  {
                    title: intl.formatMessage(tmv.sectionNumber, { number: sections.length + 1 }),
                    kind: 'STANDARD',
                    membersOnly: false,
                    receivesSubmissions: false,
                    items: [],
                  },
                ])
              }}
            >
              <Plus aria-hidden="true" />
              {intl.formatMessage(tm.addSection)}
            </Button>
          </div>
        </EditOnly>
      </ReadOnlyFieldset>
    </ReadOnlyProvider>
  )
}

function StandingItems({
  at,
  section,
  used,
  onChange,
}: {
  /** The section's field path (`agenda.sections[0]`), for its items' problems. */
  at: string
  section: AgendaTemplateSection
  used: Set<string | undefined>
  onChange: (items: AgendaTemplateItem[]) => void
}) {
  const intl = useIntl()
  const items = section.items ?? []
  const setItem = (index: number, next: Partial<AgendaTemplateItem>) => {
    onChange(items.map((item, i) => (i === index ? { ...item, ...next } : item)))
  }
  const free = STANDING_KINDS.find((k) => !used.has(k))
  const off = !useEditable()
  const problems = useVersionProblems()
  const problem = (index: number, field: string) => problems[`${at}.items[${String(index)}].${field}`]
  return (
    <div className="flex flex-col gap-2">
      {items.length ? (
        <ol aria-label={intl.formatMessage(tmv.itemsOf, { title: section.title })} className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li
              key={`${String(index)}-${item.title}`}
              className="grid items-end gap-2 rounded-md bg-muted/30 p-2 sm:grid-cols-[minmax(10rem,1fr)_12rem_10rem_6rem_auto]"
            >
              <Field label={intl.formatMessage(tm.itemTitle)} required error={problem(index, 'title')}>
                {(p) => (
                  <Input
                    {...p}
                    dir="auto"
                    defaultValue={item.title}
                    onBlur={(e) => {
                      if (e.target.value !== item.title) setItem(index, { title: e.target.value })
                    }}
                  />
                )}
              </Field>
              {/* Always has a value ("Other" is one): neither required nor optional. */}
              <Field label={intl.formatMessage(tm.standingKind)} error={problem(index, 'standingKind')}>
                {(p) => (
                  <SimpleSelect<StandingKind | ''>
                    {...p}
                    disabled={off}
                    value={item.standingKind ?? ''}
                    onValueChange={(value) => {
                      setItem(index, value ? { standingKind: value } : { standingKind: undefined })
                    }}
                    options={[
                      { value: '', label: intl.formatMessage(tm.noKind) },
                      ...STANDING_KINDS.map((k) => ({
                        value: k,
                        label: intl.formatMessage(standingLabels[k]),
                        disabled: used.has(k) && item.standingKind !== k,
                      })),
                    ]}
                  />
                )}
              </Field>
              <Field label={intl.formatMessage(tm.purpose)}>
                {(p) => (
                  <SimpleSelect<Purpose>
                    {...p}
                    disabled={off}
                    value={item.purpose ?? 'INFORMATION'}
                    onValueChange={(purpose) => {
                      setItem(index, { purpose })
                    }}
                    options={PURPOSES.map((x) => ({ value: x, label: intl.formatMessage(purposeLabels[x]) }))}
                  />
                )}
              </Field>
              <Field label={intl.formatMessage(tm.minutes)} optional error={problem(index, 'minutes')}>
                {(p) => (
                  <Input
                    {...p}
                    type="number"
                    inputMode="numeric"
                    value={item.minutes == null ? '' : String(item.minutes)}
                    onChange={(e) => {
                      setItem(index, { minutes: e.target.value === '' ? null : Number(e.target.value) })
                    }}
                  />
                )}
              </Field>
              <EditOnly>
                <ListMenu
                  label={intl.formatMessage(tmv.itemActions, { title: item.title })}
                  first={index === 0}
                  last={index === items.length - 1}
                  upLabel={intl.formatMessage(tm.moveUp)}
                  downLabel={intl.formatMessage(tm.moveDown)}
                  removeLabel={intl.formatMessage(tm.removeItem)}
                  onMove={(up) => {
                    onChange(shift(items, index, up))
                  }}
                  onRemove={() => {
                    onChange(items.filter((_, i) => i !== index))
                  }}
                />
              </EditOnly>
            </li>
          ))}
        </ol>
      ) : null}
      <EditOnly>
        <div>
          <Button
            variant="outline"
            aria-label={intl.formatMessage(tmv.addItemTo, { title: section.title })}
            onClick={() => {
              onChange([
                ...items,
                {
                  title: free ? intl.formatMessage(standingLabels[free]) : intl.formatMessage(tm.newItem),
                  ...(free ? { standingKind: free } : {}),
                  purpose: usualPurpose(section),
                  minutes: 5,
                },
              ])
            }}
          >
            <Plus aria-hidden="true" />
            {intl.formatMessage(tm.addItem)}
          </Button>
        </div>
      </EditOnly>
    </div>
  )
}

function ListMenu({
  label,
  first,
  last,
  upLabel,
  downLabel,
  removeLabel,
  onMove,
  onRemove,
}: {
  label: string
  first: boolean
  last: boolean
  upLabel: string
  downLabel: string
  removeLabel: string
  onMove: (up: boolean) => void
  onRemove: () => void
}) {
  return (
    <ResponsiveMenu label={label} className="min-w-52">
      <ResponsiveMenuItem
        disabled={first}
        onSelect={() => {
          onMove(true)
        }}
      >
        {upLabel}
      </ResponsiveMenuItem>
      <ResponsiveMenuItem
        disabled={last}
        onSelect={() => {
          onMove(false)
        }}
      >
        {downLabel}
      </ResponsiveMenuItem>
      <ResponsiveMenuSeparator />
      <ResponsiveMenuItem destructive onSelect={onRemove}>
        {removeLabel}
      </ResponsiveMenuItem>
    </ResponsiveMenu>
  )
}
