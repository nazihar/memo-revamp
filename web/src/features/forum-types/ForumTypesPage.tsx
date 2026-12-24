import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  listForumTypePresetsOptions,
  listForumTypesOptions,
  listForumTypesQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { createForumType } from '@/api/generated/sdk.gen'
import type { ForumTypePresetResponse, ForumTypeResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { AdminList, RowMenu } from '@/components/admin/AdminList'
import { matchesFilter } from '@/components/admin/admin-list-utils'
import { adminKitValues as akv } from '@/components/admin/admin-kit-messages'
import type { DataTableColumn } from '@/components/page/DataTable'
import { PageHeader } from '@/components/page/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { all, atMost, formMessages, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Input } from '@/components/ui/input'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { ft, fti, ftl, ftt, ftv, ftw } from './messages'
import { SwitchOffDialog, SwitchRefusal } from './SwitchOffDialog'
import { useSwitchOn } from './switching'

type Preset = ForumTypePresetResponse['key']
type Tab = 'all' | 'on' | 'off'

/**
 * `/admin/committee-types` (flow J1, ADR-0056; redesign E09 T12, design §4.8): every committee type with its code,
 * the committees using it (redesign E11 T8), its published version, the version open for change or review (in review
 * in amber, with who submitted it) and whether new committees may use it, on the admin list as memo types (Rules §9,
 * E09-D13): All / In use / Switched off with counts, the filter by name or code (in the browser: the list is short),
 * and a ⋯ menu per row (Open; Switch off, asked first, or Switch on). A new type starts as a draft, blank or from a
 * preset; a second administrator publishes it.
 */
export function ForumTypesPage() {
  const intl = useIntl()
  const terms = useTerms()
  const navigate = useNavigate()
  const phone = usePhone()
  const types = useQuery(listForumTypesOptions())
  const access = useMyAccess()
  const manage = holds(access.data, PERMISSION.forumTypesManage)
  const [adding, setAdding] = useState(false)
  const [switchingOff, setSwitchingOff] = useState<ForumTypeResponse>()
  const [tab, setTab] = useState<Tab>('all')
  const [filter, setFilter] = useState('')
  const { switchOn, refusal } = useSwitchOn()

  const all = types.data ?? []
  const rows = all.filter(
    (t) => (tab === 'all' || (tab === 'on') === t.active) && matchesFilter(filter, t.name, t.code),
  )

  const changes = (t: ForumTypeResponse) => {
    const number = t.openVersion
    if (number == null || !t.openState) {
      return <span className="text-muted-foreground">{intl.formatMessage(ft.noChanges)}</span>
    }
    if (t.openState === 'IN_REVIEW') {
      return (
        <span className="font-medium text-status-warn-fg">
          {t.openSubmittedBy
            ? intl.formatMessage(ftv.inReviewBy, { number, name: t.openSubmittedBy.name })
            : intl.formatMessage(ftv.inReview, { number })}
        </span>
      )
    }
    return intl.formatMessage(ftv.draft, { number })
  }

  const columns: DataTableColumn<ForumTypeResponse>[] = [
    {
      id: 'name',
      phone: 'title',
      rowHeader: true,
      header: intl.formatMessage(ft.colName),
      cell: ({ row }) => (
        <Link
          to="/admin/committee-types/$typeId"
          params={{ typeId: row.original.id }}
          className="font-medium underline-offset-4 hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: 'code',
      phone: 'meta',
      header: intl.formatMessage(ft.colCode),
      cell: ({ row }) => <code className="font-mono">{row.original.code}</code>,
    },
    {
      // The active committees using the type, those the viewer is not cleared for included (redesign E11 T8).
      id: 'committees',
      phone: 'meta',
      header: intl.formatMessage(fti.colCommittees, terms),
      cell: ({ row }) =>
        phone
          ? intl.formatMessage(fti.committeesCount, { ...terms, count: row.original.committees })
          : intl.formatNumber(row.original.committees),
    },
    {
      id: 'published',
      phone: 'meta',
      header: intl.formatMessage(ft.colPublished),
      cell: ({ row }) =>
        row.original.publishedVersion != null ? (
          intl.formatMessage(akv.versionNumber, { number: row.original.publishedVersion })
        ) : (
          <span className="text-muted-foreground">{intl.formatMessage(ft.notPublished)}</span>
        ),
    },
    {
      id: 'changes',
      phone: 'meta',
      header: intl.formatMessage(ft.colChanges),
      cell: ({ row }) => changes(row.original),
    },
    {
      id: 'status',
      phone: 'badge',
      header: intl.formatMessage(ft.colStatus),
      cell: ({ row }) => (
        <Badge tone={row.original.active ? 'ok' : 'neutral'}>
          {intl.formatMessage(row.original.active ? ft.active : ft.inactive)}
        </Badge>
      ),
    },
    {
      id: 'actions',
      phone: 'actions',
      header: () => <span className="sr-only">{intl.formatMessage(ftw.colActions)}</span>,
      cell: ({ row }) => {
        const type = row.original
        return (
          <RowMenu
            name={type.name}
            actions={[
              {
                label: intl.formatMessage(ftw.open),
                onSelect: () => {
                  void navigate({ to: '/admin/committee-types/$typeId', params: { typeId: type.id } })
                },
              },
              ...(manage
                ? [
                    type.active
                      ? {
                          label: intl.formatMessage(ft.switchOff),
                          destructive: true,
                          onSelect: () => {
                            setSwitchingOff(type)
                          },
                        }
                      : {
                          label: intl.formatMessage(ft.switchOn),
                          onSelect: () => {
                            void switchOn(type.id)
                          },
                        },
                  ]
                : []),
            ]}
          />
        )
      },
    },
  ]

  const newType = manage ? (
    <Button
      onClick={() => {
        setAdding(true)
      }}
    >
      <Plus aria-hidden="true" />
      {intl.formatMessage(ftt.add, terms)}
    </Button>
  ) : undefined

  return (
    <section aria-labelledby="forum-types-title" className="flex flex-col gap-4">
      <PageHeader
        title={<span id="forum-types-title">{intl.formatMessage(ftt.title, terms)}</span>}
        description={intl.formatMessage(ftt.lead, terms)}
        actions={newType}
      />
      <SwitchRefusal text={refusal} />
      <AdminList
        caption={intl.formatMessage(ftt.caption, terms)}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        state={types.isPending ? 'loading' : types.isError ? 'error' : 'ready'}
        error={{ error: types.error, onRetry: () => void types.refetch() }}
        results={rows.length}
        note={intl.formatMessage(ftw.listNote)}
        tabs={{
          label: intl.formatMessage(ftl.show, terms),
          value: tab,
          onValueChange: (value) => {
            setTab(value as Tab)
          },
          items: [
            { value: 'all', label: intl.formatMessage(ftw.tabAll), count: all.length },
            { value: 'on', label: intl.formatMessage(ftw.tabInUse), count: all.filter((t) => t.active).length },
            { value: 'off', label: intl.formatMessage(ft.inactive), count: all.filter((t) => !t.active).length },
          ],
        }}
        filter={{
          label: intl.formatMessage(ftl.filter, terms),
          placeholder: intl.formatMessage(ftw.filterPlaceholder),
          value: filter,
          onValueChange: setFilter,
        }}
        narrowed={all.length > 0}
        empty={{
          title: intl.formatMessage(ftl.emptyTitle, terms),
          description: intl.formatMessage(ftl.emptyDescription, terms),
          action: newType,
        }}
        noMatch={{ title: intl.formatMessage(ftl.noMatch, terms), description: intl.formatMessage(ftw.noMatchHint) }}
      />
      {adding ? (
        <NewTypeDialog
          onClose={() => {
            setAdding(false)
          }}
        />
      ) : null}
      {switchingOff ? (
        <SwitchOffDialog
          type={switchingOff}
          onClose={() => {
            setSwitchingOff(undefined)
          }}
        />
      ) : null}
    </section>
  )
}

/** A type's name, as long as the server takes it (`ForumTypeChecks.MAX_NAME`). */
const MAX_NAME = 200

/** A type's code as the server takes it (`ForumTypeChecks.CODE`): 1 to 10 capitals, digits or hyphens, not a hyphen first. */
const CODE = /^[A-Z0-9][A-Z0-9-]{0,9}$/

/** "New committee type" (flow J1): name, code and what to start from; opens the type on its draft version 1. */
function NewTypeDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const terms = useTerms()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const presets = useQuery(listForumTypePresetsOptions())
  const form = useAppForm<{ name: string; code: string; preset: Preset | '' }>({
    defaultValues: { name: '', code: '', preset: '' },
  })

  const known: Record<string, string> = {
    'code:FORMAT': intl.formatMessage(ft.codeFormat),
    'code:CODE_TAKEN': intl.formatMessage(formMessages.taken),
  }

  const choices: { value: Preset | ''; label: string }[] = [
    { value: '', label: intl.formatMessage(ft.blank) },
    ...(presets.data ?? []).map((p) => ({
      value: p.key,
      label: p.key in ft ? intl.formatMessage(ft[p.key]) : p.name,
    })),
  ]

  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(ftt.add, terms)}
      submitLabel={intl.formatMessage(ft.create)}
      cancelLabel={intl.formatMessage(ft.cancel)}
      onSubmit={async ({ name, code, preset }) => {
        try {
          const created = await createForumType({
            body: { name: name.trim(), code: code.trim(), ...(preset ? { preset } : {}) },
            throwOnError: true,
          })
          await queryClient.invalidateQueries({ queryKey: listForumTypesQueryKey() })
          await navigate({
            to: '/admin/committee-types/$typeId',
            params: { typeId: created.data.id },
            search: { version: 1 },
          })
          return undefined
        } catch (problem) {
          // The server's field errors under their fields (redesign E02 T6c), anything else in the "Not done" alert.
          const found = isProblem(problem) ? problem.errors : undefined
          if (found?.length) {
            return {
              fields: Object.fromEntries(found.map((e) => [e.field, known[`${e.field}:${e.code ?? ''}`] ?? e.message])),
            }
          }
          return intl.formatMessage(ft.failed)
        }
      }}
      onClose={onClose}
    >
      <form.AppField name="name" validators={{ onDynamic: all(required, atMost(MAX_NAME)) }}>
        {(field) => <field.TextField label={intl.formatMessage(ft.name)} required />}
      </form.AppField>
      <form.AppField
        name="code"
        validators={{
          onDynamic: all(required, ({ value }) =>
            typeof value === 'string' && !CODE.test(value.trim()) ? intl.formatMessage(ft.codeFormat) : undefined,
          ),
        }}
      >
        {(field) => (
          <field.CustomField label={intl.formatMessage(ft.code)} hint={intl.formatMessage(ft.codeHint)} required>
            {(p) => (
              <Input
                {...p}
                dir="ltr"
                className="w-40 uppercase"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  field.handleChange(e.target.value.toUpperCase())
                }}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
      <form.AppField name="preset">
        {(field) => (
          // "Blank" is the option `''`, a choice like the others.
          <field.RadioField
            label={intl.formatMessage(ft.startFrom)}
            hint={intl.formatMessage(ft.startFromHint)}
            listClassName="gap-3 py-1"
            options={choices}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
