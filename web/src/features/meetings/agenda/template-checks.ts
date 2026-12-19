// The standard agenda's own checks (owner feedback 2026-12-19: one wording, timing and look for every form), for the
// committee type's versioned editor: keyed by the field paths the server uses (`ForumTypeChecks`' `AgendaChecks`), in
// the kit's words ("Required.", "At most 200 characters.", "Between 0 and 600."). The committee type's own checks merge
// these into the editor's `check`, so the problems show under the Agenda tab's fields on Save and on every change after.
import type { IntlShape } from 'react-intl'
import type { AgendaPolicy } from '@/api/generated/types.gen'
import { all, atMost, formatFormError, required, type FormError } from '@/components/ui/form'
import { ap } from './messages'
import { MAX_MINUTES, wholeBetween } from './problems'

/** The server's `AgendaLimits`. */
const MAX_SECTION_TITLE = 200
const MAX_ITEM_TITLE = 300

/** The standard agenda's problems by field path (`agenda.sections[0].items[1].title`); empty when there are none. */
export function templateProblems(intl: IntlShape, agenda: AgendaPolicy): Record<string, string> {
  const found: Record<string, string> = {}
  const check = (field: string, problem: FormError | undefined) => {
    const text = formatFormError(intl, problem)
    if (text && !(field in found)) found[field] = text
  }
  const sections = agenda.sections ?? []
  const seen = new Set<string>()
  sections.forEach((section, i) => {
    const at = `agenda.sections[${String(i)}]`
    check(`${at}.title`, all(required, atMost(MAX_SECTION_TITLE))({ value: section.title }))
    ;(section.items ?? []).forEach((item, j) => {
      const itemAt = `${at}.items[${String(j)}]`
      check(`${itemAt}.title`, all(required, atMost(MAX_ITEM_TITLE))({ value: item.title }))
      check(
        `${itemAt}.minutes`,
        wholeBetween(0, MAX_MINUTES)({ value: item.minutes == null ? '' : String(item.minutes) }),
      )
      if (item.standingKind) {
        if (seen.has(item.standingKind)) check(`${itemAt}.standingKind`, intl.formatMessage(ap.standingDuplicate))
        seen.add(item.standingKind)
      }
    })
  })
  return found
}
