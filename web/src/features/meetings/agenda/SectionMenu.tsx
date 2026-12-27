import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { removeAgendaSection } from '@/api/generated/sdk.gen'
import type { AgendaMoveRequest, SectionRequest } from '@/api/generated/types.gen'
import { AlertDialog } from '@/components/ui/dialog'
import { all, atMost, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { bm, bmr, bmv } from './builder-messages'
import { PURPOSES, sectionMove, type Section } from './draft'
import { addSection, editSection } from './edits'
import { ap, apv, purposeLabels } from './messages'
import { useAgenda, type Outcome } from './useAgenda'

const bold = (chunks: ReactNode[]) => <strong className="font-semibold">{chunks}</strong>

/** A refused change in the form's terms: the server's field problems under their fields, or the sentence. */
function refusalOf(out: Outcome): Refusal | undefined {
  if (out.draft) return undefined
  return Object.keys(out.fields).length ? { fields: out.fields } : out.refusal
}

/** A section's ⋯ menu, for what is needed now and then (feature updates, item 30), in plain words. */
export function SectionMenu({
  section,
  index,
  count,
  onMove,
}: {
  section: Section
  index: number
  count: number
  onMove: (body: AgendaMoveRequest) => void
}) {
  const intl = useIntl()
  const { draft, meeting, change, announce } = useAgenda()
  const [dialog, setDialog] = useState<'rename' | 'purpose' | 'remove'>()
  const { title } = section
  const together = section.kind === 'CONSENT'
  const close = () => {
    setDialog(undefined)
  }
  const set = async (overrides: Partial<SectionRequest>, done: string) => {
    const label = intl.formatMessage(bmv.undoChanged, { title })
    const out = await change(...editSection(meeting.id, section.id, overrides, label))
    announce(out.draft ? done : out.refusal)
    return out
  }
  const move = (up: boolean) => {
    const body = sectionMove(draft, section.id, up)
    if (body) onMove(body)
  }
  return (
    <>
      <ResponsiveMenu label={intl.formatMessage(apv.sectionActions, { title })} className="min-w-72">
        <ResponsiveMenuItem
          onSelect={() => {
            setDialog('rename')
          }}
        >
          {intl.formatMessage(bm.rename)}
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          onSelect={() => {
            setDialog('purpose')
          }}
        >
          <span>
            {intl.formatMessage(bmr.purposeIs, {
              purpose: intl.formatMessage(purposeLabels[section.purpose]),
              b: bold,
            })}
          </span>
        </ResponsiveMenuItem>
        {meeting.forumId ? (
          <>
            <ResponsiveMenuItem
              onSelect={() =>
                void set(
                  { kind: together ? 'STANDARD' : 'CONSENT' },
                  intl.formatMessage(together ? apv.consentOff : apv.consentOn, { title }),
                )
              }
            >
              {intl.formatMessage(together ? bm.togetherOff : bm.togetherOn)}
            </ResponsiveMenuItem>
            <ResponsiveMenuItem
              onSelect={() =>
                void set(
                  { membersOnly: !section.membersOnly },
                  intl.formatMessage(section.membersOnly ? apv.membersOnlyOff : apv.membersOnlyOn, { title }),
                )
              }
            >
              {intl.formatMessage(section.membersOnly ? bm.membersOnlyOff : bm.membersOnlyOn)}
            </ResponsiveMenuItem>
            {!section.receivesSubmissions ? (
              <ResponsiveMenuItem
                onSelect={() => void set({ receivesSubmissions: true }, intl.formatMessage(apv.landsHereOn, { title }))}
              >
                {intl.formatMessage(bm.papersHere)}
              </ResponsiveMenuItem>
            ) : null}
          </>
        ) : null}
        <ResponsiveMenuSeparator />
        <ResponsiveMenuItem
          disabled={index === 0}
          onSelect={() => {
            move(true)
          }}
        >
          {intl.formatMessage(ap.moveSectionUp)}
        </ResponsiveMenuItem>
        <ResponsiveMenuItem
          disabled={index === count - 1}
          onSelect={() => {
            move(false)
          }}
        >
          {intl.formatMessage(ap.moveSectionDown)}
        </ResponsiveMenuItem>
        <ResponsiveMenuSeparator />
        <ResponsiveMenuItem
          destructive
          disabled={section.items.length > 0}
          onSelect={() => {
            setDialog('remove')
          }}
        >
          {intl.formatMessage(ap.removeSection)}
        </ResponsiveMenuItem>
      </ResponsiveMenu>
      {dialog === 'rename' ? (
        <RenameDialog
          section={section}
          onSave={async (next) => {
            const out = await set({ title: next }, intl.formatMessage(ap.saved))
            if (out.draft) close()
            return refusalOf(out)
          }}
          onClose={close}
        />
      ) : null}
      {dialog === 'purpose' ? (
        <PurposeDialog
          section={section}
          onSave={async (purpose) => {
            const done = intl.formatMessage(bmv.sectionPurpose, {
              section: title,
              purpose: intl.formatMessage(purposeLabels[purpose]),
            })
            const out = purpose === section.purpose ? undefined : await set({ purpose }, done)
            if (!out || out.draft) close()
            return out ? refusalOf(out) : undefined
          }}
          onClose={close}
        />
      ) : null}
      {dialog === 'remove' ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
          title={intl.formatMessage(apv.removeSectionTitle, { title })}
          description={intl.formatMessage(ap.removeSectionText)}
          confirmLabel={intl.formatMessage(ap.removeConfirm)}
          cancelLabel={intl.formatMessage(ap.keep)}
          destructive
          onConfirm={() => {
            void change((headers) =>
              removeAgendaSection({
                path: { meetingId: meeting.id, sectionId: section.id },
                headers,
                throwOnError: true,
              }),
            ).then((out) => {
              announce(out.draft ? intl.formatMessage(apv.removed, { title }) : out.refusal)
            })
          }}
        />
      ) : null}
    </>
  )
}

const titleChecks = { onDynamic: all(required, atMost(200)) }

function RenameDialog({
  section,
  onSave,
  onClose,
}: {
  section: Section
  onSave: (title: string) => Promise<Refusal | undefined>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { title: section.title } })
  return (
    <FormDialog
      form={form}
      cancelLabel={intl.formatMessage(ap.cancel)}
      title={intl.formatMessage(apv.editSectionTitle, { title: section.title })}
      submitLabel={intl.formatMessage(ap.save)}
      onClose={onClose}
      onSubmit={({ title }) => onSave(title.trim())}
    >
      <form.AppField name="title" validators={titleChecks}>
        {(field) => <field.TextField label={intl.formatMessage(ap.sectionTitle)} required dir="auto" />}
      </form.AppField>
    </FormDialog>
  )
}

function PurposeDialog({
  section,
  onSave,
  onClose,
}: {
  section: Section
  onSave: (purpose: Section['purpose']) => Promise<Refusal | undefined>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { purpose: section.purpose } })
  return (
    <FormDialog
      form={form}
      cancelLabel={intl.formatMessage(ap.cancel)}
      title={section.title}
      submitLabel={intl.formatMessage(ap.save)}
      onClose={onClose}
      onSubmit={({ purpose }) => onSave(purpose)}
    >
      <form.AppField name="purpose">
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(bm.usualPurpose)}
            hint={intl.formatMessage(bm.usualPurposeHint)}
            options={PURPOSES.map((x) => ({ value: x, label: intl.formatMessage(purposeLabels[x]) }))}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}

/** "Add a section": its title and what its new items are usually for; the rest is in its ⋯ menu. */
export function AddSectionDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  const { meeting, change, announce } = useAgenda()
  const form = useAppForm<{ title: string; purpose: Section['purpose'] }>({
    defaultValues: { title: '', purpose: 'INFORMATION' },
  })
  return (
    <FormDialog
      form={form}
      cancelLabel={intl.formatMessage(ap.cancel)}
      title={intl.formatMessage(bm.addSection)}
      submitLabel={intl.formatMessage(bm.add)}
      onClose={onClose}
      onSubmit={async (values) => {
        const title = values.title.trim()
        const body = {
          title,
          kind: 'STANDARD' as const,
          membersOnly: false,
          receivesSubmissions: false,
          purpose: values.purpose,
        }
        const out = await change(...addSection(meeting.id, body, intl.formatMessage(bmv.undoAdded, { title })))
        if (out.draft) {
          announce(intl.formatMessage(apv.sectionAdded, { title }))
          onClose()
        }
        return refusalOf(out)
      }}
    >
      <form.AppField name="title" validators={titleChecks}>
        {(field) => <field.TextField label={intl.formatMessage(ap.sectionTitle)} required dir="auto" />}
      </form.AppField>
      <form.AppField name="purpose">
        {(field) => (
          <field.RadioField
            label={intl.formatMessage(bm.usualPurpose)}
            options={PURPOSES.map((x) => ({ value: x, label: intl.formatMessage(purposeLabels[x]) }))}
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
