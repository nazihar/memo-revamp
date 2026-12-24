import { useEffect, type RefObject } from 'react'
import { useIntl } from 'react-intl'
import type { AgendaItemChangeRequest } from '@/api/generated/types.gen'
import { hasEntries } from '@/components/ui/close-question'
import { required, type Refusal } from '@/components/ui/form'
import type { Item } from './draft'
import { editItem } from './edits'
import { apv } from './messages'
import { useAgenda, type SheetTab } from './useAgenda'

/** What each tab's form says about unsaved entries, for the question before the sheet closes. */
export type TabForms = RefObject<Map<SheetTab, () => boolean>>

export function useTabForm(forms: TabForms | undefined, tab: SheetTab, form: Parameters<typeof hasEntries>[0]) {
  useEffect(() => {
    const all = forms?.current
    if (!all) return
    all.set(tab, () => hasEntries(form))
    return () => {
      all.delete(tab)
    }
  }, [forms, tab, form])
}

/** Saves the item with [overrides]; answers nothing when it worked, else the refusal for the tab's form. */
export function useSaveItem(item: Item) {
  const { meeting, change, announce } = useAgenda()
  const intl = useIntl()
  return async (overrides: Partial<AgendaItemChangeRequest>): Promise<Refusal | undefined> => {
    const title = overrides.title ?? item.title
    // Saved with its own button: no Undo, which could show the item to people it was just kept from.
    const [call] = editItem(meeting.id, item.id, overrides, title)
    const out = await change(call)
    if (out.draft) {
      announce(intl.formatMessage(apv.itemSaved, { title }))
      return undefined
    }
    return Object.keys(out.fields).length ? { fields: out.fields } : out.refusal
  }
}

/** The levels an item or paper may take: never below the meeting's (design E03 §1.2, `CLASSIFICATION`). */
export function useLevels(floorId: string) {
  const { levels } = useAgenda()
  const floor = levels.find((l) => l.id === floorId)?.rank ?? 0
  return levels.filter((l) => l.rank >= floor).sort((a, b) => a.rank - b.rank)
}

/**
 * "Only these people" with nobody chosen is an empty choice: "Required." (owner feedback 2026-12-19, one message for
 * nothing given), checked only while that choice is made.
 */
export function restrictionProblem(only: boolean, chosen: string[]) {
  return only ? required({ value: chosen }) : undefined
}
