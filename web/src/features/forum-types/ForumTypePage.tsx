import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { useIntl } from 'react-intl'
import {
  getForumTypeOptions,
  getForumTypeVersionImpactQueryKey,
  getForumTypeQueryKey,
  getForumTypeVersionOptions,
  getForumTypeVersionQueryKey,
  listClassificationLevelsOptions,
  listForumTypesQueryKey,
  listForumTypeVersionsOptions,
  listForumTypeVersionsQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import {
  approveForumTypeVersion,
  createForumTypeDraft,
  replaceForumTypeDraft,
  sendBackForumTypeVersion,
  submitForumTypeVersion,
} from '@/api/generated/sdk.gen'
import type { ForumTypeVersionResponse } from '@/api/generated/types.gen'
import { TabCount } from '@/components/admin/AdminList'
import { useEditorTabsLook } from '@/components/admin/admin-list-utils'
import { useEditable } from '@/components/admin/read-only-context'
import { VersionedEditor, type VersionedHeader } from '@/components/admin/VersionedEditor'
import { versionEditable } from '@/components/admin/version-model'
import { useVersionProblems } from '@/components/admin/version-problems'
import { RecordHeader } from '@/components/page/RecordHeader'
import { ErrorState, LoadingState, pageStateFor } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PERMISSION, holds, useMyAccess } from '@/features/access/access'
import { useSession } from '@/features/auth/session'
import { TemplateTab } from '@/features/meetings/agenda/TemplateTab'
import { tm } from '@/features/meetings/agenda/template-messages'
import { useTerms } from '@/features/terms/terms'
import { fam } from './actions-messages'
import { ActionsTab } from './ActionsTab'
import { againstVersion, changesBetween } from './changes'
import { ChangesTab } from './ChangesTab'
import { typeProblems } from './checks'
import { fieldLabel } from './field-labels'
import { fvm } from './voting-messages'
import { VotingTab } from './VotingTab'
import { RoomPolicyTab } from './RoomPolicyTab'
import { rpm } from './room-policy-messages'
import { TypeNotes } from './impact'
import { hasImpact, useTypeImpact } from './impact-query'
import { ft, ftt } from './messages'
import { MeetingsTab } from './MeetingsTab'
import { fmm } from './minutes-messages'
import { MinutesTab } from './MinutesTab'
import { OutcomesTab } from './OutcomesTab'
import { PolicyTab } from './PolicyTab'
import { QuorumTab } from './QuorumTab'
import { same, settingsOf, settingsRequest, type TypeSettings } from './settings'
import { SwitchOffDialog, SwitchRefusal } from './SwitchOffDialog'
import { useSwitchOn } from './switching'
import { TermsTab } from './TermsTab'

/** Between a tab's name and its count, so the accessible name reads "Changes 3". */
const SPACE = ' '

/**
 * `/admin/committee-types/$typeId` (flow J2, ADR-0056; redesign E09 T12, design §4.8): one committee type on the
 * versioned-editor shell, as memo types. The page gives the header the type's name, code and whether new committees may
 * use it (Switch off asks first); the shell gives the state's badge, the version picker, the actions (Send back and
 * Approve and publish, through step-up, in review; New draft once published), the sent-back remark, the read-only note,
 * "Fix these before saving:" with each field's tab and, on a draft, the bar with Save and Submit for review. The tabs are Policy, Quorum, Outcomes,
 * Terms, Agenda, Meetings, Minutes, Actions and Changes with its count; a version in review opens on Changes for every
 * viewer. The version shown is in the address (`?version=`, which the administration overview links to).
 */
export function ForumTypePage({ typeId, version }: { typeId: string; version?: number }) {
  const intl = useIntl()
  const terms = useTerms()
  const navigate = useNavigate()
  const access = useMyAccess()
  const session = useSession()
  const type = useQuery(getForumTypeOptions({ path: { typeId } }))
  const versions = useQuery(listForumTypeVersionsOptions({ path: { typeId } }))
  const [switchingOff, setSwitchingOff] = useState(false)
  const { switchOn, refusal } = useSwitchOn()
  const list = versions.data ?? []
  const selected = version ?? list[0]?.number
  const manage = holds(access.data, PERMISSION.forumTypesManage)

  if (type.isPending || versions.isPending) return <LoadingState />
  if (type.isError || versions.isError) {
    return pageStateFor(type.error ?? versions.error, {
      onRetry: () => void Promise.all([type.refetch(), versions.refetch()]),
      missing: {
        title: intl.formatMessage(ftt.notFound, terms),
        actions: (
          <Button render={<Link to="/admin/committee-types" />}>{intl.formatMessage(ftt.goToTypes, terms)}</Button>
        ),
      },
    })
  }
  const t = type.data

  const open = (number: number) =>
    navigate({ to: '/admin/committee-types/$typeId', params: { typeId }, search: { version: number } })

  const header: VersionedHeader = {
    titleId: 'forum-type-title',
    title: t.name,
    facts: [
      t.code,
      intl.formatMessage(t.active ? ft.active : ft.inactive),
      t.active ? undefined : intl.formatMessage(ftt.switchedOffHint, terms),
    ],
    actions: manage ? (
      <Button
        variant="outline"
        onClick={() => {
          if (t.active) setSwitchingOff(true)
          else void switchOn(typeId)
        }}
      >
        {intl.formatMessage(t.active ? ft.switchOff : ft.switchOn)}
      </Button>
    ) : undefined,
  }

  return (
    <section aria-labelledby="forum-type-title" className="flex flex-col gap-4">
      <SwitchRefusal text={refusal} />
      {selected != null ? (
        <ForumTypeEditor
          key={selected}
          typeId={typeId}
          number={selected}
          versions={list}
          manage={manage}
          approve={holds(access.data, PERMISSION.forumTypesApprove)}
          me={session.data?.user?.id}
          onSelect={(number) => void open(number)}
          header={header}
        />
      ) : (
        <RecordHeader {...header} />
      )}
      {switchingOff ? (
        <SwitchOffDialog
          type={t}
          onClose={() => {
            setSwitchingOff(false)
          }}
        />
      ) : null}
    </section>
  )
}

/** The version shown, on the shell: its policy while being edited, the comparison, and the actions. */
function ForumTypeEditor({
  typeId,
  number,
  versions,
  manage,
  approve,
  me,
  onSelect,
  header,
}: {
  typeId: string
  number: number
  versions: ForumTypeVersionResponse[]
  manage: boolean
  approve: boolean
  me: string | undefined
  onSelect: (number: number) => void
  header: VersionedHeader
}) {
  const intl = useIntl()
  const terms = useTerms()
  const queryClient = useQueryClient()
  const path = { path: { typeId, number: String(number) } }
  const version = useQuery(getForumTypeVersionOptions(path))
  const levels = useQuery(listClassificationLevelsOptions())
  const [edited, setEdited] = useState<TypeSettings>()
  const [tab, setTab] = useState<string>()
  const impactHeading = useRef<HTMLHeadingElement>(null)
  const impact = useTypeImpact(typeId, number, version.data?.state ?? '')

  if (version.isPending || version.isError) {
    return (
      <>
        <RecordHeader {...header} actions={undefined} />
        {version.isError ? (
          <ErrorState error={version.error} onRetry={() => void version.refetch()} />
        ) : (
          <LoadingState />
        )}
      </>
    )
  }
  const v = version.data
  const base = settingsOf(v)
  const settings = edited ?? base
  const dirty = edited !== undefined && !same(edited, base)
  const editable = versionEditable(v.state, manage)

  // The comparison (design §3.5): with the published version, or the one before. Every version comes with the list.
  const against = againstVersion(versions, v.number)
  const previous = versions.find((x) => x.number === against)
  const levelName = (id: string | null) =>
    id ? (levels.data?.find((l) => l.id === id)?.name ?? id) : intl.formatMessage(ft.lowest)
  const changes = previous ? changesBetween(intl, terms, settingsOf(previous), settings, levelName) : []

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getForumTypeVersionQueryKey(path) }),
      queryClient.invalidateQueries({ queryKey: getForumTypeQueryKey({ path: { typeId } }) }),
      queryClient.invalidateQueries({ queryKey: listForumTypeVersionsQueryKey({ path: { typeId } }) }),
      queryClient.invalidateQueries({ queryKey: listForumTypesQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getForumTypeVersionImpactQueryKey(path) }),
    ])
  const ifMatch = { 'If-Match': `"${String(v.revision)}"` }

  return (
    <VersionedEditor
      header={header}
      versions={versions}
      version={v}
      onSelect={onSelect}
      canManage={manage}
      canApprove={approve}
      me={me}
      notes={
        <TypeNotes
          typeId={typeId}
          open={hasImpact(v.state)}
          impact={impact.data}
          onSeeImpact={() => {
            // The Changes tab opens with Who this affects; the focus moves to its heading.
            flushSync(() => {
              setTab('changes')
            })
            impactHeading.current?.focus()
          }}
        />
      }
      dirty={dirty}
      onSave={async () => {
        const saved = await replaceForumTypeDraft({
          ...path,
          headers: ifMatch,
          body: settingsRequest(settings),
          throwOnError: true,
        })
        queryClient.setQueryData(getForumTypeVersionQueryKey(path), saved.data)
        await queryClient.invalidateQueries({ queryKey: getForumTypeVersionImpactQueryKey(path) })
      }}
      onSubmit={() => submitForumTypeVersion({ ...path, headers: ifMatch, throwOnError: true })}
      onApprove={(remark) => approveForumTypeVersion({ ...path, body: remark ? { remark } : {}, throwOnError: true })}
      onSendBack={(remark) => sendBackForumTypeVersion({ ...path, body: { remark }, throwOnError: true })}
      onNewDraft={async () => {
        const created = await createForumTypeDraft({ path: { typeId }, throwOnError: true })
        await queryClient.invalidateQueries({ queryKey: listForumTypeVersionsQueryKey({ path: { typeId } }) })
        onSelect(created.data.number)
      }}
      onChanged={refresh}
      onReset={() => {
        setEdited(undefined)
      }}
      check={() => typeProblems(intl, settings)}
      fieldLabel={(field) => fieldLabel(intl, terms, settings, field)}
    >
      <EditorTabs
        typeId={typeId}
        version={v}
        settings={settings}
        onChange={
          editable
            ? (next) => {
                setEdited({ ...settings, ...next })
              }
            : undefined
        }
        dirty={dirty}
        levels={levels.data ?? []}
        against={against}
        changes={changes}
        tab={tab}
        onTab={setTab}
        impact={hasImpact(v.state) ? impact : undefined}
        impactRef={impactHeading}
      />
    </VersionedEditor>
  )
}

/**
 * The version's tabs (underlined, pills on phones), inside the shell: read-only unless the shown version is a draft the
 * viewer may change ([onChange] set), with the server's problems under their fields. A version in review opens on
 * Changes, for the approver and everyone else (decision 9).
 */
function EditorTabs({
  typeId,
  version,
  settings,
  onChange,
  dirty,
  levels,
  against,
  changes,
  tab,
  onTab,
  impact,
  impactRef,
}: {
  typeId: string
  version: ForumTypeVersionResponse
  settings: TypeSettings
  onChange: ((next: Partial<TypeSettings>) => void) | undefined
  dirty: boolean
  levels: { id: string; name: string }[]
  against: number | undefined
  changes: ReturnType<typeof changesBetween>
  /** The tab shown (the editor keeps it, so "See the impact" can open Changes). */
  tab: string | undefined
  onTab: (tab: string) => void
  impact: ReturnType<typeof useTypeImpact> | undefined
  impactRef: RefObject<HTMLHeadingElement | null>
}) {
  const intl = useIntl()
  const terms = useTerms()
  const look = useEditorTabsLook()
  const problems = useVersionProblems()
  // The shell says it once (`ReadOnlyProvider`); a tab changes only through [onChange], given only then.
  const change = useEditable() ? onChange : undefined
  const shown = tab ?? (version.state === 'IN_REVIEW' ? 'changes' : 'policy')
  const part =
    <K extends keyof TypeSettings>(key: K) =>
    (value: TypeSettings[K]) => {
      change?.({ [key]: value })
    }

  return (
    <Tabs
      value={shown}
      onValueChange={(next) => {
        onTab(String(next))
      }}
    >
      <TabsList look={look} aria-label={intl.formatMessage(ftt.tabs, terms)} activateOnFocus={false}>
        <TabsTrigger value="policy">{intl.formatMessage(ft.tabPolicy)}</TabsTrigger>
        <TabsTrigger value="quorum">{intl.formatMessage(ft.tabQuorum)}</TabsTrigger>
        <TabsTrigger value="outcomes">{intl.formatMessage(ft.tabOutcomes)}</TabsTrigger>
        <TabsTrigger value="voting">{intl.formatMessage(fvm.tab)}</TabsTrigger>
        <TabsTrigger value="rooms">{intl.formatMessage(rpm.tab)}</TabsTrigger>
        <TabsTrigger value="terms">{intl.formatMessage(ft.tabTerms)}</TabsTrigger>
        <TabsTrigger value="agenda">{intl.formatMessage(tm.tab)}</TabsTrigger>
        <TabsTrigger value="meetings">{intl.formatMessage(ft.tabMeetings)}</TabsTrigger>
        <TabsTrigger value="minutes">{intl.formatMessage(fmm.tab)}</TabsTrigger>
        <TabsTrigger value="actions">{intl.formatMessage(fam.tab)}</TabsTrigger>
        <TabsTrigger value="changes">
          {intl.formatMessage(ft.changesList)}
          {changes.length > 0 ? (
            <>
              {SPACE}
              <TabCount count={changes.length} />
            </>
          ) : null}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="policy" className="pt-1">
        <PolicyTab settings={settings} onChange={change} levels={levels} errors={problems} />
      </TabsContent>
      <TabsContent value="quorum" className="pt-1">
        <QuorumTab
          rule={settings.quorum}
          attributes={settings.memberAttributes}
          onChange={change ? part('quorum') : undefined}
          errors={problems}
        />
      </TabsContent>
      <TabsContent value="outcomes" className="pt-1">
        <OutcomesTab
          outcomes={settings.outcomes}
          onChange={change ? part('outcomes') : undefined}
          errors={problems}
          terms={terms}
        />
      </TabsContent>
      <TabsContent value="voting" className="pt-1">
        <VotingTab voting={settings.voting} onChange={change ? part('voting') : undefined} errors={problems} />
      </TabsContent>
      <TabsContent value="rooms" className="pt-1">
        <RoomPolicyTab rooms={settings.rooms} onChange={change ? part('rooms') : undefined} errors={problems} />
      </TabsContent>
      <TabsContent value="terms" className="pt-1">
        <TermsTab settings={settings} onChange={change} errors={problems} />
      </TabsContent>
      <TabsContent value="agenda" className="pt-1">
        <TemplateTab agenda={settings.agenda} onChange={change ? part('agenda') : undefined} />
      </TabsContent>
      <TabsContent value="meetings" className="pt-1">
        <MeetingsTab settings={settings} onChange={change} errors={problems} />
      </TabsContent>
      <TabsContent value="minutes" className="pt-1">
        <MinutesTab
          minutes={settings.minutes}
          {...(change ? { onChange: part('minutes') } : {})}
          errors={problems}
          typeId={typeId}
          number={version.number}
          unsaved={dirty}
        />
      </TabsContent>
      <TabsContent value="actions" className="pt-1">
        <ActionsTab actions={settings.actions} onChange={change ? part('actions') : undefined} errors={problems} />
      </TabsContent>
      <TabsContent value="changes" className="pt-1">
        <ChangesTab
          number={version.number}
          against={against}
          changes={changes}
          impact={impact}
          unsaved={dirty}
          impactRef={impactRef}
        />
      </TabsContent>
    </Tabs>
  )
}
