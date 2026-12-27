import { useSelector } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ChevronDown, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { listForumNamesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { required, useAppForm, type FormError } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { RadioField } from '@/components/ui/radio-field'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { useTerms, type TermValues } from '@/features/terms/terms'
import { cn } from '@/lib/utils'
import { drm, drmt, drmv } from './draft/draft-messages'
import { committeeField } from './meeting/committee-field'
import { mm, routeProblems } from './memo-messages'
import { useRouteDraft, type RouteDraft } from './route-draft'
import { itemKey, type RouteItem, type RouteMember } from './route-entry'
import { rm, rmv } from './route-messages'

type AddKind = 'person' | 'position' | 'group' | 'committee'

/** What a row says under its title: who holds a position now, a person's position, a group's rule. */
function rowLines(
  intl: ReturnType<typeof useIntl>,
  terms: TermValues,
  item: RouteItem,
): { kind: string; title: string; sub?: string } {
  if (item.kind === 'committee') {
    return {
      kind: intl.formatMessage(drmt.kindCommittee, terms),
      title: item.title,
      sub: intl.formatMessage(drm.committeeDecides),
    }
  }
  if (item.kind === 'group') {
    return {
      kind: intl.formatMessage(drm.kindGroup),
      title: item.members.map((m) => m.title).join(', '),
      sub: intl.formatMessage(item.mode === 'ALL' ? drm.groupAll : drm.groupAny),
    }
  }
  if (item.kind === 'person') return { kind: intl.formatMessage(drm.kindPerson), title: item.title, sub: item.detail }
  const sub =
    item.holder === undefined
      ? item.detail
      : item.holder === null
        ? intl.formatMessage(drm.vacant)
        : intl.formatMessage(drmv.positionNow, { holder: item.holder })
  return { kind: intl.formatMessage(drm.kindPosition), title: item.title, sub }
}

/**
 * The route editor (design E01 §14, E04 §4.7; redesign E05 §10.1, the `Draft` board): the entries in order, each a
 * person, a position (whoever holds it when the memo reaches it), a group deciding together or a committee whose
 * decision the memo waits for (ADR-0086), numbered, with Move up,
 * Move down and Remove named by the entry (no drag and drop, which keyboards and screen readers cannot use well).
 * "Add approver" is a menu of the three kinds, each opening its picker dialog. Changes stay on the page until "Save
 * approvers" in the unsaved bar, or Undo. [notice] sits between the list and the bar (the DoA's "Add {position}").
 *
 * The page may hold the route itself ([draft], from `useRouteDraft`) to read its unsaved state; otherwise the editor
 * keeps its own.
 */
export function RouteEditor({
  memo,
  draft,
  notice,
  onSaved,
  onProblem,
}: {
  memo: MemoView
  draft?: RouteDraft
  notice?: ReactNode
  onSaved: (memo: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const own = useRouteDraft(memo, onSaved, onProblem)
  const route = draft ?? own
  const [adding, setAdding] = useState<AddKind>()
  const { entries, errors } = route
  const ids = useId()
  const box = useRef<HTMLDivElement>(null)
  // A refused save moves the focus to the first problem, the whole route's or a row's (owner feedback 2026-12-19).
  useEffect(() => {
    if (Object.keys(errors).length > 0) box.current?.querySelector<HTMLElement>('[data-invalid]')?.focus()
  }, [errors])
  const routeErrorId = `${ids}-route-error`

  return (
    // The list is the field: the kit's box (`data-slot="field"`), its error under it in the kit's look, and each row's
    // error under the row, which turns red; the row's buttons name it (owner feedback 2026-12-19).
    <div
      ref={box}
      data-slot="field"
      data-invalid={errors.route ? '' : undefined}
      tabIndex={errors.route ? -1 : undefined}
      aria-describedby={errors.route ? routeErrorId : undefined}
      className="flex flex-col gap-3 outline-none"
    >
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(mm.routeEmpty)}</p>
      ) : (
        <ol className={cn('flex flex-col divide-y rounded-md border', errors.route && 'border-destructive')}>
          {entries.map((entry, index) => {
            const error = errors[`route[${index}]`]
            const errorId = `${ids}-row-${String(index)}-error`
            const describedBy = error ? errorId : undefined
            const { kind, title, sub } = rowLines(intl, terms, entry)
            return (
              <li
                key={itemKey(entry)}
                data-invalid={error ? '' : undefined}
                tabIndex={error ? -1 : undefined}
                aria-describedby={describedBy}
                className={cn(
                  'flex items-start gap-3 px-3 py-2.5 outline-none',
                  error && 'rounded-md ring-1 ring-destructive ring-inset',
                )}
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums"
                >
                  {intl.formatNumber(index + 1)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-xs text-muted-foreground">{kind}</span>
                    <span className="text-sm font-medium break-words">{title}</span>
                  </span>
                  {sub ? <span className="text-xs break-words text-muted-foreground">{sub}</span> : null}
                  <FieldError id={errorId}>{error}</FieldError>
                </span>
                <span className="flex shrink-0 items-center">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === 0}
                    aria-label={intl.formatMessage(drmv.moveUp, { name: title })}
                    aria-describedby={describedBy}
                    onClick={() => {
                      route.move(index, -1)
                    }}
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={index === entries.length - 1}
                    aria-label={intl.formatMessage(drmv.moveDown, { name: title })}
                    aria-describedby={describedBy}
                    onClick={() => {
                      route.move(index, 1)
                    }}
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={intl.formatMessage(drmv.remove, { name: title })}
                    aria-describedby={describedBy}
                    onClick={() => {
                      route.remove(index)
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </span>
              </li>
            )
          })}
        </ol>
      )}
      <FieldError id={routeErrorId}>{errors.route}</FieldError>
      {notice}
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            <Plus aria-hidden="true" />
            {intl.formatMessage(mm.routeAdd)}
            <ChevronDown aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {(
              [
                ['person', drm.addPerson, drm.addPersonHint],
                ['position', drm.addPosition, drm.addPositionHint],
                ['group', drm.addGroup, drm.addGroupHint],
              ] as const
            ).map(([kind, label, hint]) => (
              <DropdownMenuItem
                key={kind}
                onSelect={() => {
                  setAdding(kind)
                }}
              >
                <span className="flex flex-col items-start py-0.5 text-start">
                  <span>{intl.formatMessage(label)}</span>
                  <span className="text-xs font-normal text-muted-foreground">{intl.formatMessage(hint)}</span>
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="outline"
          onClick={() => {
            setAdding('committee')
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(drmt.addCommittee, terms)}
        </Button>
        {route.dirty ? (
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <span role="status">
              <Badge tone="warn" unmarked>
                {intl.formatMessage(drm.unsaved)}
              </Badge>
            </span>
            <Button variant="outline" onClick={route.undo}>
              {intl.formatMessage(drm.undo)}
            </Button>
            <Button disabled={route.busy} onClick={() => void route.save()}>
              {intl.formatMessage(mm.routeSave)}
            </Button>
          </div>
        ) : null}
      </div>
      {adding === 'person' || adding === 'position' ? (
        <AddMemberDialog
          kind={adding}
          memo={memo}
          entries={entries}
          onClose={() => {
            setAdding(undefined)
          }}
          onAdd={(item) => {
            route.add(item)
            setAdding(undefined)
          }}
        />
      ) : null}
      {adding === 'committee' ? (
        <AddCommitteeDialog
          entries={entries}
          onClose={() => {
            setAdding(undefined)
          }}
          onAdd={(item) => {
            route.add(item)
            setAdding(undefined)
          }}
        />
      ) : null}
      {adding === 'group' ? (
        <AddGroupDialog
          entries={entries}
          onClose={() => {
            setAdding(undefined)
          }}
          onAdd={(item) => {
            route.add(item)
            setAdding(undefined)
          }}
        />
      ) : null}
    </div>
  )
}

/** A picked person or position as a route member. */
function memberOf(kind: RouteMember['kind'], picked: Picked): RouteMember {
  return { kind, id: picked.id, title: picked.label, ...(picked.detail ? { detail: picked.detail } : {}) }
}

/** "Add a person" or "Add a position": one choice from the directory, checked against the route before it is added. */
function AddMemberDialog({
  kind,
  memo,
  entries,
  onClose,
  onAdd,
}: {
  kind: RouteMember['kind']
  memo: MemoView
  entries: readonly RouteItem[]
  onClose: () => void
  onAdd: (item: RouteItem) => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { picked: undefined as Picked | undefined } })
  const check = ({ value }: { value: Picked | undefined }): FormError | undefined => {
    if (!value) return required({ value })
    if (kind === 'person' && value.id === memo.initiator?.id) return intl.formatMessage(routeProblems.self)
    const key = itemKey(memberOf(kind, value))
    if (entries.some((e) => itemKey(e) === key)) return intl.formatMessage(routeProblems.duplicate)
    return undefined
  }
  const position = kind === 'position'
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(position ? drm.addPositionTitle : drm.addPersonTitle)}
      description={intl.formatMessage(position ? rm.positionHint : drm.addPersonHint)}
      submitLabel={intl.formatMessage(drm.add)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      onSubmit={async ({ picked }) => {
        if (picked) onAdd(memberOf(kind, picked))
        return Promise.resolve()
      }}
      onClose={onClose}
    >
      <form.AppField name="picked" validators={{ onDynamic: check }}>
        {(field) => (
          <field.CustomField label={intl.formatMessage(position ? rm.positionPicker : drm.person)} required>
            {(p) => (
              <PeoplePicker
                id={p.id}
                describedBy={p['aria-describedby']}
                invalid={p['aria-invalid']}
                kind={position ? 'position' : 'user'}
                value={field.state.value}
                onChange={(next) => {
                  field.handleChange(next)
                  field.handleBlur()
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** "Add a committee" (board `2-send-a-memo-to-a-committee`): one of the committees within the author's level. */
function AddCommitteeDialog({
  entries,
  onClose,
  onAdd,
}: {
  entries: readonly RouteItem[]
  onClose: () => void
  onAdd: (item: RouteItem) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const committees = useQuery(listForumNamesOptions())
  const form = useAppForm({ defaultValues: { key: '' } })
  const check = ({ value }: { value: string }): FormError | undefined =>
    entries.some((e) => e.kind === 'committee' && e.id === value)
      ? intl.formatMessage(routeProblems.duplicate)
      : required({ value })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(drmt.addCommittee, terms)}
      description={intl.formatMessage(drmt.addCommitteeHint, terms)}
      submitLabel={intl.formatMessage(drm.add)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      onSubmit={async ({ key }) => {
        const chosen = committees.data?.find((f) => f.key === key)
        if (chosen) onAdd({ kind: 'committee', id: chosen.key, title: chosen.name })
        return Promise.resolve()
      }}
      onClose={onClose}
    >
      <form.AppField name="key" validators={{ onDynamic: check }}>
        {(field) => <field.ComboboxField {...committeeField(intl, terms, committees, (f) => f.key)} required />}
      </form.AppField>
    </FormDialog>
  )
}

interface GroupValues {
  mode: 'ALL' | 'ANY'
  members: RouteMember[]
}

/** "Add a group": two or more people or positions, and whether all of them or any one of them must approve. */
function AddGroupDialog({
  entries,
  onClose,
  onAdd,
}: {
  entries: readonly RouteItem[]
  onClose: () => void
  onAdd: (item: RouteItem) => void
}) {
  const intl = useIntl()
  const form = useAppForm<GroupValues>({ defaultValues: { mode: 'ALL', members: [] } })
  const [memberKind, setMemberKind] = useState<RouteMember['kind']>('person')
  const [picked, setPicked] = useState<Picked>()
  const members = useSelector(form.store, (s) => s.values.members)
  const check = ({ value }: { value: RouteMember[] }): FormError | undefined => {
    if (value.length < 2) return intl.formatMessage(drm.groupNeeds)
    const key = itemKey({ kind: 'group', mode: form.getFieldValue('mode'), members: value })
    if (entries.some((e) => itemKey(e) === key)) return intl.formatMessage(routeProblems.duplicate)
    return undefined
  }
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(drm.addGroupTitle)}
      description={intl.formatMessage(drm.addGroupHint)}
      submitLabel={intl.formatMessage(drm.add)}
      cancelLabel={intl.formatMessage(mm.cancel)}
      onSubmit={async (values) => {
        onAdd({ kind: 'group', mode: values.mode, members: values.members })
        return Promise.resolve()
      }}
      onClose={onClose}
    >
      <form.AppField name="mode">
        {(field) => (
          <field.RadioField<'ALL' | 'ANY'>
            label={intl.formatMessage(rm.mode)}
            options={[
              { value: 'ALL', label: intl.formatMessage(rm.all) },
              { value: 'ANY', label: intl.formatMessage(rm.any) },
            ]}
          />
        )}
      </form.AppField>
      <form.AppField name="members" validators={{ onDynamic: check }}>
        {(field) => (
          <div className="flex flex-col gap-3">
            <RadioField<RouteMember['kind']>
              label={intl.formatMessage(rm.memberKind)}
              inline
              value={memberKind}
              onValueChange={(next) => {
                setMemberKind(next)
                setPicked(undefined)
              }}
              options={[
                { value: 'person', label: intl.formatMessage(rm.person) },
                { value: 'position', label: intl.formatMessage(rm.position) },
              ]}
            />
            <field.CustomField
              label={intl.formatMessage(memberKind === 'position' ? rm.positionPicker : rm.member)}
              required
            >
              {(p) => (
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <PeoplePicker
                      key={memberKind}
                      id={p.id}
                      describedBy={p['aria-describedby']}
                      invalid={p['aria-invalid']}
                      kind={memberKind === 'position' ? 'position' : 'user'}
                      value={picked}
                      onChange={setPicked}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (!picked) return
                      const next = memberOf(memberKind, picked)
                      if (!field.state.value.some((m) => m.kind === next.kind && m.id === next.id)) {
                        field.handleChange([...field.state.value, next])
                      }
                      setPicked(undefined)
                    }}
                  >
                    {intl.formatMessage(rm.addMember)}
                  </Button>
                </div>
              )}
            </field.CustomField>
            {/* The members chosen so far; with fewer than two the field says "At least two members." on Add. */}
            {members.length > 0 ? (
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">{intl.formatMessage(drm.groupMembers)}</span>
                <ul className="flex flex-wrap gap-2">
                  {members.map((m) => (
                    <li key={`${m.kind}:${m.id}`} className="flex items-center gap-1 rounded-md border ps-2 text-sm">
                      {m.title}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={intl.formatMessage(rmv.removeMember, { name: m.title })}
                        onClick={() => {
                          field.handleChange(field.state.value.filter((x) => x !== m))
                        }}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </form.AppField>
    </FormDialog>
  )
}
