import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getMemoTypeTemplateOptions,
  getMemoTypeTemplateQueryKey,
  getMemoTypeVersionOptions,
  getMemoTypeVersionQueryKey,
  listAllMemoTypesOptions,
  listAllMemoTypesQueryKey,
  listClassificationLevelsOptions,
  listMemoTypeDefinitionsOptions,
  listMemoTypeVersionsOptions,
  listMemoTypeVersionsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  approveMemoTypeVersion,
  createMemoTypeDraft,
  replaceMemoTypeDraft,
  sendBackMemoTypeVersion,
  submitMemoTypeVersion,
} from '@/api/generated/sdk.gen'
import type { MemoType, MemoTypeVersionResponse } from '@/api/generated/types.gen'
import { TabCount } from '@/components/admin/AdminList'
import { useAdminTabsLook } from '@/components/admin/admin-list-utils'
import { VersionedEditor } from '@/components/admin/VersionedEditor'
import { PageHeader } from '@/components/page/PageHeader'
import { ErrorState, LoadingState, MissingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { useSession } from '@/features/auth/session'
import { addedFields, againstVersion, typeChanges } from './changes'
import { ChangesTab } from './ChangesTab'
import { typeProblems } from './checks'
import { numberingLabels, settingLabels } from './labels'
import { FormTab } from './FormTab'
import { tm, tmv } from './messages'
import { NumberingTab } from './NumberingTab'
import { SettingsTab } from './SettingsTab'
import { SwitchOffDialog, SwitchRefusal } from './SwitchOffDialog'
import { useSwitchOn } from './switching'
import { same, settingsOf, type TypeSettings } from './settings'

/** Between a tab's name and its count, so the accessible name reads "Changes 3". */
const SPACE = ' '

/**
 * `/admin/memo-types/$typeId` (design E01 §10 flow A2, ADR-0043; redesign E07 T5, design §4.3): one memo type on the
 * versioned-editor shell. The header names the type and whether it is in use (Switch off asks first); the shell gives
 * the version picker, the state's line, the read-only note and the bar (Save and Submit for review on a draft, Send
 * back and Approve and publish in review, New draft once published). The tabs are Settings, Form (fields and the
 * template), Numbering and Changes, the last with its count. The version shown is in the address.
 */
export function MemoTypePage({ typeId, version }: { typeId: string; version?: number }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const access = useMyAccess()
  const session = useSession()
  const types = useQuery(listAllMemoTypesOptions())
  const versions = useQuery(listMemoTypeVersionsOptions({ path: { typeId } }))
  const [switchingOff, setSwitchingOff] = useState<MemoType>()
  const { switchOn, refusal } = useSwitchOn()
  const type = types.data?.find((t) => t.id === typeId)
  const list = versions.data ?? []
  const selected = version ?? list[0]?.number
  const manage = holds(access.data, PERMISSION.memoTypesManage)

  if (types.isPending || versions.isPending) return <LoadingState />
  const missing = {
    title: intl.formatMessage(tm.notFound),
    actions: <Button render={<Link to="/admin/memo-types" />}>{intl.formatMessage(tm.goToTypes)}</Button>,
  }
  if (types.isError || versions.isError) {
    return pageStateFor(types.error ?? versions.error, {
      onRetry: () => void Promise.all([types.refetch(), versions.refetch()]),
      missing,
    })
  }
  // A type not in the organisation's list reads as one that is not there (E10 T2).
  if (!type) return <MissingState {...missing} />

  const open = (number: number) =>
    navigate({ to: '/admin/memo-types/$typeId', params: { typeId }, search: { version: number } })

  return (
    <section aria-labelledby="memo-type-title" className="flex flex-col gap-4">
      <PageHeader
        title={
          <span id="memo-type-title">
            {type.name} <code className="font-mono text-base font-normal text-muted-foreground">{type.code}</code>
          </span>
        }
        description={
          <Badge tone={type.active ? 'ok' : 'neutral'}>
            {intl.formatMessage(type.active ? tm.active : tm.inactive)}
          </Badge>
        }
        actions={
          manage ? (
            <Button
              variant="outline"
              onClick={() => {
                if (type.active) setSwitchingOff(type)
                else void switchOn(type)
              }}
            >
              {intl.formatMessage(type.active ? tm.switchOff : tm.switchOn)}
            </Button>
          ) : undefined
        }
      />
      <SwitchRefusal text={refusal} />
      {selected != null ? (
        <MemoTypeEditor
          key={selected}
          typeId={typeId}
          number={selected}
          versions={list}
          manage={manage}
          approve={holds(access.data, PERMISSION.memoTypesApprove)}
          me={session.data?.user?.id}
          onSelect={(number) => void open(number)}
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

/** The version shown, on the shell: its settings while being edited, the comparison, and the actions. */
function MemoTypeEditor({
  typeId,
  number,
  versions,
  manage,
  approve,
  me,
  onSelect,
}: {
  typeId: string
  number: number
  versions: MemoTypeVersionResponse[]
  manage: boolean
  approve: boolean
  me: string | undefined
  onSelect: (number: number) => void
}) {
  const intl = useIntl()
  const look = useAdminTabsLook()
  const queryClient = useQueryClient()
  const path = { path: { typeId, number: String(number) } }
  const against = againstVersion(versions, number)
  const againstPath = { path: { typeId, number: String(against ?? 0) } }
  const version = useQuery(getMemoTypeVersionOptions(path))
  const template = useQuery(getMemoTypeTemplateOptions(path))
  const previousTemplate = useQuery({ ...getMemoTypeTemplateOptions(againstPath), enabled: against !== undefined })
  const levels = useQuery(listClassificationLevelsOptions())
  const definitions = useQuery(listMemoTypeDefinitionsOptions())
  const [edited, setEdited] = useState<TypeSettings>()
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [tab, setTab] = useState<string>()

  if (version.isPending) return <LoadingState />
  if (version.isError) return <ErrorState error={version.error} onRetry={() => void version.refetch()} />
  const v = version.data
  const base = settingsOf(v)
  const settings = edited ?? base
  const dirty = edited !== undefined && !same(edited, base)
  const change = (next: Partial<TypeSettings>) => {
    setEdited({ ...settings, ...next })
  }

  // The comparison (design §3.5): with the published version, or the one before.
  // Every version comes with the list, so the one compared with is at hand.
  const previous = versions.find((x) => x.number === against)
  const before = previous ? settingsOf(previous) : undefined
  const templates =
    template.data && previousTemplate.data
      ? { before: previousTemplate.data.template ?? null, after: template.data.template ?? null }
      : undefined
  const changes = before ? typeChanges(before, settings, templates) : undefined
  const names = { ...previous?.allowedNames, ...v.allowedNames, ...picked }
  const publishedKeys = new Set(versions.find((x) => x.state === 'PUBLISHED')?.fields.map((f) => f.key))
  const shownTab = tab ?? (v.state === 'IN_REVIEW' ? 'changes' : 'settings')

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getMemoTypeVersionQueryKey(path) }),
      queryClient.invalidateQueries({ queryKey: getMemoTypeTemplateQueryKey(path) }),
      queryClient.invalidateQueries({ queryKey: listMemoTypeVersionsQueryKey({ path: { typeId } }) }),
      queryClient.invalidateQueries({ queryKey: listAllMemoTypesQueryKey() }),
    ])
  const ifMatch = { 'If-Match': `"${String(v.revision)}"` }

  /** A problem's field ("numbering/series", "fields/2/key") in the words of its label. */
  const fieldLabel = (field: string): string | undefined => {
    const [top, sub] = field.split('/')
    if (top === 'numbering' && sub && sub in numberingLabels) {
      return intl.formatMessage(numberingLabels[sub as keyof typeof numberingLabels])
    }
    if (top === 'fields' && sub !== undefined) {
      const f = settings.fields[Number(sub)]
      return f ? intl.formatMessage(tmv.field, { label: f.label }) : undefined
    }
    return top && top in settingLabels
      ? intl.formatMessage(settingLabels[top as keyof typeof settingLabels])
      : undefined
  }

  const count = changes?.length ?? 0
  return (
    <VersionedEditor
      versions={versions}
      version={v}
      onSelect={onSelect}
      canManage={manage}
      canApprove={approve}
      me={me}
      dirty={dirty}
      onSave={async () => {
        const saved = await replaceMemoTypeDraft({ ...path, headers: ifMatch, body: settings, throwOnError: true })
        queryClient.setQueryData(getMemoTypeVersionQueryKey(path), saved.data)
      }}
      onSubmit={() => submitMemoTypeVersion({ ...path, headers: ifMatch, throwOnError: true })}
      onApprove={(remark) => approveMemoTypeVersion({ ...path, body: remark ? { remark } : {}, throwOnError: true })}
      onSendBack={(remark) => sendBackMemoTypeVersion({ ...path, body: { remark }, throwOnError: true })}
      onNewDraft={async () => {
        const created = await createMemoTypeDraft({ path: { typeId }, throwOnError: true })
        await queryClient.invalidateQueries({ queryKey: listMemoTypeVersionsQueryKey({ path: { typeId } }) })
        onSelect(created.data.number)
      }}
      onChanged={refresh}
      onReset={() => {
        setEdited(undefined)
      }}
      reasons={{
        TEMPLATE_NOT_PREVIEWED: intl.formatMessage(tm.TEMPLATE_NOT_PREVIEWED),
        TEMPLATE_PROBLEMS: intl.formatMessage(tm.TEMPLATE_PROBLEMS),
      }}
      fieldLabel={fieldLabel}
      check={() => typeProblems(intl, settings)}
    >
      <Tabs
        value={shownTab}
        onValueChange={(next) => {
          setTab(String(next))
        }}
      >
        <TabsList look={look} aria-label={intl.formatMessage(tm.tabs)} activateOnFocus={false}>
          <TabsTrigger value="settings">{intl.formatMessage(tm.tabSettings)}</TabsTrigger>
          <TabsTrigger value="form">{intl.formatMessage(tm.tabForm)}</TabsTrigger>
          <TabsTrigger value="numbering">{intl.formatMessage(tm.tabNumbering)}</TabsTrigger>
          <TabsTrigger value="changes">
            {intl.formatMessage(tm.tabChanges)}
            {count > 0 ? (
              <>
                {SPACE}
                <TabCount count={count} />
              </>
            ) : null}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="settings" className="pt-1">
          <SettingsTab
            settings={settings}
            onChange={change}
            levels={levels.data ?? []}
            definitions={definitions.data ?? []}
            names={names}
            onNames={(next) => {
              setPicked((p) => ({ ...p, ...next }))
            }}
          />
        </TabsContent>
        <TabsContent value="form" className="pt-1">
          <FormTab
            typeId={typeId}
            number={v.number}
            revision={v.revision}
            fields={settings.fields}
            onChange={(fields) => {
              change({ fields })
            }}
            added={addedFields(before, settings)}
            published={publishedKeys}
          />
        </TabsContent>
        <TabsContent value="numbering" className="pt-1">
          <NumberingTab
            numbering={settings.numbering}
            code={settings.code}
            onChange={(numbering) => {
              change({ numbering })
            }}
          />
        </TabsContent>
        <TabsContent value="changes" className="pt-1">
          <ChangesTab
            number={v.number}
            against={against}
            changes={changes}
            before={before}
            after={settings}
            names={{ levels: levels.data ?? [], definitions: definitions.data ?? [], names }}
          />
        </TabsContent>
      </Tabs>
    </VersionedEditor>
  )
}
