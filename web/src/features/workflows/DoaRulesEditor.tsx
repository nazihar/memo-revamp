// The rules of a delegation of authority version (design E04 §3, ux-review flow 5; redesign E07 T8, design §4.6, the
// Doa boards). Each rule is a card: its summary (memo type, the initiator's unit, the condition) and its approval
// groups in order, each position with who holds it today (E07-b) or "Vacant". In an editable draft one rule at a time
// opens for change ("Change", then "Done"); Move up, Move down and Remove show only while editable. Rule order matters:
// the first that fits a memo applies.
import { ArrowDown, ArrowUp, Trash2, X } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type { DoaMember, DoaRule, DoaRuleGroup, Person } from '@/api/generated/types.gen'
import { EditOnly } from '@/components/admin/read-only'
import { useEditable } from '@/components/admin/read-only-context'
import { useVersionProblems } from '@/components/admin/version-problems'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field, FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioField } from '@/components/ui/radio-field'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { cn } from '@/lib/utils'
import { CLASSIFICATION, describeCondition } from './builder/condition-words'
import { ConditionEditor } from './builder/ConditionEditor'
import { dm, dmv } from './doa-messages'
import { useDoaNames, type DoaNames } from './doa-names'

const MEMO = 'memo'
/** What a rule's condition starts as: the lowest level, or more. */
const FIRST_CONDITION = `item.${CLASSIFICATION} >= 0`

/** Who holds each position: from the version (E07-b), or nothing known (`known` false, without `directory.read`). */
export interface DoaHolders {
  byPosition: Readonly<Record<string, Person>>
  /** The positions the saved version names: one of them with no holder is vacant. */
  saved: ReadonlySet<string>
  known: boolean
}

export function DoaRulesEditor({
  rules,
  positions,
  holders,
  onChange,
}: {
  rules: DoaRule[]
  positions: Record<string, string>
  holders: DoaHolders
  /** Changes the rules; read-only without it, or while the shell says the version cannot change. */
  onChange?: (rules: DoaRule[]) => void
}) {
  const intl = useIntl()
  const editable = useEditable() && onChange !== undefined
  const [titles, setTitles] = useState(positions)
  const names = useDoaNames(titles)
  const [open, setOpen] = useState<number | undefined>(editable && rules.length > 0 ? 0 : undefined)
  const problems = useVersionProblems()
  /** A rule with a problem from the checks or the server: its card is red, open or closed. */
  const flawed = (index: number) => Object.keys(problems).some((field) => field.startsWith(`rules/${String(index)}/`))

  const change = (next: DoaRule[]) => {
    onChange?.(next)
  }
  const move = (index: number, by: number) => {
    const next = [...rules]
    const [rule] = next.splice(index, 1)
    if (!rule) return
    next.splice(index + by, 0, rule)
    change(next)
    if (open === index) setOpen(index + by)
    else if (open === index + by) setOpen(index)
  }
  const remove = (index: number) => {
    change(rules.filter((_, i) => i !== index))
    if (open === index) setOpen(undefined)
    else if (open !== undefined && open > index) setOpen(open - 1)
  }

  return (
    <div className="flex flex-col gap-3">
      {rules.length === 0 ? <p className="text-sm text-muted-foreground">{intl.formatMessage(dm.noRules)}</p> : null}
      <ol className="flex flex-col gap-2.5">
        {rules.map((rule, index) => {
          const isOpen = editable && open === index
          const ruleLabel = intl.formatMessage(dmv.rule, { number: index + 1 })
          const headingId = `doa-rule-${String(index)}`
          return (
            <li
              key={index}
              className={cn(
                'flex flex-col gap-3 rounded-lg border p-3.5 sm:px-4',
                isOpen ? 'border-border-strong bg-card' : 'bg-muted/40',
                flawed(index) && 'border-destructive',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h3 id={headingId} className="min-w-0 flex-1 text-sm font-semibold" dir="auto">
                  {rule.name ? intl.formatMessage(dmv.ruleTitle, { number: index + 1, name: rule.name }) : ruleLabel}
                </h3>
                <EditOnly>
                  {onChange ? (
                    <span className="flex items-center gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={index === 0}
                        aria-label={intl.formatMessage(dmv.moveUp, { rule: ruleLabel })}
                        onClick={() => {
                          move(index, -1)
                        }}
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={index === rules.length - 1}
                        aria-label={intl.formatMessage(dmv.moveDown, { rule: ruleLabel })}
                        onClick={() => {
                          move(index, 1)
                        }}
                      >
                        <ArrowDown aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={intl.formatMessage(dmv.removeRule, { rule: ruleLabel })}
                        onClick={() => {
                          remove(index)
                        }}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-expanded={isOpen}
                        aria-label={intl.formatMessage(isOpen ? dmv.doneWithRule : dmv.changeRule, { rule: ruleLabel })}
                        onClick={() => {
                          setOpen(isOpen ? undefined : index)
                        }}
                      >
                        {intl.formatMessage(isOpen ? dm.doneEditing : dm.change)}
                      </Button>
                    </span>
                  ) : null}
                </EditOnly>
              </div>
              {isOpen ? (
                <RuleForm
                  at={`rules/${String(index)}`}
                  rule={rule}
                  names={names}
                  holders={holders}
                  onChange={(r) => {
                    change(rules.map((x, i) => (i === index ? r : x)))
                  }}
                  onTitle={(id, title) => {
                    setTitles((t) => ({ ...t, [id]: title }))
                  }}
                />
              ) : (
                <RuleSummary rule={rule} names={names} holders={holders} />
              )}
            </li>
          )
        })}
      </ol>
      <EditOnly>
        {onChange ? (
          <div>
            <Button
              variant="outline"
              onClick={() => {
                change([
                  ...rules,
                  { name: '', subjectType: MEMO, includeSubtree: true, groups: [{ needed: 1, of: [] }] },
                ])
                setOpen(rules.length)
              }}
            >
              {intl.formatMessage(dm.addRule)}
            </Button>
          </div>
        ) : null}
      </EditOnly>
    </div>
  )
}

/** The member's name in the rule: a position's title, or a role "in the initiator's unit or above". */
function memberLabel(intl: IntlShape, names: DoaNames, m: DoaMember): string {
  const name = names.member(m)
  return m.kind === 'role' ? intl.formatMessage(dmv.roleIn, { role: name }) : name
}

/** Who holds a position member today; nothing for a role, or when the viewer may not read the directory. */
function holderOf(intl: IntlShape, holders: DoaHolders, m: DoaMember): string | undefined {
  if (m.kind !== 'position' || !m.positionId || !holders.known) return undefined
  const holder = holders.byPosition[m.positionId]
  if (holder) return holder.name
  return holders.saved.has(m.positionId) ? intl.formatMessage(dm.vacant) : undefined
}

function MemberChip({ label, holder, action }: { label: string; holder?: string | undefined; action?: ReactNode }) {
  return (
    <li className="flex min-h-6.5 items-center gap-1.5 rounded-md border bg-background px-2 text-sm">
      <span dir="auto">{label}</span>
      {holder ? (
        <span className="text-muted-foreground" dir="auto">
          {holder}
        </span>
      ) : null}
      {action}
    </li>
  )
}

function GroupsSummary({ groups, names, holders }: { groups: DoaRuleGroup[]; names: DoaNames; holders: DoaHolders }) {
  const intl = useIntl()
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{intl.formatMessage(dm.groups)}</span>
      <ol className="flex flex-col gap-1.5">
        {groups.map((g, i) => (
          <li key={i} className="flex flex-col gap-1.5 rounded-md border bg-card px-2.5 py-2">
            <span className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">{intl.formatMessage(dmv.group, { number: i + 1 })}</span>
              <span className="text-xs text-muted-foreground">
                {intl.formatMessage(dmv.approvals, { needed: g.needed ?? 1 })}
              </span>
            </span>
            {(g.of ?? []).length === 0 ? (
              <span className="text-xs text-muted-foreground">{intl.formatMessage(dm.noMembers)}</span>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {(g.of ?? []).map((m, j) => (
                  <MemberChip key={j} label={memberLabel(intl, names, m)} holder={holderOf(intl, holders, m)} />
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** A closed rule: what it applies to, then its groups. */
function RuleSummary({ rule, names, holders }: { rule: DoaRule; names: DoaNames; holders: DoaHolders }) {
  const intl = useIntl()
  const inWords = rule.condition ? describeCondition(intl, names.conditions, rule.condition) : undefined
  const typeName = names.types.find((t) => t.id === rule.memoTypeId)?.name ?? rule.memoTypeId
  const unitName = names.units.find((u) => u.id === rule.unitId)?.name ?? rule.unitId
  return (
    <>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">{intl.formatMessage(dm.memoType)}</dt>
        <dd dir="auto">{typeName ?? intl.formatMessage(dm.anyMemoType)}</dd>
        <dt className="text-muted-foreground">{intl.formatMessage(dm.unit)}</dt>
        <dd dir="auto">
          {unitName && rule.includeSubtree
            ? intl.formatMessage(dmv.unitSubtree, { unit: unitName })
            : (unitName ?? intl.formatMessage(dm.anyUnit))}
        </dd>
        <dt className="text-muted-foreground">{intl.formatMessage(dm.condition)}</dt>
        <dd>
          {!rule.condition ? (
            intl.formatMessage(dm.everyMemo)
          ) : inWords ? (
            <bdi>{inWords}</bdi>
          ) : (
            <code dir="ltr" className="font-mono text-xs">
              {rule.condition}
            </code>
          )}
        </dd>
      </dl>
      <GroupsSummary groups={rule.groups ?? []} names={names} holders={holders} />
    </>
  )
}

/** An open rule in a draft: its name and scope, and its groups with their members. */
function RuleForm({
  at,
  rule,
  names,
  holders,
  onChange,
  onTitle,
}: {
  /** The rule's field names' start (`rules/2`), for its problems. */
  at: string
  rule: DoaRule
  names: DoaNames
  holders: DoaHolders
  onChange: (rule: DoaRule) => void
  onTitle: (id: string, title: string) => void
}) {
  const intl = useIntl()
  const problems = useVersionProblems()
  const groups = rule.groups ?? []
  const setGroup = (index: number, group: DoaRuleGroup) => {
    onChange({ ...rule, groups: groups.map((g, i) => (i === index ? group : g)) })
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={intl.formatMessage(dm.ruleName)} required error={problems[`${at}/name`]}>
          {(p) => (
            <Input
              {...p}
              value={rule.name ?? ''}
              onChange={(e) => {
                onChange({ ...rule, name: e.target.value })
              }}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(dm.memoType)}>
          {(p) => (
            // The organisation's memo types, a growing list: a Combobox (redesign E02 T6b, design §5).
            <ComboboxSelect
              {...p}
              value={rule.memoTypeId ?? ''}
              onValueChange={(next) => {
                onChange({ ...rule, memoTypeId: next === '' ? null : next })
              }}
              options={[
                { value: '', label: intl.formatMessage(dm.anyMemoType) },
                ...names.types.map((t) => ({ value: t.id, label: t.name })),
              ]}
              searchLabel={intl.formatMessage(dm.searchMemoTypes)}
              emptyText={intl.formatMessage(dm.noMemoTypes)}
            />
          )}
        </Field>
        <Field label={intl.formatMessage(dm.unit)}>
          {(p) => (
            <ComboboxSelect
              {...p}
              value={rule.unitId ?? ''}
              onValueChange={(next) => {
                onChange({ ...rule, unitId: next === '' ? null : next })
              }}
              options={[
                { value: '', label: intl.formatMessage(dm.anyUnit) },
                ...names.units.map((u) => ({ value: u.id, label: u.name })),
              ]}
              searchLabel={intl.formatMessage(dm.searchUnits)}
              emptyText={intl.formatMessage(dm.noUnits)}
            />
          )}
        </Field>
        {rule.unitId ? (
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Checkbox
              checked={rule.includeSubtree ?? true}
              onCheckedChange={(checked) => {
                onChange({ ...rule, includeSubtree: checked })
              }}
            />
            {intl.formatMessage(dm.subtree)}
          </label>
        ) : null}
      </div>
      <RuleCondition
        condition={rule.condition ?? ''}
        error={problems[`${at}/condition`]}
        onChange={(condition) => {
          onChange({ ...rule, condition: condition || null })
        }}
      />
      <h4 className="text-sm font-medium">{intl.formatMessage(dm.groups)}</h4>
      <ol className="flex flex-col gap-2.5">
        {groups.map((group, index) => (
          <li key={index} className="rounded-md border border-dashed p-3">
            <GroupEditor
              at={`${at}/groups/${String(index)}`}
              index={index}
              group={group}
              names={names}
              holders={holders}
              onChange={(g) => {
                setGroup(index, g)
              }}
              onRemove={
                groups.length > 1
                  ? () => {
                      onChange({ ...rule, groups: groups.filter((_, i) => i !== index) })
                    }
                  : undefined
              }
              onTitle={onTitle}
            />
          </li>
        ))}
      </ol>
      <div>
        <Button
          variant="outline"
          onClick={() => {
            onChange({ ...rule, groups: [...groups, { needed: 1, of: [] }] })
          }}
        >
          {intl.formatMessage(dm.addGroup)}
        </Button>
      </div>
    </div>
  )
}

/**
 * Which memos an open rule is for: every one, or those that meet a condition, built from rows as in the workflow
 * builder (feature updates, item 20). Ticking it starts with the lowest classification level, which every memo meets.
 */
function RuleCondition({
  condition,
  error,
  onChange,
}: {
  condition: string
  error: string | undefined
  onChange: (condition: string) => void
}) {
  const intl = useIntl()
  const id = useId()
  return (
    <div data-slot="field" data-invalid={error ? '' : undefined} className="flex flex-col gap-2">
      <label className="flex min-h-6 items-center gap-2 text-sm">
        <Checkbox
          checked={condition !== ''}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onCheckedChange={(checked) => {
            onChange(checked ? FIRST_CONDITION : '')
          }}
        />
        {intl.formatMessage(dm.onlySome)}
      </label>
      {condition === '' ? null : <ConditionEditor text={condition} onChange={onChange} />}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  )
}

function GroupEditor({
  at,
  index,
  group,
  names,
  holders,
  onChange,
  onRemove,
  onTitle,
}: {
  /** The group's field names' start (`rules/2/groups/0`), for its problems. */
  at: string
  index: number
  group: DoaRuleGroup
  names: DoaNames
  holders: DoaHolders
  onChange: (group: DoaRuleGroup) => void
  onRemove?: (() => void) | undefined
  onTitle: (id: string, title: string) => void
}) {
  const intl = useIntl()
  const ids = useId()
  const [kind, setKind] = useState<'position' | 'role'>('position')
  const [picked, setPicked] = useState<Picked>()
  const [role, setRole] = useState('')
  const members = group.of ?? []
  const problems = useVersionProblems()
  const neededError = problems[`${at}/needed`]
  const membersError = problems[`${at}/of`]
  const membersErrorId = membersError ? `${ids}-members-error` : undefined

  const add = () => {
    const member: DoaMember | undefined =
      kind === 'position'
        ? picked && { kind: 'position', positionId: picked.id }
        : role
          ? { kind: 'role', roleId: role, unit: 'initiator' }
          : undefined
    if (!member) return
    if (members.some((m) => m.kind === member.kind && m.positionId === member.positionId && m.roleId === member.roleId))
      return
    if (picked && kind === 'position') onTitle(picked.id, picked.label)
    onChange({ ...group, of: [...members, member] })
    setPicked(undefined)
    setRole('')
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <span className="flex-1 text-sm font-medium">{intl.formatMessage(dmv.group, { number: index + 1 })}</span>
        <Field label={intl.formatMessage(dm.needed)} required error={neededError}>
          {(p) => (
            <Input
              {...p}
              type="number"
              inputMode="numeric"
              className="w-24"
              value={group.needed === undefined ? '' : String(group.needed)}
              onChange={(e) => {
                // Kept as typed (owner feedback 2026-12-19); the rules' check says what is wrong with it.
                const text = e.target.value.trim()
                const needed = text === '' ? Number.NaN : Number(text)
                onChange({ ...group, needed: Number.isNaN(needed) ? undefined : needed })
              }}
            />
          )}
        </Field>
        {onRemove ? (
          <Button variant="ghost" size="icon" aria-label={intl.formatMessage(dm.removeGroup)} onClick={onRemove}>
            <Trash2 aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {/* The members and the row that adds one: the group's "no members" problem is under it, and focus goes to the picker. */}
      <div data-slot="field" data-invalid={membersError ? '' : undefined} className="flex flex-col gap-2">
        {members.length === 0 ? (
          <p className="text-xs text-muted-foreground">{intl.formatMessage(dm.noMembers)}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {members.map((m, i) => {
              const label = memberLabel(intl, names, m)
              return (
                <MemberChip
                  key={i}
                  label={label}
                  holder={holderOf(intl, holders, m)}
                  action={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={intl.formatMessage(dmv.removeMember, { name: label })}
                      onClick={() => {
                        onChange({ ...group, of: members.filter((_, j) => j !== i) })
                      }}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  }
                />
              )
            })}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <RadioField<'position' | 'role'>
            label={intl.formatMessage(dm.memberKind)}
            value={kind}
            onValueChange={setKind}
            options={[
              { value: 'position', label: intl.formatMessage(dm.position) },
              { value: 'role', label: intl.formatMessage(dm.role) },
            ]}
            inline
            className="pb-2"
          />
          {kind === 'position' ? (
            <div className="flex min-w-56 flex-1 flex-col gap-1.5">
              <label htmlFor={`${ids}-position`} className="text-sm font-medium">
                {intl.formatMessage(dm.position)}
              </label>
              <PeoplePicker
                id={`${ids}-position`}
                kind="position"
                value={picked}
                onChange={setPicked}
                {...(membersError ? { invalid: true } : {})}
                {...(membersErrorId ? { describedBy: membersErrorId } : {})}
              />
            </div>
          ) : (
            <Field
              label={intl.formatMessage(dm.role)}
              hint={intl.formatMessage(dm.roleHint)}
              className="min-w-56 flex-1"
            >
              {(p) => (
                <ComboboxSelect
                  {...p}
                  {...(membersError
                    ? {
                        'aria-invalid': true,
                        'aria-describedby': [p['aria-describedby'], membersErrorId].filter(Boolean).join(' '),
                      }
                    : {})}
                  value={role || null}
                  onValueChange={(next) => {
                    setRole(next ?? '')
                  }}
                  options={names.roles.map((r) => ({ value: r.id, label: r.name }))}
                  searchLabel={intl.formatMessage(dm.searchRoles)}
                  emptyText={intl.formatMessage(dm.noRoles)}
                />
              )}
            </Field>
          )}
          <Button variant="outline" disabled={kind === 'position' ? !picked : !role} onClick={add}>
            {intl.formatMessage(dm.addMember)}
          </Button>
        </div>
        <FieldError id={membersErrorId}>{membersError}</FieldError>
      </div>
    </div>
  )
}
