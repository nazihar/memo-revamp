import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import { listRolesOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { DefinitionChoice, MemoField, NumberPart, TemplateFileView } from '@/api/generated/types.gen'
import { ChangesTable, type VersionChange } from '@/components/admin/ChangesTable'
import { LoadingState } from '@/components/page/States'
import type { NumberingKey, SettingKey, TypeChange } from './changes'
import { tm, tmv } from './messages'
import {
  countLabels,
  momentLabels,
  monthName,
  numberingLabels,
  PART_LABELS,
  policyLabels,
  resetLabels,
  settingLabels,
} from './labels'
import type { TypeSettings } from './settings'

const SEPARATOR = ' · '
const LIST = ', '

/** What the values name, for putting them into words. */
export interface ChangeNames {
  levels: readonly { id: string; name: string }[]
  definitions: readonly DefinitionChoice[]
  /** People, positions and units by id (both versions' `allowedNames`, and names picked in this draft). */
  names: Readonly<Record<string, string>>
}

function sizeText(intl: IntlShape, bytes: number): string {
  return `${intl.formatNumber(Math.max(1, Math.round(bytes / 1024)))} KB`
}

function templateText(intl: IntlShape, template: TemplateFileView | null): string {
  return template
    ? intl.formatMessage(tmv.templateFile, { name: template.name, size: sizeText(intl, template.sizeBytes) })
    : intl.formatMessage(tm.noTemplate)
}

/** A field in one line: “Label” · Amount · key amount · Required · Workflow rules · BDT, USD · help text. */
function fieldText(intl: IntlShape, field: MemoField): string {
  const rules = field.rules
  const range = [rules.min, rules.max].some((n) => n != null)
    ? `${rules.min == null ? '' : intl.formatNumber(rules.min)}–${rules.max == null ? '' : intl.formatNumber(rules.max)}`
    : undefined
  return [
    `“${field.label}”`,
    intl.formatMessage(tm[field.type]),
    field.key,
    field.required ? intl.formatMessage(tm.fieldRequired) : undefined,
    field.attribute ? intl.formatMessage(tm.tagRules) : undefined,
    field.inbox ? intl.formatMessage(tm.tagInbox) : undefined,
    rules.maxLength == null ? undefined : `${intl.formatMessage(tm.maxLength)} ${intl.formatNumber(rules.maxLength)}`,
    range,
    rules.decimals == null ? undefined : `${intl.formatMessage(tm.decimals)} ${intl.formatNumber(rules.decimals)}`,
    rules.currencies?.length ? rules.currencies.join(LIST) : undefined,
    rules.choices?.length ? rules.choices.map((c) => c.label).join(LIST) : undefined,
    field.help ?? undefined,
  ]
    .filter(Boolean)
    .join(SEPARATOR)
}

function partText(intl: IntlShape, part: NumberPart): string {
  const name = intl.formatMessage(PART_LABELS[part.kind])
  if (part.kind === 'TEXT') return `${name} “${part.text ?? ''}”`
  if (part.kind === 'SEQUENCE' || part.kind === 'YEAR') {
    return intl.formatMessage(tmv.digits, { name, digits: part.digits ?? 4 })
  }
  if (part.kind === 'FINANCIAL_YEAR') {
    return `${name} (${intl.formatMessage(part.style === 'SHORT' ? tm.styleShort : tm.styleLong)})`
  }
  return name
}

function settingText(
  intl: IntlShape,
  key: SettingKey,
  s: TypeSettings,
  names: ChangeNames,
  roleName: (id: string) => string,
): string {
  const name = (id: string) => names.names[id] ?? id
  switch (key) {
    case 'name':
      return s.name
    case 'code':
      return s.code
    case 'defaultClassificationId':
      return s.defaultClassificationId
        ? (names.levels.find((l) => l.id === s.defaultClassificationId)?.name ?? s.defaultClassificationId)
        : intl.formatMessage(tm.lowest)
    case 'definitionKey':
      return names.definitions.find((d) => d.key === s.definitionKey)?.name ?? s.definitionKey
    case 'routePolicy':
      return intl.formatMessage(policyLabels[s.routePolicy])
    case 'allowedApprovers': {
      const all = [
        ...(s.allowedApprovers.people ?? []).map(name),
        ...(s.allowedApprovers.positions ?? []).map(name),
        ...(s.allowedApprovers.roles ?? []).map(roleName),
      ]
      return all.length ? all.join(LIST) : intl.formatMessage(tm.anyone)
    }
    case 'doaCheck':
      return intl.formatMessage(s.doaCheck ? tm.on : tm.off)
    case 'stepUpOnApprove':
      return intl.formatMessage(s.stepUpOnApprove ? tm.on : tm.off)
    case 'raiseScope': {
      const units = s.raiseScope.units ?? []
      if (units.length === 0) return intl.formatMessage(tm.scopeEveryone)
      const list = units
        .map((u) => (u.subtree ? intl.formatMessage(tmv.subtree, { name: name(u.id) }) : name(u.id)))
        .join(LIST)
      return intl.formatMessage(tmv.units, { units: list })
    }
    case 'retention':
      return s.retention
        ? intl.formatMessage(tmv.retention, { count: s.retention.years, from: s.retention.from })
        : intl.formatMessage(tm.retentionNone)
    case 'autoCloseDays':
      return s.autoCloseDays == null
        ? intl.formatMessage(tm.byHand)
        : intl.formatMessage(tmv.days, { count: s.autoCloseDays })
    case 'stepDueDays':
      return s.stepDueDays == null
        ? intl.formatMessage(tm.noLimit)
        : intl.formatMessage(tmv.days, { count: s.stepDueDays })
    case 'signatureRequired':
      return intl.formatMessage(s.signatureRequired ? tm.signatureRequired : tm.signatureOptional)
    case 'attachmentRules': {
      const rules = s.attachmentRules
      if (!rules.required) return intl.formatMessage(tm.notRequired)
      return [intl.formatMessage(tmv.attachmentsAtLeast, { count: rules.min }), rules.note]
        .filter(Boolean)
        .join(SEPARATOR)
    }
  }
}

function numberingText(intl: IntlShape, key: NumberingKey, s: TypeSettings): string {
  const n = s.numbering
  switch (key) {
    case 'parts':
      return n.parts.map((p) => partText(intl, p)).join(SEPARATOR)
    case 'series':
      return n.series
    case 'reset':
      return intl.formatMessage(resetLabels[n.reset])
    case 'fyStartMonth':
      return monthName(intl, n.fyStartMonth)
    case 'countPer':
      return intl.formatMessage(countLabels[n.countPer])
    case 'moment':
      return intl.formatMessage(momentLabels[n.moment])
  }
}

/**
 * The Changes tab (design §3.5 and §4.3; redesign E07 T5): each change in words with its value before (in version
 * [against]) and in this version, on the kit's `ChangesTable`. A field is named by its label in this version (or the
 * last one it had), so a renamed field reads as one change with both labels.
 */
export function ChangesTab({
  number,
  against,
  changes,
  before,
  after,
  names,
}: {
  number: number
  against: number | undefined
  changes: readonly TypeChange[] | undefined
  before: TypeSettings | undefined
  after: TypeSettings
  names: ChangeNames
}) {
  const intl = useIntl()
  const roles = useQuery(listRolesOptions())
  if (against !== undefined && (!before || !changes)) return <LoadingState />
  const roleName = (id: string) => roles.data?.find((r) => r.id === id)?.name ?? id
  const rows: VersionChange[] =
    before && changes
      ? changes.map((c): VersionChange => {
          switch (c.on) {
            case 'setting':
              return {
                id: c.id,
                kind: c.kind,
                what: intl.formatMessage(settingLabels[c.key]),
                before: settingText(intl, c.key, before, names, roleName),
                after: settingText(intl, c.key, after, names, roleName),
              }
            case 'numbering':
              return {
                id: c.id,
                kind: c.kind,
                what: intl.formatMessage(numberingLabels[c.key]),
                before: numberingText(intl, c.key, before),
                after: numberingText(intl, c.key, after),
              }
            case 'field': {
              const label = (c.after ?? c.before)?.label ?? ''
              return {
                id: c.id,
                kind: c.kind,
                what: intl.formatMessage(tmv.field, { label }),
                ...(c.before ? { before: fieldText(intl, c.before) } : {}),
                ...(c.after ? { after: fieldText(intl, c.after) } : {}),
              }
            }
            case 'template':
              return {
                id: c.id,
                kind: c.kind,
                what: intl.formatMessage(tm.template),
                ...(c.before ? { before: templateText(intl, c.before) } : {}),
                ...(c.after ? { after: templateText(intl, c.after) } : {}),
              }
          }
        })
      : []
  const lead: ReactNode =
    against === undefined ? null : (
      <p className="text-sm text-muted-foreground">{intl.formatMessage(tmv.changesLead, { number, against })}</p>
    )
  return (
    <div className="flex flex-col gap-3">
      {lead}
      <ChangesTable changes={rows} against={before ? against : undefined} />
    </div>
  )
}
