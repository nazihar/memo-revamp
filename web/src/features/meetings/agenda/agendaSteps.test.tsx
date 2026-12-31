import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { AgendaDraftResponse } from '@/api/generated/types.gen'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { draftOf, last, setup, UUID } from './agenda.fixtures'
import { actionsOf, stageOf, stepsOf } from './agendaSteps'

const chair = { id: 'u1', name: 'S. Ali' }
const secretary = { id: 'u9', name: 'Company Secretary' }
const request = { of: chair, by: secretary, at: '2026-12-04T08:00:00Z' }
const comment = (at: string, text = 'Please give Delta Textiles 40 minutes.') => ({ id: at, by: chair, at, text })

/** The agenda before it was ever published, the chair's agreement still needed. */
const first = (over: Partial<AgendaDraftResponse> = {}) =>
  draftOf({ currentRevision: 0, revisions: [], state: 'DRAFT', chairAgreement: null, ...over })

const states = (draft: AgendaDraftResponse) => stepsOf(draft).map((s) => `${s.key} ${s.state}`)

describe('where the agenda stands (feature updates, item 30)', () => {
  it('goes from building to published, and back to publishing once it changes', () => {
    expect(states(first())).toEqual(['build now', 'agree next', 'publish next'])
    expect(states(first({ chairRequest: request }))).toEqual(['build done', 'agree now', 'publish next'])
    const agreed = { by: chair, at: '2026-12-05T08:00:00Z' }
    expect(states(first({ chairAgreement: agreed }))).toEqual(['build done', 'agree done', 'publish now'])
    expect(states(draftOf({ dirty: false }))).toEqual(['build done', 'agree done', 'publish done'])
    expect(states(draftOf())).toEqual(['build done', 'agree done', 'publish now'])
  })

  it('goes back to building with a comment, until the chair is asked again', () => {
    const back = first({ chairRequest: request, chairComments: [comment('2026-12-04T09:00:00Z')] })
    expect(stageOf(back)).toBe('commented')
    expect(stageOf({ ...back, chairRequest: { ...request, at: '2026-12-04T10:00:00Z' } })).toBe('asked')
    // A comment the chair sent without being asked.
    expect(stageOf(first({ chairComments: [comment('2026-12-04T09:00:00Z')] }))).toBe('commented')
  })

  it('has two steps for a committee whose agendas need no agreement', () => {
    const draft = first({ chairAgreementRequired: false })
    expect(states(draft)).toEqual(['build now', 'publish next'])
    expect(actionsOf(draft)).toEqual(['publish'])
  })

  it('gives each reader what they can do, the main thing first', () => {
    expect(actionsOf(first())).toEqual(['ask', 'record'])
    expect(actionsOf(first({ chairRequest: request }))).toEqual(['record'])
    expect(actionsOf(first({ canEdit: false, canAgree: true }))).toEqual(['agree', 'comment'])
    expect(actionsOf(first({ canEdit: false }))).toEqual([])
    // A chair who is also a secretary.
    expect(actionsOf(first({ canAgree: true }))).toEqual(['ask', 'agree', 'comment'])
    expect(actionsOf(first({ canAgree: true, chairRequest: request }))).toEqual(['agree', 'comment'])
    expect(actionsOf(draftOf({ dirty: false }))).toEqual([])
    expect(actionsOf(draftOf({ changes: 'NONE' }))).toEqual([])
  })
})

describe('the steps at the top of the agenda', () => {
  const strip = () => screen.findByRole('region', { name: 'Steps to publish the agenda' })

  it('counts the items without a time and shows the first; asks the chair with one press', async () => {
    const user = userEvent.setup()
    const { calls } = setup({
      draft: first(),
      answer: () => first({ chairRequest: request, version: 8 }),
    })
    const { container } = renderRoute('/meetings/m1/agenda')
    const steps = await strip()
    const [build, agree, publish] = within(steps).getAllByRole('listitem')
    expect(build).toHaveAttribute('aria-current', 'step')
    expect(build).toHaveTextContent('1 item has no time. Show it')
    expect(publish).toHaveTextContent('After the chair agrees')
    await user.click(within(build!).getByRole('button', { name: 'Show it' }))
    expect(screen.getByRole('button', { name: 'Set the time of Quarterly compliance report' })).toHaveFocus()
    await expectNoA11yViolations(container)

    // A missing time stops nothing.
    await user.click(within(agree!).getByRole('button', { name: 'Ask the chair' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        method: 'POST',
        path: '/meetings/m1/agenda/chair-request',
        ifMatch: '"7"',
      })
    })
    expect(last(calls)?.key).toMatch(UUID)
    expect(await within(steps).findByText(/^S\. Ali was asked on 4 Dec/)).toBeInTheDocument()
    expect(within(steps).queryByRole('button', { name: 'Ask the chair' })).not.toBeInTheDocument()
    expect(within(steps).getByRole('button', { name: 'The chair already agreed' })).toBeInTheDocument()
    expect(screen.getAllByText('The chair has been asked to agree the agenda.')).not.toHaveLength(0)
    // The button went with its step; the steps take the focus.
    await waitFor(() => {
      expect(steps).toHaveFocus()
    })
  }, 20_000)

  it('says why the chair could not be asked', async () => {
    const user = userEvent.setup()
    setup({
      draft: first(),
      answer: () => ({ status: 409, problem: { status: 409, reason: 'NO_CHAIR', title: 'Conflict' } }),
    })
    renderRoute('/meetings/m1/agenda')
    await user.click(await screen.findByRole('button', { name: 'Ask the chair' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('has no chair or vice-chair in office')
  })

  it('keeps the chair’s comment in view, and shows them all', async () => {
    const user = userEvent.setup()
    setup({
      draft: first({
        chairRequest: request,
        chairComments: [comment('2026-12-04T09:00:00Z'), comment('2026-12-03T09:00:00Z', 'An earlier one')],
      }),
    })
    renderRoute('/meetings/m1/agenda')
    const [build, agree] = within(await strip()).getAllByRole('listitem')
    expect(build).toHaveTextContent('S. Ali: “Please give Delta Textiles 40 minutes.”')
    expect(within(agree!).getByRole('button', { name: 'Ask the chair again' })).toBeInTheDocument()
    await user.click(within(build!).getByRole('button', { name: 'Read the comments' }))
    const dialog = await screen.findByRole('dialog', { name: 'Comments from the chair' })
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringContaining('40 minutes'), expect.stringContaining('An earlier one')])
  })

  it('shows the chair what waits for them', async () => {
    setup({ draft: first({ canEdit: false, canAgree: true, chairRequest: request }) })
    renderRoute('/meetings/m1/agenda')
    const [, agree, publish] = within(await strip()).getAllByRole('listitem')
    expect(agree).toHaveTextContent('Waiting for you')
    expect(
      within(agree!)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Agree the agenda', 'Send comments'])
    expect(publish).toHaveTextContent('The secretary does this next')
    expect(screen.queryByRole('button', { name: /^Publish/ })).not.toBeInTheDocument()
  })

  it('says who agreed and when, how many changes members do not see, and when it was published', async () => {
    setup()
    const { unmount } = renderRoute('/meetings/m1/agenda')
    let steps = await strip()
    expect(await within(steps).findByText('Members don’t see 2 changes yet')).toBeInTheDocument()
    expect(steps).toHaveTextContent(/S\. Ali agreed, recorded by Company Secretary on 4 Dec, .* [AP]M/)
    expect(within(steps).getByRole('button', { name: 'Publish the changes' })).toBeInTheDocument()
    unmount()

    setup({ draft: draftOf({ dirty: false }) })
    renderRoute('/meetings/m1/agenda')
    steps = await strip()
    expect(steps).toHaveTextContent('Published to members')
    expect(steps).toHaveTextContent('Members see the agenda as it is here.')
    expect(within(steps).queryByRole('button', { name: /^Publish/ })).not.toBeInTheDocument()
  })

  it('says what can still change during the meeting, and that nothing can after it', async () => {
    setup({ draft: draftOf({ changes: 'TABLED_ONLY', dirty: false }) })
    const { unmount } = renderRoute('/meetings/m1/agenda')
    expect(await strip()).toHaveTextContent('The meeting is in progress')
    // Adding in a section still works.
    expect(screen.getByRole('button', { name: 'Add item to For decision' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    unmount()
    setup({ draft: draftOf({ changes: 'NONE' }) })
    renderRoute('/meetings/m1/agenda')
    expect(await strip()).toHaveTextContent('The agenda can no longer change')
    expect(screen.queryByRole('button', { name: /^Add item to/ })).not.toBeInTheDocument()
  })

  it('shows a phone the step it stands at, with its button in the bar at the foot', async () => {
    media.phone = true
    const user = userEvent.setup()
    setup({ draft: first() })
    const { container } = renderRoute('/meetings/m1/agenda')
    const steps = await strip()
    expect(steps).toHaveTextContent('Step 1 of 3: build the agenda')
    expect(steps).toHaveTextContent('1 item has no time. Show it')
    const bar = screen.getByRole('toolbar', { name: 'Next step' })
    expect(bar).toHaveAttribute('data-slot', 'decision-bar')
    expect(within(bar).getByRole('button', { name: 'Ask the chair' })).toBeInTheDocument()
    // No drag on a phone: an item is moved with the open item's buttons.
    expect(screen.queryByRole('button', { name: /^Drag/ })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(within(bar).getByRole('button', { name: 'More actions' }))
    const sheet = await screen.findByRole('dialog', { name: 'More actions' })
    expect(
      within(sheet)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['The chair already agreed', 'Preview as a member', 'Undo', 'Close'])
  })
})
