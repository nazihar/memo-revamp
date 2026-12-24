import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { compliance, draftOf, last, live, setup, UUID } from './agenda.fixtures'

const adds = (calls: { path: string; body: unknown }[]) =>
  calls.filter((c) => c.path === '/meetings/m1/agenda/items').map((c) => c.body)

/** The builder with an agenda that answers as the server does. */
async function open(draft = draftOf()) {
  const user = userEvent.setup()
  const { calls } = setup({ draft, answer: live(draft) })
  const { container } = renderRoute('/meetings/m1/agenda')
  await screen.findByRole('heading', { name: 'For decision' })
  return { user, calls, container }
}

describe('adding an item inside a section (feature updates, item 30)', () => {
  it('has an Add item button at the end of every section, and needs only a title and Enter', async () => {
    const { user, calls, container } = await open()
    for (const section of ['Opening', 'For decision', 'Consent items']) {
      const region = screen.getByRole('region', { name: section })
      expect(within(region).getByRole('button', { name: `Add item to ${section}` })).toHaveTextContent('Add item')
    }

    await user.click(screen.getByRole('button', { name: 'Add item to For decision' }))
    const box = await screen.findByRole('combobox', { name: 'Title of the new item in For decision' })
    expect(box).toHaveFocus()
    await user.type(box, 'Liquidity stress results{Enter}')
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/items',
        body: { kind: 'ITEM', title: 'Liquidity stress results', sectionId: 'sDecide' },
        ifMatch: '"7"',
      })
    })
    expect(last(calls)?.key).toMatch(UUID)
    // Nothing else is asked for, or sent: the section gives the purpose.
    expect(last(calls)?.body).not.toHaveProperty('purpose')
    const list = screen.getByRole('list', { name: 'For decision' })
    expect(await within(list).findByRole('button', { name: 'Liquidity stress results' })).toBeInTheDocument()
    expect(
      await screen.findByText(/Liquidity stress results added at position 3 in For decision\./),
    ).toBeInTheDocument()

    // The box stays, empty and with the focus: the next one is typed straight away.
    expect(box).toHaveValue('')
    expect(box).toHaveFocus()
    await user.type(box, 'Capital plan')
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(await within(list).findByRole('button', { name: 'Capital plan' })).toBeInTheDocument()
    expect(box).toHaveFocus()
    expect(adds(calls)).toHaveLength(2)
  }, 20_000)

  it('adds each title typed quickly one after another, in order', async () => {
    const { user, calls } = await open()
    await user.click(screen.getByRole('button', { name: 'Add item to Opening' }))
    await user.keyboard('First{Enter}Second{Enter}Third{Enter}')
    await waitFor(() => {
      expect(adds(calls).map((b) => (b as { title: string }).title)).toEqual(['First', 'Second', 'Third'])
    })
    // One after another, each on the agenda the one before left.
    expect(calls.map((c) => c.ifMatch)).toEqual(['"7"', '"8"', '"9"'])
  })

  it('does nothing for an empty title, and says when one is too long', async () => {
    const { user, calls } = await open()
    await user.click(screen.getByRole('button', { name: 'Add item to Opening' }))
    const box = screen.getByRole('combobox', { name: 'Title of the new item in Opening' })
    await user.type(box, '   {Enter}')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(box).toHaveFocus()
    expect(adds(calls)).toEqual([])
    await user.clear(box)
    await user.click(box)
    await user.paste('x'.repeat(301))
    await user.keyboard('{Enter}')
    expect(await screen.findByText('At most 300 characters.')).toBeInTheDocument()
    expect(box).toHaveAttribute('aria-invalid', 'true')
    expect(adds(calls)).toEqual([])
  })

  it('offers the waiting papers and the regular items not on the agenda yet, and puts the picked one in the section', async () => {
    const { user, calls } = await open()
    await user.click(screen.getByRole('button', { name: 'Add item to Opening' }))
    const options = () => screen.getAllByRole('option').map((o) => o.textContent)
    // "Welcome and apologies" and "Declarations of interest" are on it already.
    await waitFor(() => {
      expect(options()).toEqual([
        expect.stringContaining('Working capital, Orion'),
        expect.stringContaining('Minutes of the last meeting'),
        expect.stringContaining('Matters arising and actions'),
        expect.stringContaining('Any other business'),
      ])
    })
    await user.type(screen.getByRole('combobox', { name: /^Title of the new item/ }), 'orion')
    expect(options()).toEqual([
      'Add “orion” as a new item',
      expect.stringMatching(/^Working capital, Orion.*CR\/HO-CR\/2026-27\/0051/),
    ])
    await user.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ kind: 'SUBMISSION', submissionId: 'sub9', sectionId: 'sOpen' })
    })
    const box = screen.getByRole('combobox', { name: 'Title of the new item in Opening' })
    await waitFor(() => {
      expect(box).toHaveValue('')
    })
    expect(box).toHaveFocus()

    await user.type(box, 'minutes')
    await user.click(screen.getByRole('option', { name: /^Minutes of the last meeting/ }))
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({
        kind: 'STANDING',
        standingKind: 'PREVIOUS_MINUTES',
        sectionId: 'sOpen',
      })
    })
  }, 20_000)

  it('says the late rule before a late paper is added', async () => {
    const { user, calls } = await open(draftOf({ deadlinePassed: true }))
    await user.click(screen.getByRole('button', { name: 'Add item to Opening' }))
    await user.click(await screen.findByRole('option', { name: /^Working capital, Orion/ }))
    const dialog = await screen.findByRole('dialog', { name: /^Add CR\/HO-CR/ })
    expect(dialog).toHaveTextContent('This goes to the chair for agreement first')
    expect(adds(calls)).toEqual([])
    await user.click(within(dialog).getByRole('button', { name: 'Add to agenda' }))
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ submissionId: 'sub9', sectionId: 'sOpen' })
    })
  })

  it('closes with Escape or the cross, back to its button, and keeps what was typed', async () => {
    const { user, calls } = await open()
    await user.click(screen.getByRole('button', { name: 'Add item to Opening' }))
    await user.type(screen.getByRole('combobox', { name: /^Title of the new item/ }), 'Half a ti')
    // The first Escape closes the list, the second the box.
    await user.keyboard('{Escape}{Escape}')
    const button = await screen.findByRole('button', { name: 'Add item to Opening' })
    await waitFor(() => {
      expect(button).toHaveFocus()
    })
    await user.click(button)
    expect(screen.getByRole('combobox', { name: /^Title of the new item/ })).toHaveValue('Half a ti')
    await user.click(screen.getByRole('button', { name: 'Close the box' }))
    expect(await screen.findByRole('button', { name: 'Add item to Opening' })).toBeInTheDocument()
    expect(adds(calls)).toEqual([])
  })

  it('shows the box straight away in an empty section, without taking the focus', async () => {
    const base = draftOf()
    const { user, calls } = await open(
      draftOf({ sections: base.sections.map((s) => (s.id === 'sConsent' ? { ...s, items: [] } : s)) }),
    )
    const region = screen.getByRole('region', { name: 'Consent items' })
    expect(region).toHaveTextContent('No items yet')
    const box = within(region).getByRole('combobox', { name: 'Title of the new item in Consent items' })
    expect(box).toHaveAttribute('placeholder', 'Type the title of the first item')
    expect(box).not.toHaveFocus()
    await user.type(box, 'Audit report{Enter}')
    expect(await within(region).findByRole('button', { name: 'Audit report' })).toBeInTheDocument()
    expect(last(calls)?.body).toMatchObject({ title: 'Audit report', sectionId: 'sConsent' })
    // And it stays for the next one.
    expect(within(region).getByRole('combobox', { name: 'Title of the new item in Consent items' })).toHaveFocus()
  })

  it('gives the title back with the refusal in words when it was not added', async () => {
    const user = userEvent.setup()
    setup({ answer: () => ({ status: 409, problem: { status: 409, reason: 'FROZEN', title: 'Conflict' } }) })
    renderRoute('/meetings/m1/agenda')
    await user.click(await screen.findByRole('button', { name: 'Add item to Opening' }))
    await user.keyboard('Capital plan{Enter}')
    const region = screen.getByRole('region', { name: 'Opening' })
    expect(await within(region).findByRole('alert')).toBeInTheDocument()
    expect(within(region).getByRole('combobox')).toHaveValue('Capital plan')
  })

  it('sends the title again on the latest agenda when someone else changed it meanwhile', async () => {
    const user = userEvent.setup()
    const now = live(draftOf({ version: 11 }))
    let refused = false
    const { calls, state } = setup({
      answer: (call) => {
        if (refused) return now(call)
        refused = true
        state.draft = draftOf({ version: 11 })
        return { status: 412, problem: { status: 412, title: 'Precondition failed' } }
      },
    })
    renderRoute('/meetings/m1/agenda')
    await user.click(await screen.findByRole('button', { name: 'Add item to Opening' }))
    await user.keyboard('Capital plan{Enter}')
    expect(await screen.findByRole('button', { name: 'Capital plan' })).toBeInTheDocument()
    expect(calls.map((c) => c.ifMatch)).toEqual(['"7"', '"11"'])
    // The same key, so that it can never be added twice.
    expect(calls[0]?.key).toBe(calls[1]?.key)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('takes an added item off again with Undo', async () => {
    const { user, calls } = await open()
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('button', { name: 'Add item to Opening' }))
    await user.keyboard('Capital plan{Enter}')
    expect(await screen.findByRole('button', { name: 'Capital plan' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => {
      expect(last(calls)?.path).toBe('/meetings/m1/agenda/items/new1/remove')
    })
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Capital plan' })).not.toBeInTheDocument()
    })
    expect(screen.getAllByText('Undone: “Capital plan” added')).not.toHaveLength(0)
  })

  it('works the same on a phone, with Add and Done under the box', async () => {
    media.phone = true
    const { user, calls, container } = await open()
    await user.click(screen.getByRole('button', { name: 'Add item to For decision' }))
    await user.type(screen.getByRole('combobox', { name: /^Title of the new item/ }), 'Capital plan')
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByRole('button', { name: 'Capital plan' })).toBeInTheDocument()
    expect(adds(calls)).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByRole('button', { name: 'Add item to For decision' })).toBeInTheDocument()
  })

  it('has no box for someone who only reads the agenda', async () => {
    await open(
      draftOf({
        canEdit: false,
        sections: [{ ...draftOf().sections[2]!, items: [compliance] }, draftOf().sections[1]!],
      }),
    )
    expect(screen.queryByRole('button', { name: /^Add item to/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: /^Title of the new item/ })).not.toBeInTheDocument()
  })
})
