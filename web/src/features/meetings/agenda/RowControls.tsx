import { useState } from 'react'
import { useIntl } from 'react-intl'
import { all, required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { cn } from '@/lib/utils'
import { bm, bmv } from './builder-messages'
import { duration, PURPOSES, type Item } from './draft'
import { editItem } from './edits'
import { ap, purposeLabels } from './messages'
import { MAX_MINUTES, wholeBetween } from './problems'
import { timeId } from './row-ids'
import { useAgenda } from './useAgenda'

/** The lengths offered first; anything else is under "Another time". */
const USUAL_MINUTES = [5, 10, 15, 20, 30, 45, 60, 90]

/** What the item is for ("For decision ▾"), changed on its row: saved at once, taken back with Undo. */
export function PurposeMenu({ item, wide = false }: { item: Item; wide?: boolean }) {
  const intl = useIntl()
  const { meeting, change, announce } = useAgenda()
  const now = intl.formatMessage(purposeLabels[item.purpose ?? 'INFORMATION'])
  return (
    <ResponsiveMenu
      label={intl.formatMessage(bmv.purposeOf, { purpose: now, title: item.title })}
      text={now}
      size={wide ? 'default' : 'sm'}
      triggerClassName={cn(wide && 'w-full justify-between')}
    >
      {PURPOSES.map((purpose) => (
        <ResponsiveMenuItem
          key={purpose}
          current={purpose === item.purpose}
          onSelect={() => {
            if (purpose === item.purpose) return
            const label = intl.formatMessage(bmv.undoPurpose, { title: item.title })
            void change(...editItem(meeting.id, item.id, { purpose }, label)).then((out) => {
              announce(out.draft ? `${item.title}: ${intl.formatMessage(purposeLabels[purpose])}` : out.refusal)
            })
          }}
        >
          {intl.formatMessage(purposeLabels[purpose])}
        </ResponsiveMenuItem>
      ))}
    </ResponsiveMenu>
  )
}

/** How long the item takes ("30 min ▾"); amber "Set the time" while it has none. */
export function TimeMenu({ item, wide = false }: { item: Item; wide?: boolean }) {
  const intl = useIntl()
  const { meeting, change, announce } = useAgenda()
  const [asking, setAsking] = useState(false)
  const words = (minutes: number) => duration(intl.locale, minutes)
  const now = item.minutes ?? undefined
  const missing = now === undefined
  const text = missing ? intl.formatMessage(bm.setTime) : words(now)
  const save = async (minutes: number | null) => {
    if (minutes === (item.minutes ?? null)) return undefined
    const label = intl.formatMessage(bmv.undoTime, { title: item.title })
    const out = await change(...editItem(meeting.id, item.id, { minutes }, label))
    announce(
      out.draft ? `${item.title}: ${minutes === null ? intl.formatMessage(bm.noTime) : words(minutes)}` : out.refusal,
    )
    return out.refusal
  }
  return (
    <>
      <ResponsiveMenu
        id={timeId(item.id, wide)}
        label={
          missing
            ? intl.formatMessage(bmv.setTimeOf, { title: item.title })
            : intl.formatMessage(bmv.timeOf, { time: text, title: item.title })
        }
        text={text}
        size={wide ? 'default' : 'sm'}
        warn={missing}
        triggerClassName={cn(wide && 'w-full justify-between')}
      >
        {USUAL_MINUTES.map((minutes) => (
          <ResponsiveMenuItem key={minutes} current={minutes === now} onSelect={() => void save(minutes)}>
            {words(minutes)}
          </ResponsiveMenuItem>
        ))}
        <ResponsiveMenuSeparator />
        <ResponsiveMenuItem
          onSelect={() => {
            setAsking(true)
          }}
        >
          {intl.formatMessage(bm.otherTime)}
        </ResponsiveMenuItem>
        {missing ? null : (
          <ResponsiveMenuItem onSelect={() => void save(null)}>{intl.formatMessage(bm.noTime)}</ResponsiveMenuItem>
        )}
      </ResponsiveMenu>
      {asking ? (
        <OtherTimeDialog
          item={item}
          onSave={save}
          onClose={() => {
            setAsking(false)
          }}
        />
      ) : null}
    </>
  )
}

function OtherTimeDialog({
  item,
  onSave,
  onClose,
}: {
  item: Item
  onSave: (minutes: number) => Promise<string | undefined>
  onClose: () => void
}) {
  const intl = useIntl()
  const form = useAppForm({ defaultValues: { minutes: item.minutes == null ? '' : String(item.minutes) } })
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(bmv.setTimeOf, { title: item.title })}
      submitLabel={intl.formatMessage(bm.setTimeSubmit)}
      cancelLabel={intl.formatMessage(ap.cancel)}
      onClose={onClose}
      onSubmit={async ({ minutes }) => {
        const refused = await onSave(Number(minutes))
        if (!refused) onClose()
        return refused
      }}
    >
      <form.AppField name="minutes" validators={{ onDynamic: all(required, wholeBetween(0, MAX_MINUTES)) }}>
        {(field) => (
          <field.TextField
            label={intl.formatMessage(bm.otherTimeTitle)}
            required
            type="number"
            inputMode="numeric"
            className="w-28"
          />
        )}
      </form.AppField>
    </FormDialog>
  )
}
