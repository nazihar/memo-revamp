import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import {
  listMemoAttachmentsOptions,
  listMemoCopiesOptions,
  listMemoCopiesQueryKey,
  listMemoSharesOptions,
  listMemoSharesQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import type { MemoLinkView, MemoView } from '@/api/generated/types.gen'
import type { Problem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast-context'
import { am } from '../aside/access-messages'
import { CopyToDialog } from '../aside/CopyToDialog'
import { ShareDialog } from '../aside/PeopleWithAccess'
import { AddCoauthorDialog } from '../MemoCoauthors'
import { MemoAttachments } from '../MemoAttachments'
import { DeclareInterestDialog } from '../MemoInterests'
import { MemoLinks } from '../MemoLinks'
import { referenceOf } from '../memo-fields'
import { mm } from '../memo-messages'
import { drm, drmv } from './draft-messages'
import { DraftSection } from './DraftSection'

/** The most co-authors a draft takes (ADR-0047). */
const MAX_COAUTHORS = 10

type Part = 'attachments' | 'links' | 'coauthor' | 'copy' | 'share' | 'interest'

const LINK_WORDS = {
  FOLLOWS_UP: drm.linkFollowsUp,
  REFERS_TO: drm.linkRefersTo,
  SUPERSEDES: drm.linkSupersedes,
} as const

/**
 * The draft's optional parts (design §10.1, the `Draft` board): Attachments, Linked memos, Co-authors, Copies, Shared
 * with and Declared interests, each a row with its summary and one action, which opens the same dialog as on the memo
 * page (§12). Each action shows only to those the server lets act.
 */
export function DraftExtras({
  view,
  me,
  onChanged,
  onProblem,
}: {
  view: MemoView
  me: string | undefined
  onChanged: (memo: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const attachments = useQuery(listMemoAttachmentsOptions({ path: { id: view.id } }))
  const copies = useQuery(listMemoCopiesOptions({ path: { id: view.id } }))
  const shares = useQuery(listMemoSharesOptions({ path: { id: view.id } }))
  const [open, setOpen] = useState<Part>()
  const allowed = new Set(view.allowedActions)
  const close = () => {
    setOpen(undefined)
  }
  const changed = (next: MemoView) => {
    setOpen(undefined)
    onChanged(next)
  }
  const refreshAccess = () => {
    setOpen(undefined)
    void queryClient.invalidateQueries({ queryKey: listMemoCopiesQueryKey({ path: { id: view.id } }) })
    void queryClient.invalidateQueries({ queryKey: listMemoSharesQueryKey({ path: { id: view.id } }) })
  }

  const fileCount = attachments.data?.length ?? 0
  const copyList = copies.data?.copies ?? []
  const shareList = shares.data ?? []
  const names = (list: readonly { name: string }[]) =>
    intl.formatMessage(drmv.names, {
      names: intl.formatList(list.slice(0, 3).map((p) => p.name)),
      more: Math.max(0, list.length - 3),
    })
  const editAttachments = allowed.has('UPLOAD_DOCUMENT')
  const sharer = view.readingAs === 'INITIATOR' || view.readingAs === 'COAUTHOR'
  const initiator = view.initiator?.id === me

  const rows: { key: Part; title: string; value: string; action?: { label: string; name?: string } }[] = [
    {
      key: 'attachments',
      title: intl.formatMessage(drm.attachments),
      value:
        fileCount > 0 ? intl.formatMessage(drmv.files, { count: fileCount }) : intl.formatMessage(drm.attachmentsNone),
      ...(editAttachments || fileCount > 0
        ? {
            action: editAttachments
              ? { label: intl.formatMessage(drm.attachmentsAction) }
              : { label: intl.formatMessage(drm.showAttachments) },
          }
        : {}),
    },
    {
      key: 'links',
      title: intl.formatMessage(drm.links),
      value: linksLine(view.links),
      ...(view.canLink || view.links.length > 0 || view.linkedFrom.length > 0
        ? {
            action: view.canLink
              ? { label: intl.formatMessage(drm.linksAction) }
              : { label: intl.formatMessage(drm.showLinks) },
          }
        : {}),
    },
    {
      key: 'coauthor',
      title: intl.formatMessage(drm.coauthors),
      value:
        view.coauthors.length > 0
          ? intl.formatMessage(drmv.coauthorsSome, { names: names(view.coauthors) })
          : intl.formatMessage(drm.coauthorsNone),
      ...(initiator && view.coauthors.length < MAX_COAUTHORS
        ? { action: { label: intl.formatMessage(drm.rowAdd), name: intl.formatMessage(drm.addCoauthorLabel) } }
        : {}),
    },
    {
      key: 'copy',
      title: intl.formatMessage(drm.copies),
      value: copyList.length > 0 ? names(copyList.map((c) => c.recipient)) : intl.formatMessage(drm.copiesNone),
      ...(copies.data?.canEdit || copies.data?.canAdd ? { action: { label: intl.formatMessage(am.copyTo) } } : {}),
    },
    {
      key: 'share',
      title: intl.formatMessage(drm.shared),
      value: shareList.length > 0 ? names(shareList.map((s) => s.person)) : intl.formatMessage(drm.sharedNone),
      ...(sharer ? { action: { label: intl.formatMessage(am.share) } } : {}),
    },
    {
      key: 'interest',
      title: intl.formatMessage(drm.interests),
      value: view.interests.length > 0 ? names(view.interests) : intl.formatMessage(drm.interestsNone),
      ...(allowed.has('EDIT')
        ? { action: { label: intl.formatMessage(drm.rowAdd), name: intl.formatMessage(drm.declareLabel) } }
        : {}),
    },
  ]

  function linksLine(links: readonly MemoLinkView[]): string {
    const first = links[0]
    if (!first) return intl.formatMessage(drm.linksNone)
    return intl.formatMessage(drmv.linkFirst, {
      kind: intl.formatMessage(LINK_WORDS[first.kind]),
      reference: referenceOf(intl, first.reference),
      subject: first.subject,
      more: links.length - 1,
    })
  }

  return (
    <DraftSection title={intl.formatMessage(drm.optional)}>
      <ul className="flex flex-col divide-y">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0">
            <span className="flex min-w-0 flex-[1_1_14rem] flex-col">
              <span className="text-sm font-medium">{row.title}</span>
              <span className="text-xs break-words text-muted-foreground">{row.value}</span>
            </span>
            {row.action ? (
              <Button
                variant="ghost"
                size="sm"
                {...(row.action.name ? { 'aria-label': row.action.name } : {})}
                onClick={() => {
                  setOpen(row.key)
                }}
              >
                <Plus aria-hidden="true" />
                {row.action.label}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>

      {open === 'attachments' ? (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) close()
          }}
          title={intl.formatMessage(drm.attachments)}
          size="preview"
          footer={
            <Button variant="outline" onClick={close}>
              {intl.formatMessage(mm.close)}
            </Button>
          }
        >
          <MemoAttachments memo={view} onProblem={onProblem} />
        </Dialog>
      ) : null}
      {open === 'links' ? (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) close()
          }}
          title={intl.formatMessage(drm.links)}
          size="list"
          footer={
            <Button variant="outline" onClick={close}>
              {intl.formatMessage(mm.close)}
            </Button>
          }
        >
          <MemoLinks
            memo={view}
            onChanged={onChanged}
            onProblem={onProblem}
            onDone={(message) => {
              toast.show(message, 'success')
            }}
          />
        </Dialog>
      ) : null}
      {open === 'coauthor' ? (
        <AddCoauthorDialog memo={view} onClose={close} onDone={changed} onProblem={onProblem} />
      ) : null}
      {open === 'copy' && copies.data ? (
        <CopyToDialog
          memoId={view.id}
          adding={!copies.data.canEdit}
          memoVersion={view.version}
          copies={copyList}
          onClose={close}
          onDone={refreshAccess}
          onProblem={onProblem}
        />
      ) : null}
      {open === 'share' ? (
        <ShareDialog memoId={view.id} onClose={close} onDone={refreshAccess} onProblem={onProblem} />
      ) : null}
      {open === 'interest' ? (
        <DeclareInterestDialog memoId={view.id} onClose={close} onDone={changed} onProblem={onProblem} />
      ) : null}
    </DraftSection>
  )
}
