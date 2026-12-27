import { allItems, type Draft } from './draft'

/**
 * Where the agenda stands on its way to the members (feature updates, item 30, the steps board): being built, asked of
 * the chair, back from the chair with comments, ready to publish, published, or changed since.
 */
export type Stage = 'building' | 'asked' | 'commented' | 'ready' | 'published' | 'changed'

export type StepState = 'done' | 'now' | 'next'

export interface Step {
  key: 'build' | 'agree' | 'publish'
  state: StepState
}

/** What the reader can do about the step: the buttons of the strip, and of a phone's bottom bar. */
export type StepAction = 'ask' | 'record' | 'agree' | 'comment' | 'publish'

type Asked = Pick<
  Draft,
  'currentRevision' | 'dirty' | 'chairAgreementRequired' | 'chairAgreement' | 'chairRequest' | 'chairComments'
>

export const latestComment = (draft: Pick<Draft, 'chairComments'>) =>
  [...draft.chairComments].sort((a, b) => b.at.localeCompare(a.at))[0]

export function stageOf(draft: Asked): Stage {
  if (draft.currentRevision > 0) return draft.dirty ? 'changed' : 'published'
  if (!draft.chairAgreementRequired) return 'building'
  if (draft.chairAgreement) return 'ready'
  const comment = latestComment(draft)
  const asked = draft.chairRequest
  // A comment sent after the last time of asking sends the agenda back to be changed.
  if (comment && (!asked || Date.parse(comment.at) > Date.parse(asked.at))) return 'commented'
  return asked ? 'asked' : 'building'
}

/**
 * The steps with their states: two for a committee whose agendas need no agreement, and without a committee ([open]).
 * There the invitation can go as soon as there is something to talk about, so the first item makes the first step done.
 */
export function stepsOf(draft: Asked & Pick<Draft, 'sections'>, open = false): Step[] {
  const stage = stageOf(draft)
  const building = (stage === 'building' && !(open && !isEmpty(draft))) || stage === 'commented'
  const steps: Step[] = [{ key: 'build', state: building ? 'now' : 'done' }]
  if (draft.chairAgreementRequired || draft.chairAgreement) {
    steps.push({ key: 'agree', state: building ? 'next' : stage === 'asked' ? 'now' : 'done' })
  }
  steps.push({
    key: 'publish',
    state:
      stage === 'published' ? 'done' : stage === 'ready' || stage === 'changed' || (open && !building) ? 'now' : 'next',
  })
  return steps
}

/**
 * What the reader can do now, the main one first: a secretary asks the chair, records an agreement given by email or in
 * person, and publishes; the chair agrees and comments. Someone who is both has both.
 */
export function actionsOf(draft: Asked & Pick<Draft, 'canEdit' | 'canAgree' | 'changes'>): StepAction[] {
  if (draft.changes === 'NONE') return []
  const stage = stageOf(draft)
  const secretary = draft.canEdit
  const actions: StepAction[] = []
  const waits = stage === 'building' || stage === 'commented' || stage === 'asked'
  if (waits && draft.chairAgreementRequired) {
    // Asked, the chair's button is the main one; before that, the secretary's.
    if (draft.canAgree && (stage === 'asked' || !secretary)) actions.push('agree')
    if (secretary && stage !== 'asked') actions.push('ask')
    if (draft.canAgree && !actions.includes('agree')) actions.push('agree')
    if (secretary && !draft.canAgree) actions.push('record')
  } else if (secretary && stage !== 'published') {
    actions.push('publish')
  }
  if (draft.canAgree) actions.push('comment')
  return actions
}

/** Whether there is anything on the agenda yet. */
export const isEmpty = (draft: Pick<Draft, 'sections'>) => allItems(draft).length === 0
