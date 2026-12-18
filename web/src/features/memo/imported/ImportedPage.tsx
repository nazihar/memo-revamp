import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Info } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getImportBatchOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { LegacyMemoView, LegacyOriginalView, MemoView } from '@/api/generated/types.gen'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/components/ui/toast-context'
import { holds, PERMISSION, useMyAccess } from '@/features/access/access'
import { FilePreviewDialog } from '../FilePreviewDialog'
import { lm, lmv } from '../legacy-messages'
import { PeopleWithAccess } from '../aside/PeopleWithAccess'
import { MemoDetails } from '../MemoDetails'
import { MemoLinks } from '../MemoLinks'
import { isolated } from '../memo-fields'
import { statusLabels } from '../memo-messages'
import { statusIcon, statusTone } from '../memo-status'
import { MemoAside } from '../page/MemoAside'
import { MemoHeader } from '../page/MemoHeader'
import type { MemoPageApi } from '../page/MemoReadPage'
import { tabOf, type MemoTab, type PageModel } from '../page/memo-page-state'
import type { MemoSearch } from '../page/memo-search'
import { MemoTabs } from '../page/MemoTabs'
import { pm } from '../page/page-messages'
import { CorrectDialog, ReclassifyDialog } from './LegacyDialogs'
import {
  LegacyApprovals,
  LegacyCorrections,
  LegacyDetails,
  LegacyHistory,
  LegacyOriginals,
  LegacyRecord,
  MainOriginal,
} from './LegacyParts'

/** A tab's name with its count after it, when there is one ("Original documents 4"). */
function counted(name: string, count: number): ReactNode {
  return count > 0 ? (
    <>
      {name} <span className="text-muted-foreground tabular-nums">{count}</span>
    </>
  ) : (
    name
  )
}

/**
 * An imported memo (Phase 3 E06 T9, ux-review O1) on the read page's parts (redesign E05 T19, design §11, the
 * `Imported` board): the header with "Imported" and its legacy status, a neutral bar ("Created and decided in an earlier
 * system; not verified by this system."), four tabs (Overview, Original documents, Linked memos, History) and a right
 * column of the legacy approval history, the record and access. Holders of `memo.import` correct a legacy detail (a page
 * action) or raise the classification (More options), each with a reason and the step-up. There is no route, note sheet,
 * decision or final record.
 */
export function ImportedPage({
  view,
  legacy,
  model,
  search,
  api,
}: {
  view: MemoView
  legacy: LegacyMemoView
  model: PageModel
  search: MemoSearch
  api: MemoPageApi
}) {
  const intl = useIntl()
  const toast = useToast()
  const navigate = useNavigate({ from: '/memos/$memoId' })
  const access = useMyAccess()
  const importer = holds(access.data, PERMISSION.memoImport)
  const batch = useQuery({
    ...getImportBatchOptions({ path: { id: legacy.batchId } }),
    enabled: importer,
    retry: false,
  })
  const [dialog, setDialog] = useState<'correct' | 'reclassify'>()
  const [previewing, setPreviewing] = useState<LegacyOriginalView>()
  const tab = tabOf(model, search.tab)
  const selectTab = (next: MemoTab) => {
    void navigate({
      search: (prev) => ({ ...prev, tab: next === 'overview' ? undefined : next }),
      replace: true,
      resetScroll: false,
    })
  }

  const date = intl.formatDate(legacy.importedAt, { dateStyle: 'medium' })
  const source = isolated(legacy.sourceCode)
  const imported = batch.data
    ? intl.formatMessage(lmv.importedRowBatch, { date, source, batch: batch.data.name, row: legacy.rowNumber })
    : intl.formatMessage(lmv.importedRow, { date, source, row: legacy.rowNumber })
  const originals = intl.formatMessage(lm.originals)

  return (
    <section aria-labelledby="memo-title" data-testid="imported-memo">
      <MemoHeader
        view={view}
        from={search.from}
        badge={
          <>
            <Badge tone="neutral">
              <span data-testid="imported-badge">{intl.formatMessage(lm.imported)}</span>
            </Badge>
            <Badge tone={statusTone[view.status]} icon={statusIcon[view.status]}>
              {intl.formatMessage(lmv.legacyStatus, { status: intl.formatMessage(statusLabels[view.status]) })}
            </Badge>
          </>
        }
        actions={{
          // Nothing ever notifies on an imported memo (E06 §5.4: no watch news, corrections included), so no Watch:
          // its initiator also read as offered a Watch they are an author of (2026-12-15).
          noWatch: true,
          onCorrectLegacy: () => {
            setDialog('correct')
          },
          onReclassify: () => {
            setDialog('reclassify')
          },
        }}
      />
      <Alert role="note" className="mb-5">
        <Info aria-hidden="true" />
        <AlertTitle>{intl.formatMessage(lm.notVerified)}</AlertTitle>
        <AlertDescription>{imported}</AlertDescription>
      </Alert>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,23.75rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <MemoTabs
            model={model}
            tab={tab}
            onTab={selectTab}
            names={{ attachments: originals }}
            labels={{
              attachments: counted(originals, legacy.originals.length),
              links: counted(intl.formatMessage(pm.tabLinks), view.links.length + view.linkedFrom.length),
            }}
            panels={{
              overview: (
                <>
                  <MainOriginal legacy={legacy} onOpen={setPreviewing} />
                  <LegacyDetails view={view} legacy={legacy} />
                  <LegacyCorrections legacy={legacy} />
                  <MemoDetails memo={view} />
                </>
              ),
              notes: null,
              attachments: <LegacyOriginals legacy={legacy} onOpen={setPreviewing} />,
              links: (
                <MemoLinks
                  memo={view}
                  onChanged={api.replace}
                  onProblem={api.onProblem}
                  onDone={(message) => {
                    toast.show(message, 'success')
                  }}
                />
              ),
              history: <LegacyHistory legacy={legacy} />,
            }}
          />
        </div>
        <MemoAside>
          <LegacyApprovals legacy={legacy} />
          <LegacyRecord />
          <PeopleWithAccess memo={view} me={api.me} onProblem={api.onProblem} />
        </MemoAside>
      </div>
      {previewing?.fileId && previewing.versionId ? (
        <FilePreviewDialog
          fileId={previewing.fileId}
          versionId={previewing.versionId}
          title={previewing.title ?? ''}
          mediaType={previewing.mediaType ?? ''}
          onClose={() => {
            setPreviewing(undefined)
          }}
        />
      ) : null}
      {dialog === 'correct' ? (
        <CorrectDialog
          view={view}
          legacy={legacy}
          onClose={() => {
            setDialog(undefined)
          }}
          onDone={(next) => {
            setDialog(undefined)
            toast.show(intl.formatMessage(lm.corrected), 'success')
            api.replace(next)
          }}
        />
      ) : null}
      {dialog === 'reclassify' ? (
        <ReclassifyDialog
          view={view}
          onClose={() => {
            setDialog(undefined)
          }}
          onDone={(next) => {
            setDialog(undefined)
            toast.show(intl.formatMessage(lm.reclassified), 'success')
            api.replace(next)
          }}
        />
      ) : null}
    </section>
  )
}
