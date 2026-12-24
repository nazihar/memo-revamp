import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, X } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import {
  getMemoHistoryQueryKey,
  listMemoAttachmentsOptions,
  listMemoCopiesOptions,
  listMemoCopiesQueryKey,
  listMemoSharesOptions,
  listMemoSharesQueryKey,
} from '@/api/generated/@tanstack/react-query.gen'
import { removeMemoInterest, revokeMemoShare, setMemoCoauthors } from '@/api/generated/sdk.gen'
import type { MemoLinkView, MemoView } from '@/api/generated/types.gen'
import { isProblem, type Problem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast-context'
import { cn } from '@/lib/utils'
import { am, amv } from '../aside/access-messages'
import { CopyToDialog } from '../aside/CopyToDialog'
import { ShareDialog } from '../aside/PeopleWithAccess'
import { AddCoauthorDialog } from '../MemoCoauthors'
import { MemoAttachments } from '../MemoAttachments'
import { DeclareInterestDialog } from '../MemoInterests'
import { MemoLinks } from '../MemoLinks'
import { referenceOf } from '../memo-fields'
import { mm } from '../memo-messages'
import { NoteSheet } from '../notes/NoteSheet'
import { attachmentsNeeded } from '../submit/submit-check'
import { drm, drmv } from './draft-messages'
import { useConfirm } from '@/components/ui/confirm'

/** The most co-authors a draft takes (ADR-0047). */
const MAX_COAUTHORS = 10

type Part = 'attachments' | 'links' | 'coauthor' | 'copy' | 'share' | 'interest' | 'notes'

const LINK_WORDS = {
  FOLLOWS_UP: drm.linkFollowsUp,
  REFERS_TO: drm.linkRefersTo,
  SUPERSEDES: drm.linkSupersedes,
} as const

interface Person {
  key: string
  name: string
  /** Absent for those who may not remove. */
  onRemove?: () => void
}

/**
 * The draft's "More options" (the `Draft` board, 2026-12-13): closed by default, its summary names what is set.
 * Open: Attachments, Linked memos, Co-authors, Sharing and copies, Declared interests and Notes, each a row with its
 * summary and actions, which open the same dialogs as on the memo page (§12). Co-authors, shares and interests are
 * listed in their row with Remove, in place of the right column's cards. Each action shows only to those the server
 * lets act.
 */
export function MoreOptions({
  view,
  me,
  onChanged,
  onProblem,
  footer,
}: {
  view: MemoView
  me: string | undefined
  onChanged: (memo: MemoView) => void
  onProblem: (problem: Problem | undefined) => void
  /** Under the rows while open (Discard draft on phones). */
  footer?: ReactNode
}) {
  const intl = useIntl()
  const [confirm, confirmDialog] = useConfirm()
  const toast = useToast()
  const id = useId()
  const queryClient = useQueryClient()
  const [expanded, setExpanded] = useState(false)
  const attachments = useQuery(listMemoAttachmentsOptions({ path: { id: view.id } }))
  const copies = useQuery(listMemoCopiesOptions({ path: { id: view.id } }))
  const shares = useQuery(listMemoSharesOptions({ path: { id: view.id } }))
  const [open, setOpen] = useState<Part>()
  const [busy, setBusy] = useState(false)
  const allowed = new Set(view.allowedActions)
  const close = () => {
    setOpen(undefined)
  }
  const changed = (next: MemoView) => {
    setOpen(undefined)
    onChanged(next)
  }
  const refreshAccess = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: listMemoCopiesQueryKey({ path: { id: view.id } }) }),
      queryClient.invalidateQueries({ queryKey: listMemoSharesQueryKey({ path: { id: view.id } }) }),
    ])
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    try {
      await action()
    } catch (problem) {
      onProblem(isProblem(problem) ? problem : undefined)
    } finally {
      setBusy(false)
    }
  }

  const fileCount = attachments.data?.length ?? 0
  const copyList = copies.data?.copies ?? []
  const shareList = shares.data ?? []
  const names = (list: readonly { name: string }[]) =>
    intl.formatMessage(drmv.names, {
      names: intl.formatList(list.slice(0, 3).map((p) => p.name)),
      more: Math.max(0, list.length - 3),
    })
  // A type that asks for attachments has a step of its own for them.
  const filesHere = attachmentsNeeded(view) === 0
  const editAttachments = allowed.has('UPLOAD_DOCUMENT')
  const sharer = view.readingAs === 'INITIATOR' || view.readingAs === 'COAUTHOR'
  const initiator = view.initiator?.id === me
  const copier = Boolean(copies.data?.canEdit) || Boolean(copies.data?.canAdd)
  const coauthorIds = view.coauthors.map((c) => c.id)

  const set: string[] = [
    ...(filesHere && fileCount > 0 ? [intl.formatMessage(drmv.files, { count: fileCount })] : []),
    ...(view.links.length > 0 ? [intl.formatMessage(drm.links)] : []),
    ...(view.coauthors.length > 0 ? [intl.formatMessage(drm.coauthors)] : []),
    ...(shareList.length + copyList.length > 0 ? [intl.formatMessage(drm.sharing)] : []),
    ...(view.interests.length > 0 ? [intl.formatMessage(drm.interests)] : []),
  ]

  const rows: {
    key: Part
    title: string
    value: string
    people?: Person[]
    actions: { part: Part; label: string; name?: string }[]
  }[] = [
    {
      key: 'attachments',
      title: intl.formatMessage(drm.attachments),
      value:
        fileCount > 0 ? intl.formatMessage(drmv.files, { count: fileCount }) : intl.formatMessage(drm.attachmentsNone),
      actions:
        editAttachments || fileCount > 0
          ? [
              {
                part: 'attachments',
                label: intl.formatMessage(editAttachments ? drm.attachmentsAction : drm.showAttachments),
              },
            ]
          : [],
    },
    {
      key: 'links',
      title: intl.formatMessage(drm.links),
      value: linksLine(view.links),
      actions:
        view.canLink || view.links.length > 0 || view.linkedFrom.length > 0
          ? [{ part: 'links', label: intl.formatMessage(view.canLink ? drm.linksAction : drm.showLinks) }]
          : [],
    },
    {
      key: 'coauthor',
      title: intl.formatMessage(drm.coauthors),
      value: intl.formatMessage(view.coauthors.length > 0 ? am.coauthorsLead : drm.coauthorsNone),
      people: view.coauthors.map((c) => ({
        key: c.id,
        name: c.name,
        ...(initiator
          ? {
              onRemove: () =>
                void run(async () => {
                  const saved = await setMemoCoauthors({
                    path: { id: view.id },
                    body: { userIds: coauthorIds.filter((other) => other !== c.id) },
                    throwOnError: true,
                  })
                  onChanged(saved.data)
                }),
            }
          : {}),
      })),
      actions:
        initiator && view.coauthors.length < MAX_COAUTHORS
          ? [
              {
                part: 'coauthor',
                label: intl.formatMessage(drm.rowAdd),
                name: intl.formatMessage(drm.addCoauthorLabel),
              },
            ]
          : [],
    },
    {
      key: 'share',
      title: intl.formatMessage(drm.sharing),
      value:
        shareList.length + copyList.length > 0
          ? [
              ...(shareList.length > 0
                ? [intl.formatMessage(drmv.sharedWith, { names: names(shareList.map((s) => s.person)) })]
                : []),
              ...(copyList.length > 0
                ? [intl.formatMessage(drmv.copiedTo, { names: names(copyList.map((c) => c.recipient)) })]
                : []),
            ].join(' · ')
          : intl.formatMessage(drm.sharingNone),
      people: sharer
        ? shareList.map((s) => ({
            key: s.id,
            name: s.person.name,
            onRemove: () => {
              confirm({
                title: intl.formatMessage(amv.revokeTitle, { name: s.person.name }),
                description: intl.formatMessage(am.revokeText),
                confirmLabel: intl.formatMessage(am.revoke),
                destructive: true,
                onConfirm: () =>
                  void run(async () => {
                    await revokeMemoShare({ path: { id: view.id, shareId: s.id }, throwOnError: true })
                    await refreshAccess()
                  }),
              })
            },
          }))
        : [],
      actions: [
        ...(sharer ? [{ part: 'share' as const, label: intl.formatMessage(am.share) }] : []),
        ...(copier ? [{ part: 'copy' as const, label: intl.formatMessage(am.copyTo) }] : []),
      ],
    },
    {
      key: 'interest',
      title: intl.formatMessage(drm.interests),
      value: intl.formatMessage(view.interests.length > 0 ? am.interestsLead : drm.interestsNone),
      people: view.interestDetails.map(({ person }) => ({
        key: person.id,
        name: person.name,
        ...(allowed.has('EDIT')
          ? {
              onRemove: () => {
                confirm({
                  title: intl.formatMessage(amv.removeInterestTitle, { name: person.name }),
                  description: intl.formatMessage(am.removeInterestText),
                  confirmLabel: intl.formatMessage(am.remove),
                  destructive: true,
                  onConfirm: () =>
                    void run(async () => {
                      onChanged(
                        (await removeMemoInterest({ path: { id: view.id, userId: person.id }, throwOnError: true }))
                          .data,
                      )
                    }),
                })
              },
            }
          : {}),
      })),
      actions: allowed.has('EDIT')
        ? [{ part: 'interest', label: intl.formatMessage(drm.rowAdd), name: intl.formatMessage(drm.declareLabel) }]
        : [],
    },
    {
      key: 'notes',
      title: intl.formatMessage(drm.notes),
      value: intl.formatMessage(drm.notesNone),
      actions: [{ part: 'notes', label: intl.formatMessage(drm.notesAction) }],
    },
  ]

  const shown = filesHere ? rows : rows.filter((row) => row.key !== 'attachments')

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
    <section aria-labelledby={`${id}-h`} className="rounded-lg border bg-card">
      <h2 id={`${id}-h`} className="text-base font-semibold">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={`${id}-list`}
          className="flex w-full items-center gap-3 rounded-lg p-4 text-start"
          onClick={() => {
            setExpanded((v) => !v)
          }}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span>{intl.formatMessage(drm.more)}</span>
            <span className="text-sm font-normal text-muted-foreground">
              {[
                intl.formatMessage(filesHere ? drm.moreSummary : drm.moreSummaryNoFiles),
                ...(set.length > 0 ? [intl.formatList(set)] : []),
              ].join(' · ')}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn('size-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')}
          />
        </button>
      </h2>
      {expanded ? (
        <div id={`${id}-list`} className="flex flex-col">
          <ul className="flex flex-col divide-y border-t">
            {shown.map((row) => (
              <li key={row.key} className="flex flex-col gap-2 px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="flex min-w-0 flex-[1_1_14rem] flex-col">
                    <span className="text-sm font-medium">{row.title}</span>
                    <span className="text-xs break-words text-muted-foreground">{row.value}</span>
                  </span>
                  {row.actions.map((action) => (
                    <Button
                      key={action.part}
                      variant="outline"
                      size="sm"
                      {...(action.name ? { 'aria-label': action.name } : {})}
                      onClick={() => {
                        setOpen(action.part)
                      }}
                    >
                      {action.label}
                    </Button>
                  ))}
                </div>
                {row.people && row.people.length > 0 ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {row.people.map((p) => (
                      <li
                        key={p.key}
                        className="inline-flex items-center gap-1 rounded-md bg-muted py-0.5 ps-2 pe-0.5 text-xs"
                      >
                        {p.name}
                        {p.onRemove ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-6"
                            disabled={busy}
                            aria-label={intl.formatMessage(drmv.removeName, { name: p.name })}
                            onClick={p.onRemove}
                          >
                            <X aria-hidden="true" className="size-3.5" />
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
          {footer ? <div className="border-t p-4">{footer}</div> : null}
        </div>
      ) : null}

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
      {open === 'notes' ? (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) close()
          }}
          title={intl.formatMessage(drm.notes)}
          size="list"
          footer={
            <Button variant="outline" onClick={close}>
              {intl.formatMessage(mm.close)}
            </Button>
          }
        >
          <NoteSheet
            memoId={view.id}
            documentVersion={view.document?.number}
            onChanged={() =>
              void queryClient.invalidateQueries({ queryKey: getMemoHistoryQueryKey({ path: { id: view.id } }) })
            }
          />
        </Dialog>
      ) : null}
      {open === 'coauthor' ? <AddCoauthorDialog memo={view} onClose={close} onDone={changed} /> : null}
      {open === 'copy' && copies.data ? (
        <CopyToDialog
          memoId={view.id}
          adding={!copies.data.canEdit}
          memoVersion={view.version}
          copies={copyList}
          onClose={close}
          onDone={() => {
            close()
            void refreshAccess()
          }}
        />
      ) : null}
      {open === 'share' ? (
        <ShareDialog
          memoId={view.id}
          onClose={close}
          onDone={() => {
            close()
            void refreshAccess()
          }}
        />
      ) : null}
      {open === 'interest' ? <DeclareInterestDialog memoId={view.id} onClose={close} onDone={changed} /> : null}
      {confirmDialog}
    </section>
  )
}
