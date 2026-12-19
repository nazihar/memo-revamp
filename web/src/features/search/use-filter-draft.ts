import { useEffect, useRef, useState } from 'react'
import { sm } from './search-messages'
import { sameParams, SOURCES, type Origin, type SearchParams, type Source } from './search-params'
import { notBeforeStart, type FieldErrors } from './search-problems'

/**
 * How long the filters wait after a change before they search (redesign E06 decision 6): the same pause as typing, so
 * ticking three statuses in a row makes one request, not three (threat model E06: one search per change).
 */
export const APPLY_PAUSE_MS = 300

/** The filters as the fields hold them: amounts and dates as typed, every list in the order it was ticked. */
export interface Draft {
  status: string[]
  type: string[]
  unit: string[]
  from: string
  to: string
  amountMin: string
  amountMax: string
  /** Found in: the places ticked; none is all three (2026-12-15, a facet like the others). */
  in: Source[]
  origin: Origin | ''
}

export function draftOf(params: SearchParams): Draft {
  return {
    status: params.status ?? [],
    type: params.type ?? [],
    unit: params.unit ?? [],
    from: params.from ?? '',
    to: params.to ?? '',
    amountMin: params.amountMin === undefined ? '' : String(params.amountMin),
    amountMax: params.amountMax === undefined ? '' : String(params.amountMax),
    in: params.in ?? [],
    origin: params.origin ?? '',
  }
}

function amountOf(value: string): number | undefined {
  const n = value.trim() ? Number(value) : NaN
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

/** The same checks the server makes, so a plain mistake is shown at its field without a round trip. */
export function checkDraft(draft: Draft): FieldErrors {
  const errors: FieldErrors = {}
  if (draft.from && draft.to && draft.to < draft.from) errors.to = notBeforeStart(draft.from)
  if (draft.amountMin.trim() && amountOf(draft.amountMin) === undefined) errors.amountMin = sm.badFilter
  if (draft.amountMax.trim() && amountOf(draft.amountMax) === undefined) errors.amountMax = sm.badFilter
  const min = amountOf(draft.amountMin)
  const max = amountOf(draft.amountMax)
  if (min !== undefined && max !== undefined && max < min) errors.amountMax = sm.maxBelowMin
  return errors
}

/** The address's filters for [draft], keeping the order [sort]. */
export function paramsOf(draft: Draft, sort: SearchParams['sort']): SearchParams {
  return {
    sort,
    status: draft.status.length ? draft.status : undefined,
    type: draft.type.length ? draft.type : undefined,
    unit: draft.unit.length ? draft.unit : undefined,
    from: draft.from || undefined,
    to: draft.to || undefined,
    amountMin: amountOf(draft.amountMin),
    amountMax: amountOf(draft.amountMax),
    in:
      draft.in.length > 0 && draft.in.length < SOURCES.length ? SOURCES.filter((s) => draft.in.includes(s)) : undefined,
    origin: draft.origin || undefined,
  }
}

/** No filter: every status, type and unit, any date and amount, found anywhere, both origins. */
export const NO_FILTERS: Draft = draftOf({})

export interface FilterDraft {
  draft: Draft
  /** This draft's own mistakes, from `checkDraft`; empty once it is fine. */
  errors: FieldErrors
  /** Changes some fields; [live] drafts search after the pause. */
  change: (update: Partial<Draft>) => void
  /** Checks the draft and, when it is fine, searches with it (Show results). False with a mistake. */
  apply: () => boolean
  /** Every filter off (the sheet's Clear); a sheet's draft searches only with Show results. */
  clear: () => void
}

/**
 * The filters being chosen, for the desktop column (where [live]: each change searches after a pause) or the phone
 * sheet (not live: Show results searches). The draft follows the address when it changes from elsewhere (a chip, Back, a
 * saved search), but not when the address is what the draft already says, so an amount being typed keeps its form.
 */
export function useFilterDraft(
  params: SearchParams,
  onApply: (next: SearchParams) => void,
  live: boolean,
): FilterDraft {
  const [draft, setDraft] = useState(() => draftOf(params))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [seen, setSeen] = useState(params)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef({ params, onApply })
  useEffect(() => {
    latest.current = { params, onApply }
  })
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )

  if (!sameParams(seen, params)) {
    setSeen(params)
    if (!sameParams(paramsOf(draft, params.sort), params)) {
      setDraft(draftOf(params))
      setErrors({})
    }
  }

  const commit = (next: Draft): boolean => {
    const problems = checkDraft(next)
    setErrors(problems)
    if (Object.keys(problems).length > 0) return false
    const { params: current, onApply: apply } = latest.current
    const target = paramsOf(next, current.sort)
    if (!sameParams(target, current)) apply(target)
    return true
  }

  return {
    draft,
    errors,
    change: (update) => {
      const next = { ...draft, ...update }
      setDraft(next)
      if (!live) return
      clearTimeout(timer.current)
      const base = latest.current.params
      timer.current = setTimeout(() => {
        // The address changed meanwhile (Back, a chip): that wins over a change made before it.
        if (sameParams(latest.current.params, base)) commit(next)
      }, APPLY_PAUSE_MS)
    },
    apply: () => commit(draft),
    clear: () => {
      setDraft(NO_FILTERS)
      setErrors({})
    },
  }
}
