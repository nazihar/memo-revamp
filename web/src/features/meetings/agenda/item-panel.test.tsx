import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { API_ORIGIN, server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'
import { draftOf, last, live, setup, UUID, type Call } from './agenda.fixtures'

const patches = (calls: Call[]) => calls.filter((c) => c.method === 'PATCH')

beforeEach(() => {
  media.beside = true
})

/** The builder with [title] open beside the agenda. */
async function openItem(title: string, options: Parameters<typeof setup>[0] = {}) {
  const user = userEvent.setup()
  const { calls, state } = setup({ answer: live(options.draft ?? draftOf()), ...options })
  const { container } = renderRoute('/meetings/m1/agenda')
  await user.click(await screen.findByRole('button', { name: title }))
  const panel = await screen.findByRole('region', { name: (name) => name.endsWith(title) })
  return { user, calls, state, container, panel }
}

describe('the item beside the agenda (feature updates, item 30)', () => {
  it('opens from its row in place of the waiting papers, and closes back to its row', async () => {
    const { user, container, panel } = await openItem('Term loan, Delta Textiles')
    expect(within(panel).getByRole('heading', { level: 2, name: /^Item 3/ })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Term loan, Delta Textiles' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('heading', { name: /^Papers waiting for a meeting/ })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)

    // Another item takes its place; the cross and Escape close it.
    await user.click(screen.getByRole('button', { name: 'Welcome and apologies' }))
    expect(await screen.findByRole('region', { name: /Welcome and apologies$/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close the item' }))
    expect(await screen.findByRole('heading', { name: 'Papers waiting for a meeting (1)' })).toBeInTheDocument()
    const row = screen.getByRole('button', { name: 'Welcome and apologies' })
    await waitFor(() => {
      expect(row).toHaveFocus()
    })
    await user.click(row)
    await screen.findByRole('region', { name: /Welcome and apologies$/ })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: /Welcome and apologies$/ })).not.toBeInTheDocument()
    })
  }, 20_000)

  it('saves a text by itself after a pause and on leaving the field, as one step of Undo', async () => {
    const { user, calls, panel } = await openItem('Term loan, Delta Textiles')
    const title = within(panel).getByRole('textbox', { name: 'Title' })
    await user.clear(title)
    await user.type(title, 'Term loan, Delta')
    // Without leaving the field, once typing pauses.
    await waitFor(
      () => {
        expect(last(calls)).toMatchObject({
          path: '/meetings/m1/agenda/items/i3',
          // The whole item goes, so nothing else is lost.
          body: { title: 'Term loan, Delta', minutes: 30, purpose: 'DECISION', attendees: ['u3'] },
        })
      },
      { timeout: 5_000 },
    )
    await user.type(title, ' Ltd')
    await user.tab()
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ title: 'Term loan, Delta Ltd' })
    })
    expect(patches(calls)).toHaveLength(2)
    expect(await screen.findByRole('button', { name: 'Term loan, Delta Ltd' })).toBeInTheDocument()
    expect(screen.getByRole('toolbar', { name: 'Agenda actions' })).toHaveTextContent('All changes saved')

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ title: 'Term loan, Delta Textiles' })
    })
    await waitFor(() => {
      expect(title).toHaveValue('Term loan, Delta Textiles')
    })
  }, 20_000)

  it('saves what is still being typed when the item is closed', async () => {
    const { user, calls, panel } = await openItem('Term loan, Delta Textiles')
    const asked = within(panel).getByRole('textbox', { name: 'What the committee is asked to decide' })
    await user.clear(asked)
    await user.type(asked, 'Approve it{Escape}')
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ resolutionSought: 'Approve it' })
    })
    expect(patches(calls)).toHaveLength(1)
  }, 20_000)

  it('keeps an empty title unsaved, says so, and asks before closing over it', async () => {
    const { user, calls, panel } = await openItem('Term loan, Delta Textiles')
    const title = within(panel).getByRole('textbox', { name: 'Title' })
    await user.clear(title)
    await user.tab()
    expect(await within(panel).findByText('Required.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Welcome and apologies' }))
    let question = await screen.findByRole('alertdialog', { name: 'Close without saving?' })
    await user.click(within(question).getByRole('button', { name: 'Keep editing' }))
    expect(title).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
    await user.click(within(panel).getByRole('button', { name: 'Close the item' }))
    question = await screen.findByRole('alertdialog', { name: 'Close without saving?' })
    await user.click(within(question).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(panel).not.toBeInTheDocument()
    })
    expect(patches(calls)).toEqual([])
  }, 20_000)

  it('keeps a refused text with the reason under it', async () => {
    const { user, panel } = await openItem('Term loan, Delta Textiles', {
      answer: () => ({ status: 409, problem: { status: 409, reason: 'FROZEN', title: 'Conflict' } }),
    })
    const title = within(panel).getByRole('textbox', { name: 'Title' })
    await user.type(title, ' 2')
    await user.tab()
    await waitFor(() => {
      expect(title).toHaveAttribute('aria-invalid', 'true')
    })
    expect(title).toHaveValue('Term loan, Delta Textiles 2')
    expect(screen.getByRole('toolbar', { name: 'Agenda actions' })).toHaveTextContent('Last change not saved')
  }, 20_000)

  it('moves with its buttons, says where it went, and stays open', async () => {
    const base = draftOf()
    const moved = draftOf({
      version: 8,
      sections: base.sections.map((s) =>
        s.id === 'sOpen' ? { ...s, items: [...s.items].reverse().map((i, n) => ({ ...i, number: String(n + 1) })) } : s,
      ),
    })
    const { user, calls, panel } = await openItem('Welcome and apologies', { answer: () => moved })
    const up = within(panel).getByRole('button', { name: 'Move up' })
    expect(up).toHaveAttribute('aria-disabled', 'true')
    await user.click(up)
    expect(calls).toEqual([])
    const down = within(panel).getByRole('button', { name: 'Move down' })
    await user.click(down)
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/moves',
        body: { itemId: 'i1', toSectionId: 'sOpen', toParentId: null, toPosition: 1 },
        ifMatch: '"7"',
      })
    })
    expect(
      await screen.findByText('Item 2, Welcome and apologies, moved to position 2 in Opening.'),
    ).toBeInTheDocument()
    expect(down).toHaveFocus()
    expect(within(panel).getByRole('heading', { level: 2, name: /^Item 2/ })).toBeInTheDocument()
    // The last item of a section goes on to the next one.
    await user.click(down)
    await waitFor(() => {
      expect(last(calls)?.body).toEqual({ itemId: 'i1', toSectionId: 'sDecide', toParentId: null, toPosition: 0 })
    })
    // And Undo puts it back where it was.
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => {
      expect(last(calls)?.body).toEqual({ itemId: 'i1', toSectionId: 'sOpen', toParentId: null, toPosition: 1 })
    })
  }, 20_000)

  it('moves to another section, at the end unless a place is chosen', async () => {
    const { user, calls, panel } = await openItem('Quarterly compliance report')
    await user.click(within(panel).getByRole('button', { name: 'Move to another section' }))
    const dialog = await screen.findByRole('dialog', { name: /Quarterly compliance report/ })
    await user.click(within(dialog).getByRole('combobox', { name: /Section/ }))
    await user.click(await screen.findByRole('option', { name: 'For decision' }))
    await user.click(within(dialog).getByRole('radio', { name: 'At the start' }))
    await user.click(within(dialog).getByRole('button', { name: 'Move' }))
    await waitFor(() => {
      expect(last(calls)?.body).toEqual({ itemId: 'i6', toSectionId: 'sDecide', toParentId: null, toPosition: 0 })
    })
  }, 20_000)

  it('adds a presenter from the directory or as a typed name; presenters stay in attendance', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/v1/directory/users`, () =>
        HttpResponse.json({ items: [{ id: 'u8', name: 'Head of Legal' }], nextCursor: null }),
      ),
    )
    const { user, calls, panel } = await openItem('Term loan, Delta Textiles')
    const field = within(panel).getByRole('combobox', { name: 'Who presents it' })
    await user.type(field, 'Head of Credit')
    await user.click(await screen.findByRole('option', { name: 'Add the name “Head of Credit”' }))
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({
        presenters: [{ userId: 'u3' }, { name: 'Head of Credit' }],
        attendees: ['u3'],
      })
    })
    await user.click(within(panel).getByRole('button', { name: 'Remove R. Khan' }))
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ attendees: [] })
    })
  }, 20_000)

  it('keeps the rarely used parts under More: a note, others attending, sub-items', async () => {
    const { user, calls, panel } = await openItem('Term loan, Delta Textiles')
    await user.click(within(panel).getByText('More: note, other attendees, sub-items'))
    const sub = within(panel).getByRole('textbox', { name: 'Add a sub-item to Term loan, Delta Textiles' })
    await user.type(sub, 'Security cover{Enter}')
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/items',
        body: { kind: 'ITEM', title: 'Security cover', parentId: 'i3' },
      })
    })
    expect(last(calls)?.key).toMatch(UUID)
    expect(sub).toHaveValue('')
    await user.type(within(panel).getByRole('textbox', { name: 'Note for the members' }), 'Read page 3')
    await user.tab()
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ description: 'Read page 3' })
    })
  }, 20_000)

  it('makes a sub-item an item again, and an item a sub-item of the one above', async () => {
    const { user, calls, panel } = await openItem('VaR back-testing')
    await user.click(within(panel).getByText('More: note, other attendees'))
    await user.click(within(panel).getByRole('button', { name: 'Make it an item again' }))
    await waitFor(() => {
      expect(last(calls)?.body).toEqual({ itemId: 'i5', toSectionId: 'sDecide', toParentId: null, toPosition: 2 })
    })
    await user.click(screen.getByRole('button', { name: 'Declarations of interest' }))
    const other = await screen.findByRole('region', { name: /Declarations of interest$/ })
    await user.click(within(other).getByText('More: note, other attendees, sub-items'))
    await user.click(within(other).getByRole('button', { name: 'Make it a sub-item of “Welcome and apologies”' }))
    await waitFor(() => {
      expect(last(calls)?.body).toEqual({ itemId: 'i2', toSectionId: 'sOpen', toParentId: 'i1', toPosition: 0 })
    })
  }, 20_000)

  it('changes who can see the item only with Save, and asks before that is lost', async () => {
    const { user, calls, container, panel } = await openItem('Term loan, Delta Textiles')
    await user.click(within(panel).getByText(/^Who can see this:/))
    await user.click(within(panel).getByRole('radio', { name: 'Only these people' }))
    await user.click(within(panel).getByRole('button', { name: 'Save' }))
    expect(await within(panel).findByText('Required.')).toBeInTheDocument()
    expect(patches(calls)).toEqual([])
    const people = within(panel).getByRole('combobox', { name: 'People who can see it' })
    await user.click(people)
    await user.click(await screen.findByRole('option', { name: 'S. Ali' }))
    await user.type(people, 'chief')
    await user.keyboard('{Enter}')
    await user.click(within(panel).getByRole('checkbox', { name: /Hide the title/ }))
    await expectNoA11yViolations(container)

    // Nothing has been sent, and closing asks.
    expect(patches(calls)).toEqual([])
    await user.click(within(panel).getByRole('button', { name: 'Close the item' }))
    const question = await screen.findByRole('alertdialog', { name: 'Close without saving?' })
    await user.click(within(question).getByRole('button', { name: 'Keep editing' }))
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })

    await user.click(within(panel).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ restrictedTo: ['u1', 'u7'], titleHidden: true, minutes: 30 })
    })
  }, 30_000)

  it('puts a left-out memo file back, removes a paper, and keeps the focus in the papers', async () => {
    const without = (keep: string[]) =>
      draftOf({
        version: 8,
        sections: draftOf().sections.map((s) => ({
          ...s,
          items: s.items.map((i) =>
            i.id === 'i3' ? { ...i, papers: i.papers.filter((p) => keep.includes(p.id)) } : i,
          ),
        })),
      })
    const { user, calls, panel } = await openItem('Term loan, Delta Textiles', {
      answer: (call) =>
        call.path.endsWith('/p2/remove') ? without(['p1']) : call.path.endsWith('/p1/remove') ? without([]) : draftOf(),
    })
    const papers = within(panel).getByRole('list', { name: 'Papers' })
    expect(papers).toHaveTextContent('9 pages')
    await user.click(within(panel).getByRole('button', { name: 'Put back in the pack' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({ path: '/meetings/m1/agenda/items/i3/papers', body: { fileId: 'file3' } })
    })
    const remove = async (title: string) => {
      await user.click(within(panel).getByRole('button', { name: `Actions for the paper ${title}` }))
      await user.click(await screen.findByRole('menuitem', { name: 'Remove from the pack' }))
      const confirm = await screen.findByRole('alertdialog', { name: `Remove ${title} from the pack?` })
      await user.click(within(confirm).getByRole('button', { name: 'Remove from the pack' }))
    }
    await remove('Security valuation report')
    await waitFor(() => {
      expect(
        within(panel).getByRole('button', { name: 'Actions for the paper Paper: CR/HO-CR/2026-27/0042' }),
      ).toHaveFocus()
    })
    await remove('Paper: CR/HO-CR/2026-27/0042')
    await waitFor(() => {
      expect(within(panel).getByRole('heading', { name: 'Papers' })).toHaveFocus()
    })
  }, 30_000)

  it('removes the item after a question, and moves the focus to the next one', async () => {
    const { user, calls, panel } = await openItem('Declarations of interest')
    await user.click(within(panel).getByRole('button', { name: 'Remove' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Remove Declarations of interest from the agenda?' })
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }))
    await waitFor(() => {
      expect(last(calls)?.path).toBe('/meetings/m1/agenda/items/i2/remove')
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Term loan, Delta Textiles' })).toHaveFocus()
    })
    expect(panel).not.toBeInTheDocument()
  }, 20_000)

  it('lets only the papers change while the meeting is in progress', async () => {
    const { panel } = await openItem('Term loan, Delta Textiles', { draft: draftOf({ changes: 'TABLED_ONLY' }) })
    expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Move up' })).not.toBeInTheDocument()
    expect(within(panel).getByText('Drop files here, or', { exact: false })).toBeInTheDocument()
  })

  it('opens in a side sheet where there is no room beside the agenda', async () => {
    media.beside = false
    const user = userEvent.setup()
    const { calls } = setup({ answer: live(draftOf()) })
    renderRoute('/meetings/m1/agenda')
    await user.click(await screen.findByRole('button', { name: 'Term loan, Delta Textiles' }))
    const sheet = await screen.findByRole('dialog', { name: /^Item 3/ })
    expect(sheet).toHaveTextContent('All changes saved')
    await user.type(within(sheet).getByRole('textbox', { name: 'Title' }), '!')
    await user.click(within(sheet).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ title: 'Term loan, Delta Textiles!' })
    })
  }, 20_000)

  it('fills a phone’s screen, with the purpose, the time and Undo in it', async () => {
    media.phone = true
    const user = userEvent.setup()
    const { calls } = setup({ answer: live(draftOf()) })
    renderRoute('/meetings/m1/agenda')
    await user.click(await screen.findByRole('button', { name: 'Term loan, Delta Textiles' }))
    const screenful = await screen.findByRole('dialog', { name: /^Item 3/ })
    expect(screenful).toHaveTextContent('Saved')
    await expectNoA11yViolations(screenful)
    await user.click(within(screenful).getByRole('button', { name: /^30 min: time for/ }))
    await user.click(await screen.findByRole('button', { name: '45 min' }))
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ minutes: 45 })
    })
    await user.click(within(screenful).getByRole('button', { name: 'Undo' }))
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ minutes: 30 })
    })
    await user.click(within(screenful).getByRole('button', { name: 'Back to the agenda' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /^Item 3/ })).not.toBeInTheDocument()
    })
  }, 20_000)
})
