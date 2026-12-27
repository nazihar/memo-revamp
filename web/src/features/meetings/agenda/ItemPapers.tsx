import { useSelector } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { getAgendaDraftQueryKey, getFileOptions } from '@/api/generated/@tanstack/react-query.gen'
import { removeAgendaPaper, updateAgendaPaper } from '@/api/generated/sdk.gen'
import { isProblem } from '@/api/http'
import type { Placed, Uploaded } from '@/components/page/file-queue'
import { FileUpload } from '@/components/page/FileUpload'
import { FilesUpload } from '@/components/page/FilesUpload'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { AlertDialog, Dialog } from '@/components/ui/dialog'
import {
  all,
  atMost,
  formatFormError,
  FormRefusal,
  required,
  useAppForm,
  type AppForm,
  type Refusal,
} from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { cn } from '@/lib/utils'
import { mm } from '../messages'
import { bm, bmv } from './builder-messages'
import { paperChange, type Item, type Paper } from './draft'
import { addPaper } from './edits'
import { focusWhenGone, neighbours, paperMenuId, papersLeadId } from './focus'
import { restrictionProblem, useLevels } from './item-forms'
import { Restriction } from './ItemAccess'
import { ap, apv, sourceLabels } from './messages'
import { bo } from './open-messages'
import { useAgenda } from './useAgenda'

const PAPER_TYPES = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.docx,.xlsx,.pptx,.odt,.ods,.odp'
const PAPER_MAX_BYTES = 50 * 1024 * 1024

/** The most papers an item takes; the server checks again. */
const MAX_PAPERS = 20

/**
 * Papers (flow O3): the pack in the order members see it, memo files left out, uploads, and each paper's ⋯ menu. [panel]
 * is its look in the item beside the agenda (feature updates, item 30), under its own heading.
 */
export function PapersTab({ item, panel = false }: { item: Item; panel?: boolean }) {
  const intl = useIntl()
  const { meeting, editable, canAdd, change, announce } = useAgenda()
  const [refusal, setRefusal] = useState<string>()
  const add = async (fileId: string) => {
    setRefusal(undefined)
    const label = intl.formatMessage(bmv.undoAdded, { title: intl.formatMessage(ap.paperOne) })
    const out = await change(...addPaper(meeting.id, item.id, fileId, label))
    if (out.draft) announce(intl.formatMessage(ap.paperAdded))
    return out
  }
  /** An uploaded paper joins the item; what the server refuses is said on its own line, anything else is tried again. */
  const place = async (uploaded: Uploaded): Promise<Placed> => {
    const out = await add(uploaded.fileId)
    if (out.draft) return undefined
    if (!isProblem(out.problem) || out.problem.status === 412 || (out.problem.status ?? 500) >= 500)
      throw new Error(out.refusal)
    return { refused: out.refusal }
  }
  const putBack = async (fileId: string) => {
    const out = await add(fileId)
    if (!out.draft) setRefusal(out.refusal)
  }
  return (
    <div className={cn('flex flex-col', panel ? 'gap-1.5' : 'gap-4')}>
      {/* Focus comes here when the last paper is removed (focus.ts). */}
      {panel ? (
        <h3 id={papersLeadId(item.id)} tabIndex={-1} className="text-sm font-medium">
          {intl.formatMessage(ap.tabPapers)}
        </h3>
      ) : (
        <p id={papersLeadId(item.id)} tabIndex={-1} className="text-sm text-muted-foreground">
          {intl.formatMessage(ap.papersLead)}
        </p>
      )}
      {item.papers.length ? (
        <ol
          aria-label={intl.formatMessage(ap.tabPapers)}
          className={cn('flex flex-col', panel ? 'gap-1.5' : 'divide-y rounded-md border')}
        >
          {item.papers.map((paper) => (
            <PaperRow key={paper.id} paper={paper} item={item} panel={panel} onRefusal={setRefusal} />
          ))}
        </ol>
      ) : panel ? null : (
        <p>{intl.formatMessage(ap.noPapers)}</p>
      )}
      {item.outOfPack.length ? (
        <section aria-labelledby={`out-${item.id}`} className="flex flex-col gap-2">
          <h3 id={`out-${item.id}`} className="text-sm font-semibold">
            {intl.formatMessage(ap.outOfPack)}
          </h3>
          <ul className="flex flex-col divide-y rounded-md border">
            {item.outOfPack.map((f) => (
              <li key={f.fileId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                <span dir="auto" className="text-sm">
                  {intl.formatMessage(apv.outOfPackFile, {
                    title: f.title,
                    source: intl.formatMessage(sourceLabels[f.source]),
                  })}
                </span>
                {editable ? (
                  <Button variant="outline" onClick={() => void putBack(f.fileId)}>
                    {intl.formatMessage(ap.putBack)}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {/* A refused upload, put-back or removal: the kit's "Not done" alert (owner feedback 2026-12-19). */}
      <FormRefusal sentences={refusal ? [refusal] : []} />
      {canAdd && item.papers.length < MAX_PAPERS ? (
        <FilesUpload
          label={intl.formatMessage(panel ? bm.addPapers : ap.uploadPaper)}
          look={panel ? 'line' : 'box'}
          hint={intl.formatMessage(
            meeting.status === 'IN_PROGRESS' ? ap.uploadTabledHint : meeting.forumId ? ap.uploadHint : bo.uploadHint,
          )}
          purpose="meeting.paper"
          owner={meeting.id}
          accept={PAPER_TYPES}
          maxBytes={PAPER_MAX_BYTES}
          room={MAX_PAPERS - item.papers.length}
          onUploaded={place}
        />
      ) : null}
    </div>
  )
}

function PaperRow({
  paper,
  item,
  panel,
  onRefusal,
}: {
  paper: Paper
  item: Item
  panel: boolean
  onRefusal: (text?: string) => void
}) {
  const intl = useIntl()
  const { meeting, editable, change, announce } = useAgenda()
  const [dialog, setDialog] = useState<'rename' | 'replace' | 'access' | 'remove'>()
  const facts = [
    panel ? undefined : intl.formatMessage(sourceLabels[paper.source]),
    paper.pages ? intl.formatMessage(apv.pages, { count: paper.pages }) : undefined,
    paper.late === 'AWAITING_CHAIR'
      ? intl.formatMessage(ap.paperAwaitingChair)
      : paper.late !== 'NONE'
        ? intl.formatMessage(ap[`late${paper.late}`])
        : undefined,
  ].filter(Boolean)
  const close = () => {
    setDialog(undefined)
  }
  return (
    <li className={cn('flex items-start gap-2 py-1', panel ? 'rounded-md border ps-3 pe-1.5' : 'px-3')}>
      <FileText aria-hidden="true" className="mt-2 size-4 shrink-0 text-muted-foreground touch:mt-3" />
      <div className="mt-1.5 flex min-w-0 flex-1 flex-col gap-0.5 touch:mt-2">
        <span dir="auto" className="text-sm font-medium">
          {paper.title}
        </span>
        {facts.length ? <span className="text-xs text-muted-foreground">{facts.join(' · ')}</span> : null}
        {paper.restrictedTo ? (
          <Badge tone="warn" className="w-fit">
            {intl.formatMessage(apv.paperRestricted, { count: paper.restrictedTo.length })}
          </Badge>
        ) : null}
      </div>
      {editable ? (
        <ResponsiveMenu
          id={paperMenuId(paper.id)}
          label={intl.formatMessage(apv.paperActions, { title: paper.title })}
          className="min-w-60"
        >
          <ResponsiveMenuItem
            onSelect={() => {
              setDialog('rename')
            }}
          >
            {intl.formatMessage(ap.rename)}
          </ResponsiveMenuItem>
          {paper.source === 'UPLOAD' ? (
            <ResponsiveMenuItem
              onSelect={() => {
                setDialog('replace')
              }}
            >
              {intl.formatMessage(ap.replace)}
            </ResponsiveMenuItem>
          ) : null}
          <ResponsiveMenuItem
            onSelect={() => {
              setDialog('access')
            }}
          >
            {intl.formatMessage(ap.onlyTheseAction)}
          </ResponsiveMenuItem>
          <ResponsiveMenuSeparator />
          <ResponsiveMenuItem
            destructive
            onSelect={() => {
              setDialog('remove')
            }}
          >
            {intl.formatMessage(ap.removeFromPack)}
          </ResponsiveMenuItem>
        </ResponsiveMenu>
      ) : null}
      {dialog === 'rename' ? <RenamePaperDialog paper={paper} onClose={close} /> : null}
      {dialog === 'replace' ? <ReplacePaperDialog paper={paper} onClose={close} /> : null}
      {dialog === 'access' ? <PaperAccessDialog paper={paper} item={item} onClose={close} /> : null}
      {dialog === 'remove' ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
          title={intl.formatMessage(apv.removePaperTitle, { title: paper.title })}
          description={intl.formatMessage(paper.source === 'UPLOAD' ? ap.removeUploadText : ap.removeMemoPaperText)}
          confirmLabel={intl.formatMessage(ap.removeFromPack)}
          cancelLabel={intl.formatMessage(ap.keep)}
          destructive
          onConfirm={() => {
            // The paper's own ⋯ button goes with it: focus moves to the next paper's, else the one before, else the lead.
            const next = neighbours(
              item.papers.map((p) => p.id),
              paper.id,
            ).map(paperMenuId)
            void change((headers) =>
              removeAgendaPaper({ path: { meetingId: meeting.id, paperId: paper.id }, headers, throwOnError: true }),
            ).then((out) => {
              onRefusal(out.refusal)
              announce(out.draft ? intl.formatMessage(apv.removed, { title: paper.title }) : out.refusal)
              if (out.draft) focusWhenGone(paperMenuId(paper.id), next, papersLeadId(item.id))
            })
          }}
        />
      ) : null}
    </li>
  )
}

function PaperDialog<TValues>({
  form,
  title,
  description,
  onSubmit,
  onClose,
  children,
}: {
  form: AppForm<TValues>
  title: string
  description?: string
  onSubmit: (values: TValues) => Promise<Refusal | undefined>
  onClose: () => void
  children: ReactNode
}) {
  const intl = useIntl()
  return (
    <FormDialog
      form={form}
      title={title}
      description={description}
      submitLabel={intl.formatMessage(ap.save)}
      cancelLabel={intl.formatMessage(ap.cancel)}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      {children}
    </FormDialog>
  )
}

/** Saves the paper; a refusal comes back with the server's field problems under the form's fields ([names] maps them). */
function useSavePaper(paper: Paper, onClose: () => void) {
  const { meeting, change, announce } = useAgenda()
  const intl = useIntl()
  return async (
    overrides: Parameters<typeof paperChange>[1],
    names: Record<string, string> = {},
  ): Promise<Refusal | undefined> => {
    const out = await change((headers) =>
      updateAgendaPaper({
        path: { meetingId: meeting.id, paperId: paper.id },
        headers,
        body: paperChange(paper, overrides),
        throwOnError: true,
      }),
    )
    if (out.draft) {
      announce(intl.formatMessage(ap.saved))
      onClose()
      return undefined
    }
    const fields = Object.fromEntries(Object.entries(out.fields).map(([k, v]) => [names[k] ?? k, v]))
    return Object.keys(fields).length ? { fields } : out.refusal
  }
}

function RenamePaperDialog({ paper, onClose }: { paper: Paper; onClose: () => void }) {
  const intl = useIntl()
  const save = useSavePaper(paper, onClose)
  const form = useAppForm({ defaultValues: { title: paper.title } })
  return (
    <PaperDialog
      form={form}
      title={intl.formatMessage(apv.renamePaperTitle, { title: paper.title })}
      onClose={onClose}
      onSubmit={({ title }) => save({ title: title.trim() })}
    >
      <form.AppField name="title" validators={{ onDynamic: all(required, atMost(300)) }}>
        {(field) => <field.TextField label={intl.formatMessage(ap.paperTitle)} required dir="auto" />}
      </form.AppField>
    </PaperDialog>
  )
}

function PaperAccessDialog({ paper, item, onClose }: { paper: Paper; item: Item; onClose: () => void }) {
  const intl = useIntl()
  const save = useSavePaper(paper, onClose)
  const levels = useLevels(item.classificationId)
  const form = useAppForm({
    defaultValues: {
      only: Boolean(paper.restrictedTo),
      restrictedTo: paper.restrictedTo?.map((p) => p.id) ?? [],
      classificationId: paper.classificationId,
    },
  })
  const only = useSelector(form.store, (s) => s.values.only)
  return (
    <PaperDialog
      form={form}
      title={intl.formatMessage(apv.paperAccessTitle, { title: paper.title })}
      description={intl.formatMessage(ap.paperAccessLead)}
      onClose={onClose}
      onSubmit={(values) =>
        save({ restrictedTo: values.only ? values.restrictedTo : null, classificationId: values.classificationId })
      }
    >
      <form.AppField
        name="restrictedTo"
        validators={{
          onDynamic: ({ value, fieldApi }) => restrictionProblem(fieldApi.form.getFieldValue('only'), value),
        }}
      >
        {(field) => (
          <Restriction
            name="paper-access"
            only={only}
            chosen={field.state.value}
            onOnly={(next) => {
              form.setFieldValue('only', next)
            }}
            onChosen={(ids) => {
              field.handleChange(ids)
            }}
            error={formatFormError(intl, field.state.meta.errors[0])}
            everyoneLabel={intl.formatMessage(ap.everyoneWhoSeesItem)}
          />
        )}
      </form.AppField>
      <form.AppField name="classificationId">
        {(field) => (
          <field.CustomField label={intl.formatMessage(ap.classification)}>
            {(p) => (
              <ComboboxSelect
                {...p}
                value={field.state.value || null}
                onValueChange={(next) => {
                  if (next !== null) field.handleChange(next)
                }}
                options={levels.map((l) => ({ value: l.id, label: l.name }))}
                searchLabel={intl.formatMessage(mm.searchClassifications)}
                emptyText={intl.formatMessage(mm.noClassifications)}
              />
            )}
          </field.CustomField>
        )}
      </form.AppField>
    </PaperDialog>
  )
}

/** "Replace with a new version…": a new version of the uploaded file; members see "Paper replaced" when published. */
function ReplacePaperDialog({ paper, onClose }: { paper: Paper; onClose: () => void }) {
  const intl = useIntl()
  const { meeting, announce } = useAgenda()
  const file = useQuery(getFileOptions({ path: { fileId: paper.fileId } }))
  const queryClient = useQueryClient()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(apv.replaceTitle, { title: paper.title })}
      description={intl.formatMessage(ap.replaceLead)}
    >
      {file.data ? (
        <FileUpload
          label={intl.formatMessage(ap.newVersion)}
          purpose="meeting.paper"
          owner={meeting.id}
          accept={PAPER_TYPES}
          maxBytes={PAPER_MAX_BYTES}
          version={{ fileId: paper.fileId, fileVersion: file.data.version }}
          onUploaded={() => {
            // The draft's papers take the new version on the server; reload it to show the new pages.
            void queryClient
              .invalidateQueries({ queryKey: getAgendaDraftQueryKey({ path: { meetingId: meeting.id } }) })
              .finally(() => {
                announce(intl.formatMessage(ap.replaced))
                onClose()
              })
          }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ap.loading)}</p>
      )}
    </Dialog>
  )
}
