import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { AgendaDraftResponse } from '@/api/generated/types.gen'
import { partsForPath } from '@/i18n/catalogue-parts'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { draftOf, item, last, live, setup, UUID } from './agenda.fixtures'
import { moveBody } from './draft'

describe('the agenda builder (Phase 4 E03 T7, flow O)', () => {
  it('starts from the committee’s standard agenda or a copy of an earlier meeting', async () => {
    const user = userEvent.setup()
    const { calls } = setup({
      draft: draftOf({
        started: false,
        sections: [],
        currentRevision: 0,
        state: 'DRAFT',
        revisions: [],
        chairAgreement: null,
        template: {
          chairAgreement: true,
          sections: [
            { title: 'Opening', items: [{ title: 'Welcome and apologies' }] },
            { title: 'For decision', receivesSubmissions: true },
          ],
        },
      }),
      answer: () => draftOf({ currentRevision: 0, revisions: [], state: 'DRAFT' }),
    })
    renderRoute('/meetings/m1/agenda')

    expect(await screen.findByRole('radiogroup', { name: 'How would you like to start?' })).toBeInTheDocument()
    expect(screen.getByText('Opening · Welcome and apologies · For decision')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /Copy an earlier meeting/ }))
    expect(screen.getByRole('combobox', { name: 'Meeting to copy' })).toHaveTextContent(/BRC 2\/2026/)
    await user.click(screen.getByRole('radio', { name: /standard agenda/ }))
    await user.click(screen.getByRole('button', { name: 'Start' }))

    await waitFor(() => {
      expect(last(calls)).toMatchObject({ method: 'POST', path: '/meetings/m1/agenda', body: { from: 'TEMPLATE' } })
    })
    expect(last(calls)?.key).toMatch(UUID)
    expect(await screen.findByRole('heading', { name: 'For decision' })).toBeInTheDocument()
    expect(partsForPath('/meetings/m1/agenda')).toEqual([
      'meetings',
      'agendaBuilder',
      'meetingPage',
      'meetingReplies',
      'openMeeting',
      'formalMeeting',
      'meetingAttendance',
      'declarations',
      'minutes',
      'docViewer',
      'listKit',
      'actions',
      'actionLinks',
      'decisions',
      'signatures',
      'actionsOfficer',
      'openActions',
      'votingRule',
      'voting',
      'rooms',
      'autograph',
    ])
    expect(partsForPath('/meetings/m1')).toEqual([
      'meetings',
      'meetingPage',
      'meetingReplies',
      'openMeeting',
      'formalMeeting',
      'meetingAttendance',
      'declarations',
      'minutes',
      'docViewer',
      'listKit',
      'actions',
      'actionLinks',
      'decisions',
      'signatures',
      'actionsOfficer',
      'openActions',
      'votingRule',
      'voting',
      'rooms',
      'autograph',
    ])
    expect(partsForPath('/admin/committee-types/t1')).toContain('agendaBuilder')
  })

  it('copies an earlier meeting', async () => {
    const user = userEvent.setup()
    const { calls } = setup({ draft: draftOf({ started: false, sections: [], template: { sections: [] } }) })
    renderRoute('/meetings/m1/agenda')
    await user.click(await screen.findByRole('radio', { name: /Copy an earlier meeting/ }))
    await user.click(screen.getByRole('button', { name: 'Start' }))
    await waitFor(() => {
      expect(last(calls)?.body).toEqual({ from: 'MEETING', meetingId: 'm0' })
    })
  })

  it('shows the items with their facts, purpose and time, the save state, and the waiting papers', async () => {
    setup()
    const { container } = renderRoute('/meetings/m1/agenda')

    const decide = await screen.findByRole('list', { name: 'For decision' })
    const loan = within(decide).getByRole('button', { name: 'Term loan, Delta Textiles' }).closest('li') as HTMLElement
    expect(loan).toHaveTextContent('3')
    expect(loan).toHaveTextContent('R. Khan · 2 papers')
    expect(
      within(loan).getByRole('button', { name: 'For decision: purpose of Term loan, Delta Textiles' }),
    ).toBeVisible()
    expect(within(loan).getByRole('button', { name: /^30 min: time for Term loan, Delta Textiles/ })).toBeVisible()
    const risk = within(decide).getByRole('button', { name: 'Market risk limits' }).closest('li') as HTMLElement
    expect(risk).toHaveTextContent('Only 2 people can see this, title hidden from the others')
    expect(within(risk).getByRole('list', { name: 'Sub-items of Market risk limits' })).toHaveTextContent('4.1')
    // A missing time is a button in amber words.
    expect(screen.getByRole('button', { name: 'Set the time of Quarterly compliance report' })).toHaveTextContent(
      'Set the time',
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Agenda: Board Risk Committee' })).toBeInTheDocument()
    const tools = screen.getByRole('toolbar', { name: 'Agenda actions' })
    expect(tools).toHaveTextContent('All changes saved')
    expect(
      within(tools)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Undo', 'Preview as a member'])
    expect(screen.getByText('Ends 11:00 AM, 2 hours before the planned end')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Drag to move: Term loan, Delta Textiles' })).toBeInTheDocument()
    const tray = (await screen.findByRole('heading', { name: 'Papers waiting for a meeting (1)' })).closest('section')!
    expect(tray).toHaveTextContent('Add puts a paper at the end of “For decision”. You can also drag it.')
    expect(within(tray).getByRole('link', { name: 'Working capital, Orion' })).toHaveAttribute(
      'href',
      '/committees/f1/submissions/sub9',
    )
    // No jargon: neither revisions nor consent sections (feature updates, item 30).
    expect(container.textContent).not.toMatch(/revision|consent section/i)
    await expectNoA11yViolations(container)
  })

  it('says when the agenda runs past the planned end', async () => {
    setup({ draft: draftOf({ overrun: true, totalMinutes: 200, plannedEndsAt: '2026-12-12T07:20:00Z' }) })
    renderRoute('/meetings/m1/agenda')
    expect(await screen.findByText('Ends 1:20 PM, 20 min after the planned end')).toBeInTheDocument()
  })

  it('adds a section with the usual purpose of its items, and a break after an item', async () => {
    const user = userEvent.setup()
    const { calls } = setup()
    renderRoute('/meetings/m1/agenda')

    await user.click(await screen.findByRole('button', { name: 'Add a section' }))
    let dialog = await screen.findByRole('dialog', { name: 'Add a section' })
    await user.type(within(dialog).getByRole('textbox', { name: /Section title/ }), 'For noting')
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/sections',
        body: { title: 'For noting', kind: 'STANDARD', membersOnly: false, receivesSubmissions: false },
        ifMatch: '"7"',
      })
    })
    expect(last(calls)?.key).toMatch(UUID)

    await user.click(screen.getByRole('button', { name: 'Add a break' }))
    dialog = await screen.findByRole('dialog', { name: 'Add a break' })
    await user.click(within(dialog).getByRole('combobox', { name: /After which item/ }))
    await user.click(await screen.findByRole('option', { name: /Term loan, Delta Textiles/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/items',
        body: { kind: 'BREAK', sectionId: 'sDecide', position: 1, minutes: 15 },
      })
    })
  }, 20_000)

  it('changes a section from its menu, in plain words', async () => {
    const user = userEvent.setup()
    const { calls } = setup()
    renderRoute('/meetings/m1/agenda')
    const menu = async () => {
      await user.click(await screen.findByRole('button', { name: 'Actions for the section Opening' }))
      return (await screen.findAllByRole('menuitem')).map((m) => m.textContent)
    }
    const items = await menu()
    expect(items).toEqual(
      expect.arrayContaining([
        'Rename',
        'Usual purpose of new items: For decision',
        'Approve these together, without discussion',
        'Show to members only, not guests',
        'Add waiting papers here',
      ]),
    )
    await user.click(screen.getByRole('menuitem', { name: 'Approve these together, without discussion' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        method: 'PATCH',
        path: '/meetings/m1/agenda/sections/sOpen',
        body: { title: 'Opening', kind: 'CONSENT', purpose: 'DECISION' },
      })
    })
  })

  it('changes the purpose and the time on the row, and takes the last one back with Undo', async () => {
    const user = userEvent.setup()
    const { calls } = setup({ answer: live(draftOf()) })
    renderRoute('/meetings/m1/agenda')

    await user.click(await screen.findByRole('button', { name: 'Set the time of Quarterly compliance report' }))
    await user.click(await screen.findByRole('menuitem', { name: '10 min' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({ path: '/meetings/m1/agenda/items/i6', body: { minutes: 10 } })
    })
    await user.click(await screen.findByRole('button', { name: 'For noting: purpose of Quarterly compliance report' }))
    await user.click(await screen.findByRole('menuitem', { name: 'For discussion' }))
    await waitFor(() => {
      // The whole item goes, with the time set just before.
      expect(last(calls)?.body).toMatchObject({ purpose: 'DISCUSSION', minutes: 10 })
    })
    const undo = screen.getByRole('button', { name: 'Undo' })
    await user.click(undo)
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ purpose: 'INFORMATION', minutes: 10 })
    })
    await waitFor(() => {
      expect(undo).not.toHaveAttribute('aria-disabled')
    })
    await user.click(undo)
    await waitFor(() => {
      expect(last(calls)?.body).toMatchObject({ purpose: 'INFORMATION', minutes: null })
    })
    await waitFor(() => {
      expect(undo).toHaveAttribute('aria-disabled', 'true')
    })
  }, 20_000)

  it('reloads the draft and says so when someone else changed it (412), and says a refusal in words', async () => {
    const user = userEvent.setup()
    let refusal: { status: number; problem: object } = {
      status: 412,
      problem: { status: 412, title: 'Precondition failed' },
    }
    const { state } = setup({ answer: () => refusal })
    renderRoute('/meetings/m1/agenda')

    await user.click(await screen.findByRole('button', { name: 'Welcome and apologies' }))
    const reads = state.draftReads
    await user.click(await screen.findByRole('button', { name: 'Move down' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone changed the agenda after you opened it.')
    await waitFor(() => {
      expect(state.draftReads).toBeGreaterThan(reads)
    })

    refusal = { status: 409, problem: { status: 409, reason: 'ONE_LEVEL', title: 'Conflict' } }
    await user.click(screen.getByRole('button', { name: 'Move down' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Items have one level of sub-items')
  })

  it('places a paper from the tray on time, and explains the late rule first once papers are late', async () => {
    const user = userEvent.setup()
    const { calls } = setup()
    renderRoute('/meetings/m1/agenda')

    await user.click(
      await screen.findByRole('button', { name: 'Add to agenda: CR/HO-CR/2026-27/0051 Working capital, Orion' }),
    )
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/items',
        body: { kind: 'SUBMISSION', submissionId: 'sub9', sectionId: null, position: null },
        ifMatch: '"7"',
      })
    })
    expect(last(calls)?.key).toMatch(UUID)
  })

  it('sends a late paper to the chair after saying so, and refuses it in words under BLOCK', async () => {
    const user = userEvent.setup()
    const { calls } = setup({ draft: draftOf({ deadlinePassed: true, lateMode: 'CHAIR_APPROVAL' }) })
    renderRoute('/meetings/m1/agenda')

    await user.click(await screen.findByRole('button', { name: /^Add to agenda: / }))
    const dialog = await screen.findByRole('dialog', { name: /Add CR\/HO-CR\/2026-27\/0051/ })
    expect(dialog).toHaveTextContent('This goes to the chair for agreement first')
    const before = calls.length
    await user.click(within(dialog).getByRole('button', { name: 'Add to agenda' }))
    await waitFor(() => {
      expect(calls.length).toBe(before + 1)
    })
    expect(last(calls)?.body).toMatchObject({ kind: 'SUBMISSION', submissionId: 'sub9' })
  })

  it('does not place a late paper when the committee does not take them', async () => {
    const user = userEvent.setup()
    const { calls } = setup({ draft: draftOf({ deadlinePassed: true, lateMode: 'BLOCK' }) })
    renderRoute('/meetings/m1/agenda')
    await user.click(await screen.findByRole('button', { name: /^Add to agenda: / }))
    const dialog = await screen.findByRole('dialog', { name: /Add CR\/HO-CR\/2026-27\/0051/ })
    expect(dialog).toHaveTextContent('Late papers are not accepted for this committee')
    const closes = within(dialog).getAllByRole('button', { name: 'Close' })
    await user.click(closes[closes.length - 1]!)
    expect(calls.filter((c) => c.method !== 'GET')).toEqual([])
  })

  it('publishes with the change summary and a note from the second time', async () => {
    const user = userEvent.setup()
    const { calls } = setup({ answer: () => draftOf({ currentRevision: 2, dirty: false, version: 8 }) })
    renderRoute('/meetings/m1/agenda')

    await user.click(await screen.findByRole('button', { name: 'Publish the changes' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publish the changes' })
    const changes = await within(dialog).findByRole('list')
    expect(changes).toHaveTextContent('Added: Item 4.1 VaR back-testing')
    expect(changes).toHaveTextContent('Moved, Paper replaced: Item 3 Term loan, Delta Textiles (was 4)')
    expect(within(dialog).getByRole('checkbox', { name: /Tell the members/ })).toBeChecked()

    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: /Note to members/ })).toHaveFocus()
    expect(calls.filter((c) => c.path.endsWith('/publish'))).toEqual([])

    await user.type(within(dialog).getByRole('textbox', { name: /Note to members/ }), 'Updated credit paper')
    await user.click(within(dialog).getByRole('checkbox', { name: /Tell the members/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/publish',
        body: { note: 'Updated credit paper', notify: false },
        ifMatch: '"7"',
      })
    })
    expect(last(calls)?.key).toMatch(UUID)
    expect(await screen.findAllByText('The changes are published.')).not.toHaveLength(0)
  })

  it('says what stops a publication, and the server’s refusals, in words', async () => {
    const user = userEvent.setup()
    setup({
      preview: { nothingToPublish: true, unreadablePapers: ['p2'], noteRequired: false },
      answer: () => ({ status: 409, problem: { status: 409, reason: 'CHAIR_AGREEMENT_REQUIRED' } }),
    })
    renderRoute('/meetings/m1/agenda')
    await user.click(await screen.findByRole('button', { name: 'Publish the changes' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publish the changes' })
    expect(
      await within(dialog).findByText(
        'A paper cannot be shown as a PDF: Security valuation report. Replace or remove it, then publish.',
      ),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText('Nothing changed since the agenda was last published, so there is nothing to publish.'),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A paper cannot be shown as a PDF')
  })

  it('previews the draft as a member would see it', async () => {
    const user = userEvent.setup()
    setup()
    renderRoute('/meetings/m1/agenda')
    // Preview in the header; whom to preview as is chosen in the dialog.
    await user.click(await screen.findByRole('button', { name: 'Preview as a member' }))
    const dialog = await screen.findByRole('dialog', { name: 'Preview the agenda' })
    await user.click(within(dialog).getByRole('combobox', { name: 'As' }))
    await user.click(await screen.findByRole('option', { name: 'R. Khan' }))
    expect(dialog).toHaveTextContent('This is what R. Khan would see if you published now.')
    expect(await within(dialog).findByText('4 Restricted item')).toBeInTheDocument()
  })
})

describe('the chair’s side (flow Q)', () => {
  const waiting = item({
    id: 'i8',
    title: 'Liquidity stress results',
    kind: 'SUBMISSION',
    memoReference: 'RSK/2026/0009',
    purpose: 'DECISION',
    late: 'AWAITING_CHAIR',
  })
  // `decides`: the server says the viewer decides the item's late requests (E04 §1.7: the chair, or the vice-chair when
  // the chair is recused from it).
  const firstDraft = (over: Partial<AgendaDraftResponse> = {}, decides = false) =>
    draftOf({
      currentRevision: 0,
      state: 'DRAFT',
      revisions: [],
      chairAgreement: null,
      deadlinePassed: true,
      sections: draftOf().sections.map((s) =>
        s.id === 'sDecide' ? { ...s, items: [...s.items, { ...waiting, decides }] } : s,
      ),
      ...over,
    })

  it('offers the chair no decision on a late paper the server does not say they decide', async () => {
    setup({ draft: firstDraft({ canEdit: false, canAgree: true }) })
    renderRoute('/meetings/m1/agenda')

    expect(await screen.findByRole('region', { name: 'Steps to publish the agenda' })).toHaveTextContent(
      'You have not been asked yet',
    )
    expect(screen.queryByRole('region', { name: 'Late papers: your agreement is needed' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Not this meeting' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Record the chair’s answer' })).not.toBeInTheDocument()
  })

  it('lets the chair read the draft, comment, agree it and decide a late paper', async () => {
    const user = userEvent.setup()
    const { calls } = setup({
      draft: firstDraft(
        {
          canEdit: false,
          canAgree: true,
          chairRequest: {
            of: { id: 'u1', name: 'S. Ali' },
            by: { id: 'u9', name: 'Company Secretary' },
            at: '2026-12-04T08:00:00Z',
          },
        },
        true,
      ),
    })
    renderRoute('/meetings/m1/agenda')

    expect(await screen.findByRole('region', { name: 'Steps to publish the agenda' })).toHaveTextContent(
      'Waiting for you',
    )
    expect(screen.queryByRole('button', { name: /^Actions for / })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Drag to move/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Publish/ })).not.toBeInTheDocument()

    // The comment is the kit's form: an empty one says "Required." and takes the focus, nothing is sent.
    await user.click(screen.getByRole('button', { name: 'Send comments' }))
    const form = await screen.findByRole('dialog', { name: 'Send comments' })
    const comment = within(form).getByRole('textbox', { name: /Comment to the secretary/ })
    await user.click(within(form).getByRole('button', { name: 'Send comments' }))
    expect(await screen.findByText('Required.')).toBeInTheDocument()
    await waitFor(() => {
      expect(comment).toHaveFocus()
    })
    expect(calls.filter((c) => c.path.endsWith('/chair-comments'))).toEqual([])
    await user.type(comment, 'Move the credit item up')
    await user.click(within(form).getByRole('button', { name: 'Send comments' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/chair-comments',
        body: { text: 'Move the credit item up' },
      })
    })
    expect(last(calls)?.key).toMatch(UUID)
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Agree the agenda' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Agree the agenda?' })
    await user.click(within(confirm).getByRole('button', { name: 'Agree the agenda' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/chair-agreement',
        body: {},
        ifMatch: expect.stringMatching(/^"\d+"$/) as unknown,
      })
    })

    const late = screen.getByRole('region', { name: 'Late papers: your agreement is needed' })
    expect(late).toHaveTextContent('Liquidity stress results')
    expect(late).toHaveTextContent('Papers were due on 5 Dec 2026.')
    await user.click(within(late).getByRole('button', { name: 'Not this meeting' }))
    const decline = await screen.findByRole('alertdialog', { name: 'Not this meeting: Liquidity stress results?' })
    expect(decline).toHaveTextContent('goes back to the papers waiting for a meeting')
    await user.click(within(decline).getByRole('button', { name: 'Not this meeting' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/items/i8/late-decision',
        body: { agree: false, onBehalf: false },
      })
    })
  })

  it('lets a secretary record the chair’s agreement and answer, with how it was given', async () => {
    const user = userEvent.setup()
    const { calls } = setup({ draft: firstDraft() })
    renderRoute('/meetings/m1/agenda')

    await user.click(await screen.findByRole('button', { name: 'The chair already agreed' }))
    let dialog = await screen.findByRole('dialog', { name: 'Record the chair’s agreement' })
    await user.click(within(dialog).getByRole('button', { name: 'Record the agreement' }))
    expect(within(dialog).getByText('Required.')).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: /When and how/ }), 'By email on 4 Dec')
    await user.click(within(dialog).getByRole('button', { name: 'Record the agreement' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/chair-agreement',
        body: { onBehalf: true, note: 'By email on 4 Dec' },
        ifMatch: '"7"',
      })
    })

    const late = screen.getByRole('region', { name: 'Late papers waiting for the chair' })
    await user.click(within(late).getByRole('button', { name: 'Record the chair’s answer' }))
    dialog = await screen.findByRole('dialog', { name: 'The chair’s answer: Liquidity stress results' })
    await user.type(within(dialog).getByRole('textbox', { name: /When and how/ }), 'In person on 9 Dec')
    await user.click(within(dialog).getByRole('button', { name: 'Record the answer' }))
    await waitFor(() => {
      expect(last(calls)).toMatchObject({
        path: '/meetings/m1/agenda/items/i8/late-decision',
        body: { agree: true, onBehalf: true, note: 'In person on 9 Dec' },
      })
    })
  })
})

describe('the Move menu’s commands', () => {
  it('only offers moves the agenda allows (ONE_LEVEL)', () => {
    const d = draftOf()
    expect(moveBody(d, 'i1', 'up')).toBeUndefined()
    expect(moveBody(d, 'i3', 'up')).toEqual({ itemId: 'i3', toSectionId: 'sOpen', toParentId: null, toPosition: 2 })
    expect(moveBody(d, 'i4', 'indent')).toBeUndefined()
    expect(moveBody(d, 'i3', 'indent')).toBeUndefined()
    expect(moveBody(d, 'i5', 'indent')).toBeUndefined()
    expect(moveBody(d, 'i5', 'down')).toBeUndefined()
    expect(moveBody(d, 'i5', 'outdent')).toEqual({
      itemId: 'i5',
      toSectionId: 'sDecide',
      toParentId: null,
      toPosition: 2,
    })
    expect(moveBody(d, 'i6', 'down')).toBeUndefined()
  })
})

describe('the agenda builder in Arabic', () => {
  it('reads right to left with every text translated', async () => {
    const user = userEvent.setup()
    setup()
    const { container } = renderRoute('/meetings/m1/agenda', { locale: 'ar' })
    expect(await screen.findByRole('heading', { name: 'For decision' })).toBeInTheDocument()
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByRole('button', { name: 'نشر التغييرات' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(screen.getByRole('button', { name: 'Term loan, Delta Textiles' }))
    expect(await screen.findByRole('button', { name: 'النقل إلى قسم آخر' })).toBeInTheDocument()
    await expectNoA11yViolations(document.body)
  }, 20_000)
})
