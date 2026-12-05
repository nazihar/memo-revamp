import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { getMemoHistoryQueryKey, getMemoTypeFormOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { MemoView } from '@/api/generated/types.gen'
import { useToast } from '@/components/ui/toast-context'
import { MemoOrigins } from '@/features/actions/ActionLinks'
import { usePhone } from '@/lib/use-media-query'
import { PeopleWithAccess } from '../aside/PeopleWithAccess'
import { useDoaPreview } from '../doa-preview'
import { DoaPreviewDialog } from '../DoaPreviewDialog'
import { EditMemoDialog } from '../EditMemoDialog'
import { MemoCoauthors } from '../MemoCoauthors'
import { MemoInterests } from '../MemoInterests'
import { mm } from '../memo-messages'
import { NoteSheet } from '../notes/NoteSheet'
import { MemoAside } from '../page/MemoAside'
import { MemoHeader } from '../page/MemoHeader'
import type { MemoPageApi } from '../page/MemoReadPage'
import { isAuthor } from '../page/memo-page-state'
import type { MemoSearch } from '../page/memo-search'
import { useRouteDraft } from '../route-draft'
import { ApproversSection } from './ApproversSection'
import { DetailsSection } from './DetailsSection'
import { DocumentSection } from './DocumentSection'
import { DraftExtras } from './DraftExtras'
import { ReadinessChecklist } from './ReadinessChecklist'
import { firstHolder, readiness } from './readiness'

/**
 * The draft (redesign E05 T18, design §10.1, the `Draft` and `DraftPhone` boards): one page of stacked sections, no
 * tabs (Rules §5): the Document, the Approvers, the type's details and the optional parts, then the note sheet. The
 * right column holds the readiness checklist with Submit for approval and Discard draft, then the right column's parts
 * (people with access, co-authors, declared interests), where they are listed and removed; on phones the checklist
 * comes first. The checklist reads the memo, the type's fields, the DoA preview (read again for each version of the
 * memo) and the route's unsaved changes; there is no new endpoint for it.
 */
export function DraftPage({ view, search, api }: { view: MemoView; search: MemoSearch; api: MemoPageApi }) {
  const intl = useIntl()
  const toast = useToast()
  const phone = usePhone()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<{ focus?: string }>()
  const [previewing, setPreviewing] = useState(false)
  const allowed = new Set(view.allowedActions)
  // "Who approves this?" is the initiator's (the API answers 404 to anyone else); the submit is theirs too.
  const initiator = allowed.has('SUBMIT')
  const form = useQuery(getMemoTypeFormOptions({ path: { id: view.type.id } }))
  const doa = useDoaPreview(view.id, view.version, initiator && allowed.has('EDIT_ROUTE'))
  const route = useRouteDraft(
    view,
    (saved) => {
      toast.show(intl.formatMessage(mm.routeSaved), 'success')
      api.replace(saved)
    },
    api.onProblem,
  )
  const edit = allowed.has('EDIT')
    ? (focus?: string) => {
        setEditing(focus ? { focus } : {})
      }
    : undefined
  const lines = readiness(intl, { view, fields: form.data?.fields, doa: doa.data, route })

  const checklist = isAuthor(view, api.me) ? (
    <ReadinessChecklist
      lines={lines}
      firstHolder={firstHolder(intl, view)}
      canSubmit={allowed.has('SUBMIT')}
      canDiscard={allowed.has('DISCARD')}
      onSubmit={() => {
        api.openDialog('submit')
      }}
      onDiscard={() => {
        api.openDialog('discard')
      }}
    />
  ) : null

  return (
    <section aria-labelledby="memo-title">
      <MemoHeader
        view={view}
        from={search.from}
        actions={
          edit
            ? {
                onEdit: () => {
                  edit()
                },
              }
            : {}
        }
      />
      <MemoOrigins labels={view.followsUp} />
      {/* From 1024 px the right column sits beside the sections; narrower it drops below them, and on phones the
          checklist comes first (§4.4, the DraftPhone board). */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,23.75rem)]">
        {phone ? checklist : null}
        <div className="flex min-w-0 flex-col gap-5">
          <DocumentSection view={view} onReplace={api.replace} onUploaded={api.refetch} onProblem={api.onProblem} />
          <ApproversSection
            view={view}
            route={route}
            doa={doa.data}
            onSaved={(saved) => {
              toast.show(intl.formatMessage(mm.routeSaved), 'success')
              api.replace(saved)
            }}
            onProblem={api.onProblem}
            onPreview={
              initiator
                ? () => {
                    setPreviewing(true)
                  }
                : undefined
            }
          />
          <DetailsSection view={view} fields={form.data?.fields} onEdit={edit} />
          <DraftExtras view={view} me={api.me} onChanged={api.replace} onProblem={api.onProblem} />
          <NoteSheet
            memoId={view.id}
            onChanged={() =>
              void queryClient.invalidateQueries({ queryKey: getMemoHistoryQueryKey({ path: { id: view.id } }) })
            }
          />
        </div>
        <MemoAside>
          {phone ? null : checklist}
          <PeopleWithAccess memo={view} me={api.me} onProblem={api.onProblem} />
          <MemoCoauthors memo={view} me={api.me} onChanged={api.replace} onProblem={api.onProblem} />
          <MemoInterests memo={view} editable={allowed.has('EDIT')} onChanged={api.replace} onProblem={api.onProblem} />
        </MemoAside>
      </div>
      {previewing ? (
        <DoaPreviewDialog
          memoId={view.id}
          version={view.version}
          onClose={() => {
            setPreviewing(false)
          }}
        />
      ) : null}
      {editing ? (
        <EditMemoDialog
          memo={view}
          {...(editing.focus ? { focus: editing.focus } : {})}
          onClose={() => {
            setEditing(undefined)
          }}
          onSaved={(saved) => {
            setEditing(undefined)
            api.replace(saved)
          }}
        />
      ) : null}
    </section>
  )
}
