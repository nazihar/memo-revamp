import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { HistoryAction, NoteEntryView, StampView } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { NoteRender } from './NoteRender'
import { NoteSheet } from './NoteSheet'
import { mentions, plainText, toNoteDoc, type NoteDoc } from './note-doc'
import { roundsOf } from './note-rounds'

const bob = { id: 'u2', name: 'Demo Head of Credit' }

const note = (over: Partial<NoteEntryView> = {}): NoteEntryView => ({
  id: 'n1',
  kind: 'COMMENT',
  round: 1,
  author: bob,
  body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Thanks.' }] }] } as never,
  text: 'Thanks.',
  createdAt: '2026-11-09T11:02:00Z',
  correctedBy: [],
  attachments: [],
  readableMemos: [],
  canCorrect: false,
  comments: [],
  ...over,
})

const stamp: StampView = {
  id: 's1',
  decision: 'APPROVE',
  round: 2,
  person: bob,
  decidedAt: '2026-11-09T14:20:00Z',
  factors: ['PASSWORD', 'TOTP'],
  secondFactorAgeSeconds: 125,
  stepUpRequired: true,
  documentNumber: 2,
  documentHash: '3f9a1c07',
}

describe('note format', () => {
  it('keeps exactly the format: Tiptap extras, empty texts and unknown nodes are dropped', () => {
    const doc = toNoteDoc({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { textAlign: 'left' },
          content: [
            { type: 'text', text: 'See ', marks: [{ type: 'bold' }] },
            {
              type: 'text',
              text: 'policy',
              marks: [
                {
                  type: 'link',
                  attrs: { href: 'https://bank.example', target: '_blank', rel: 'noopener', class: null },
                },
              ],
            },
            { type: 'mention', attrs: { id: 'u2', label: 'Demo Head of Credit', mentionSuggestionChar: '@' } },
            { type: 'text', text: '' },
          ],
        },
        { type: 'image', attrs: { src: 'https://x.example/a.png' } },
      ],
    })
    expect(doc).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'See ', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'policy', marks: [{ type: 'link', attrs: { href: 'https://bank.example' } }] },
            { type: 'mention', attrs: { id: 'u2', label: 'Demo Head of Credit' } },
          ],
        },
      ],
    })
    expect(plainText(doc)).toBe('See policy@Demo Head of Credit')
    expect(mentions(doc)).toEqual(['u2'])
  })
})

describe('note rendering', () => {
  it('draws text as text, opens https links safely, and hides memos the reader may not open', () => {
    const doc: NoteDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '<b>not bold</b> ' },
            { type: 'text', text: 'policy', marks: [{ type: 'link', attrs: { href: 'https://bank.example/p' } }] },
            { type: 'text', text: ' ' },
            { type: 'memoRef', attrs: { id: 'm9', label: 'M-2026-00007' } },
          ],
        },
      ],
    }
    renderWithProviders(<NoteRender doc={doc} />)
    expect(screen.getByText(/<b>not bold<\/b>/)).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'policy' })
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.getByText('Memo (restricted)')).toBeInTheDocument()
    expect(screen.queryByText('M-2026-00007')).not.toBeInTheDocument()
  })
})

describe('note sheet', () => {
  it('puts a decision and its remark in one stamp, repeats nothing, and lists rounds and entries newest first', () => {
    const remark = note({ id: 'n2', kind: 'REMARK', actionKind: 'APPROVE', round: 2, createdAt: stamp.decidedAt })
    const event: HistoryAction & { round: number } = {
      seq: 9,
      kind: 'REASSIGN',
      round: 1,
      actor: { id: 'u9', name: 'Admin' },
      occurredAt: '2026-11-08T09:00:00Z',
      to: [],
      details: {},
    }
    const decided: HistoryAction & { round: number } = {
      ...event,
      seq: 10,
      kind: 'APPROVE',
      round: 2,
      actor: bob,
      occurredAt: stamp.decidedAt,
    }
    const rounds = roundsOf([note(), remark], [stamp], [event, decided])
    expect(rounds.map(([r]) => r)).toEqual([2, 1])
    const [, second] = rounds[0] ?? [0, []]
    expect(second).toHaveLength(1)
    expect(second[0]).toMatchObject({ kind: 'stamp', remark: { id: 'n2' } })
    const [, first] = rounds[1] ?? [0, []]
    expect(first.map((i) => i.kind)).toEqual(['note', 'event'])
  })

  it('on a draft, with no workflow round yet, the notes are in the current round', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos/m1/notes`, () => HttpResponse.json({ entries: [note()], canWrite: true })),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/approvals`, () => HttpResponse.json([])),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () => HttpResponse.json([])),
    )
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    const round = await screen.findByRole('region', { name: 'Round 1' })
    expect(within(round).getByText('Current round')).toBeInTheDocument()
    expect(screen.queryByText(/Earlier round/)).not.toBeInTheDocument()
  })

  it('says when a face or fingerprint on a phone confirmed a decision', async () => {
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: false })),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/approvals`, () =>
        HttpResponse.json([{ ...stamp, factors: ['BIOMETRIC', 'PASSWORD', 'TOTP'] }]),
      ),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () =>
        HttpResponse.json([{ round: 2, current: true, actions: [] }]),
      ),
    )
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    expect(
      await screen.findByText(
        'Authenticated with a face or fingerprint on a connected phone, verified 2 minutes before',
      ),
    ).toBeInTheDocument()
  })

  it('shows how a decision was authenticated; an auditor verifies the records, and others are not offered it', async () => {
    const user = userEvent.setup()
    server.use(
      accessHandler(['audit.read']),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/notes`, () => HttpResponse.json({ entries: [], canWrite: false })),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/approvals`, () => HttpResponse.json([stamp])),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () =>
        HttpResponse.json([{ round: 2, current: true, actions: [] }]),
      ),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/approvals/check`, () =>
        HttpResponse.json({ ok: true, checkedAt: '2026-11-15T10:00:00Z', problems: [] }),
      ),
    )
    const auditor = renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    const box = await screen.findByRole('article', { name: /Demo Head of Credit/ })
    expect(
      within(box).getByText(/Authenticated with password and authenticator, verified 2 minutes before/),
    ).toBeInTheDocument()
    expect(within(box).getByText('Document version 2')).toBeInTheDocument()
    expect(within(box).queryByText(/3f9a1c07/)).not.toBeInTheDocument()
    expect(within(box).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Write a note' })).not.toBeInTheDocument()

    expect(within(box).getByText('Approved · authenticated')).toBeInTheDocument()

    // One button for the sheet; the check runs as the dialog opens and says what it found.
    await user.click(await screen.findByRole('button', { name: 'Verify approval records' }))
    const dialog = await screen.findByRole('dialog', { name: 'Verify approval records' })
    expect(await within(dialog).findByText(/match what was approved/)).toHaveAttribute('role', 'status')
    auditor.unmount()

    server.use(accessHandler([]))
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    await screen.findByRole('article', { name: /Demo Head of Credit/ })
    expect(screen.queryByRole('button', { name: 'Verify approval records' })).not.toBeInTheDocument()
  })
})

/** The three reads of the sheet, for memo m1. */
function sheetReads({
  entries = [note()],
  canWrite = true,
  stamps = [],
  history = [{ round: 1, current: true, actions: [] }],
}: {
  entries?: NoteEntryView[]
  canWrite?: boolean
  stamps?: StampView[]
  history?: { round: number; current: boolean; actions: HistoryAction[] }[]
} = {}) {
  server.use(
    http.get(`${API_ORIGIN}/api/v1/memos/m1/notes`, () => HttpResponse.json({ entries, canWrite })),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/approvals`, () => HttpResponse.json(stamps)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/history`, () => HttpResponse.json(history)),
    http.get(`${API_ORIGIN}/api/v1/memos/m1/notes/draft`, () => new HttpResponse(null, { status: 204 })),
  )
}

const text = (t: string): NoteDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }],
})

describe('note sheet (redesign E05 T16)', () => {
  it('over two rounds, the earlier round says its approvals no longer count', async () => {
    sheetReads({
      entries: [note({ id: 'n1', round: 1 }), note({ id: 'n2', round: 2, createdAt: '2026-11-12T09:00:00Z' })],
      history: [
        { round: 1, current: false, actions: [] },
        { round: 2, current: true, actions: [] },
      ],
    })
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    const second = await screen.findByRole('region', { name: 'Round 2' })
    const first = screen.getByRole('region', { name: 'Round 1' })
    expect(within(second).getByText('Current round')).toBeInTheDocument()
    expect(within(first).getByText('Earlier round: its approvals no longer count')).toBeInTheDocument()
    // Rounds newest first.
    expect(second.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      screen.getByText('Newest first. Entries cannot be edited; a correction is added as a new note.'),
    ).toBeInTheDocument()
  })

  it('on a finished memo the sheet is read-only, and its last round is the final one', async () => {
    sheetReads({
      history: [
        { round: 1, current: false, actions: [] },
        { round: 2, current: true, actions: [] },
      ],
      entries: [note({ id: 'n1', round: 1 }), note({ id: 'n2', round: 2 })],
    })
    renderWithProviders(<NoteSheet memoId="m1" stage="ended" onChanged={() => undefined} />)
    expect(
      await screen.findByText('Newest first. Read-only: nothing can be added to a finished memo.'),
    ).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Round 2' })).getByText('Final round')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Write a note' })).not.toBeInTheDocument()
  })

  it('a returned memo’s round says it is back with the reader', async () => {
    sheetReads()
    renderWithProviders(<NoteSheet memoId="m1" stage="returnedToYou" onChanged={() => undefined} />)
    const round = await screen.findByRole('region', { name: 'Round 1' })
    expect(within(round).getByText('Returned to you')).toBeInTheDocument()
  })

  it('puts a correction straight under the note it corrects, which is marked Corrected', async () => {
    const original = note({ id: 'n1', correctedBy: ['n3'], createdAt: '2026-11-09T10:00:00Z' })
    const later = note({ id: 'n2', body: text('Later note') as never, createdAt: '2026-11-09T12:00:00Z' })
    const correction = note({
      id: 'n3',
      kind: 'CORRECTION',
      correctsId: 'n1',
      body: text('Corrected words') as never,
      reason: 'The cover was misread',
      createdAt: '2026-11-09T11:00:00Z',
    })
    const [[, items] = [0, []]] = roundsOf([original, later, correction], [], [])
    expect(items.map((i) => (i.kind === 'note' ? i.note.id : ''))).toEqual(['n2', 'n1', 'n3'])

    sheetReads({ entries: [original, later, correction] })
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    const mark = await screen.findByRole('link', { name: 'Corrected ↓' })
    expect(mark).toHaveAttribute('href', '#note-n3')
    expect(screen.getByText('Correction of an earlier note')).toBeInTheDocument()
    // The reason is a field of its own, shown on the correction's row.
    expect(screen.getByText('The cover was misread').closest('p')).toHaveTextContent('Reason: The cover was misread')
  })

  it('shows the comments sent with a decision and with a note, with their page, version and way to the page', async () => {
    const sentComment = {
      id: 'k1',
      versionId: 'v3',
      version: 3,
      page: 1,
      type: 'HIGHLIGHT' as const,
      colour: 'YELLOW' as const,
      quote: 'Security cover is 104%',
      text: 'When was the new valuation done?',
    }
    sheetReads({
      stamps: [{ ...stamp, round: 1 }],
      entries: [
        // An approval with comments and no remark of its own.
        note({
          id: 'action-4',
          kind: 'REMARK',
          actionKind: 'APPROVE',
          text: '',
          body: { type: 'doc', content: [] } as never,
          comments: [sentComment, { ...sentComment, id: 'k2', page: 2, quote: null, text: 'Add the accounts.' }],
        }),
        note({ id: 'n9', comments: [{ ...sentComment, id: 'k3' }] }),
      ],
    })
    // "Show on the page" is a link, so the sheet needs the router the app has.
    const router = createRouter({
      routeTree: createRootRoute({ component: () => <NoteSheet memoId="m1" onChanged={() => undefined} /> }),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    const { container } = renderWithProviders(<RouterProvider router={router} />)
    const approval = await screen.findByRole('article', { name: 'Demo Head of Credit · Approved' })
    const comments = within(within(approval).getByRole('list', { name: 'Comments on the document' })).getAllByRole(
      'listitem',
    )
    expect(comments.map((c) => c.textContent)).toEqual([
      'Comment 1 · Page 1 · Version 3Show on the page“Security cover is 104%”When was the new valuation done?',
      'Comment 2 · Page 2 · Version 3Show on the pageAdd the accounts.',
    ])
    const show = within(comments[1]!).getByRole('link', { name: 'Show on the page' })
    expect(show).toHaveAttribute('href', '/memos/m1/document?mode=view&comment=k2')
    expect(show).toHaveAccessibleDescription('Comment 2 · Page 2 · Version 3')
    expect(screen.getByRole('article', { name: 'Demo Head of Credit · Comment' })).toHaveTextContent(
      'Comment 1 · Page 1',
    )
    await expectNoA11yViolations(container)
  })

  it('sends the comments ticked with a new note, and offers none with a correction', async () => {
    const user = userEvent.setup()
    const posted: Record<string, unknown>[] = []
    sheetReads({ entries: [note({ canCorrect: true })] })
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos/m1/marks`, () =>
        HttpResponse.json({
          marks: [
            {
              id: 'a',
              type: 'NOTE',
              colour: 'GREEN',
              versionId: 'v3',
              version: 3,
              page: 1,
              deleted: false,
              sent: false,
              body: { point: [1, 1], text: 'Please add the 2025 accounts.' },
              updatedAt: '2026-12-16T08:00:00Z',
            },
          ],
        }),
      ),
      http.get(`${API_ORIGIN}/api/v1/memos/m1/notes/draft`, () =>
        HttpResponse.json({ body: text('See my comment.'), version: 1, updatedAt: '2026-12-16T08:00:00Z' }),
      ),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/notes`, async ({ request }) => {
        posted.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json(note({ id: 'n2' }), { status: 201 })
      }),
    )
    renderWithProviders(<NoteSheet memoId="m1" documentVersion={3} onChanged={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'More actions for this note' }))
    await user.click(await screen.findByRole('menuitem', { name: /^Correct/ }))
    const correcting = await screen.findByRole('dialog', { name: /^Correction of your note/ })
    expect(within(correcting).queryByRole('checkbox')).not.toBeInTheDocument()
    await user.click(within(correcting).getByRole('button', { name: 'Cancel' }))

    await user.click(await screen.findByRole('button', { name: 'Write a note' }))
    const dialog = await screen.findByRole('dialog', { name: 'Write a note' })
    const box = await within(dialog).findByRole('checkbox', { name: /Please add the 2025 accounts/ })
    expect(box).not.toBeChecked()
    await user.click(box)
    await within(dialog).findByText('See my comment.')
    await user.click(within(dialog).getByRole('button', { name: 'Post note' }))
    await vi.waitFor(() => {
      expect(posted).toHaveLength(1)
    })
    expect(posted[0]).toMatchObject({ commentIds: ['a'] })
  }, 20_000)

  it('says when the sheet could not be loaded, and that the rest of the memo is fine', async () => {
    sheetReads()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos/m1/notes`, () =>
        HttpResponse.json({ status: 500, title: 'Error', correlationId: 'c0ffee12' }, { status: 500 }),
      ),
    )
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The note sheet could not be loaded.')
    expect(alert).toHaveTextContent('The rest of the memo is fine.')
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('write a note (redesign E05 T16)', () => {
  it('validates with the kit: an empty note is refused under the field', async () => {
    const user = userEvent.setup()
    sheetReads()
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Write a note' }))
    const dialog = await screen.findByRole('dialog', { name: 'Write a note' })
    const editor = await within(dialog).findByRole('textbox', { name: 'Note' })
    await user.click(within(dialog).getByRole('button', { name: 'Post note' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    expect(editor).toHaveAttribute('aria-invalid', 'true')
  })

  it('checks a link’s address in the editor, without a form inside the dialog’s form (owner feedback 2026-12-19)', async () => {
    const user = userEvent.setup()
    sheetReads()
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Write a note' }))
    const dialog = await screen.findByRole('dialog', { name: 'Write a note' })
    await within(dialog).findByRole('textbox', { name: 'Note' })
    await user.click(within(dialog).getByRole('button', { name: 'Link' }))
    const address = within(dialog).getByRole('textbox', { name: 'Web address (https://…)' })
    expect(dialog.querySelector('form form')).toBeNull()
    await user.clear(address)
    await user.type(address, 'http://bank.example{Enter}')
    expect(address).toHaveAccessibleDescription('Not a web address. Start it with https://.')
    expect(address).toHaveAttribute('aria-invalid', 'true')
    // Enter checked the address; it did not post the note.
    expect(within(dialog).queryByText('Required.')).toBeNull()
    await user.clear(address)
    expect(address).toHaveAccessibleDescription('Required.')
    await user.type(address, 'https://bank.example')
    expect(address).not.toHaveAttribute('aria-invalid')
    await user.click(within(dialog).getByRole('button', { name: 'Add link' }))
    expect(within(dialog).queryByRole('textbox', { name: 'Web address (https://…)' })).toBeNull()
  })

  it('keeps the editor’s place while the draft loads, so the buttons do not move (E10 T1)', async () => {
    const user = userEvent.setup()
    let answer: () => void = () => undefined
    const answered = new Promise<void>((resolve) => (answer = resolve))
    sheetReads()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos/m1/notes/draft`, async () => {
        await answered
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Write a note' }))
    const dialog = await screen.findByRole('dialog', { name: 'Write a note' })
    // The editor's empty frame, hidden from assistive technology: its toolbar row, its box and its count line.
    const frame = () => dialog.querySelector('[aria-hidden="true"]:has(> .min-h-28)')
    expect(frame()?.children).toHaveLength(3)
    expect(within(dialog).queryByRole('textbox', { name: 'Note' })).not.toBeInTheDocument()
    answer()
    expect(await within(dialog).findByRole('textbox', { name: 'Note' })).toBeInTheDocument()
    expect(frame()).toBeNull()
  })

  it('starts from the saved draft, which posts unchanged', async () => {
    const user = userEvent.setup()
    let posted: unknown
    sheetReads()
    server.use(
      http.get(`${API_ORIGIN}/api/v1/memos/m1/notes/draft`, () =>
        HttpResponse.json({ body: text('Kept from before'), version: 4, updatedAt: '2026-11-09T09:30:00Z' }),
      ),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/notes`, async ({ request }) => {
        posted = await request.json()
        return HttpResponse.json(note({ id: 'n9' }))
      }),
    )
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Write a note' }))
    const dialog = await screen.findByRole('dialog', { name: 'Write a note' })
    expect(await within(dialog).findByText('Kept from before')).toBeInTheDocument()
    expect(within(dialog).getByText(/^Draft saved .* only you can see it$/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Post note' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(posted).toMatchObject({ body: text('Kept from before'), correctsId: null })
  })

  it('saves the draft a few seconds after a change', async () => {
    const user = userEvent.setup()
    const saved: unknown[] = []
    sheetReads()
    server.use(
      http.put(`${API_ORIGIN}/api/v1/memos/m1/notes/draft`, async ({ request }) => {
        saved.push(await request.json())
        return HttpResponse.json({ body: text('Draft words'), version: 1, updatedAt: '2026-11-09T09:30:00Z' })
      }),
    )
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Write a note' }))
    const dialog = await screen.findByRole('dialog', { name: 'Write a note' })
    await user.type(await within(dialog).findByRole('textbox', { name: 'Note' }), 'Draft words')
    await waitFor(() => {
      expect(saved).toHaveLength(1)
    })
    expect(saved[0]).toMatchObject({ body: text('Draft words') })
    expect(await within(dialog).findByText(/^Draft saved .* only you can see it$/)).toBeInTheDocument()
  }, 15_000)

  it('Share and mention: someone mentioned cannot see the memo, so it is shared with a reason and the note posted', async () => {
    const user = userEvent.setup()
    const shares: unknown[] = []
    let posts = 0
    sheetReads()
    server.use(
      http.post(`${API_ORIGIN}/api/v1/memos/m1/notes`, () => {
        posts += 1
        if (posts === 1) {
          return HttpResponse.json(
            {
              status: 400,
              title: 'Bad request',
              errors: [
                { field: 'mentions.u7', code: 'MENTION_NO_ACCESS', message: 'Demo Auditor cannot see this memo.' },
              ],
            },
            { status: 400 },
          )
        }
        return HttpResponse.json(note({ id: 'n9' }))
      }),
      http.post(`${API_ORIGIN}/api/v1/memos/m1/shares`, async ({ request }) => {
        shares.push(await request.json())
        return HttpResponse.json({})
      }),
    )
    renderWithProviders(<NoteSheet memoId="m1" onChanged={() => undefined} />)
    await user.click(await screen.findByRole('button', { name: 'Write a note' }))
    const dialog = await screen.findByRole('dialog', { name: 'Write a note' })
    await user.type(await within(dialog).findByRole('textbox', { name: 'Note' }), 'Please look')
    await user.click(within(dialog).getByRole('button', { name: 'Post note' }))
    expect(
      await within(dialog).findByText('Demo Auditor cannot see this memo. Share it with them?'),
    ).toBeInTheDocument()

    // The reason is required, through the kit.
    await user.click(within(dialog).getByRole('button', { name: 'Share and mention' }))
    expect(await within(dialog).findByRole('textbox', { name: /Reason for sharing/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(shares).toHaveLength(0)

    await user.type(within(dialog).getByRole('textbox', { name: /Reason for sharing/ }), 'Audit review')
    await user.click(within(dialog).getByRole('button', { name: 'Share and mention' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(shares).toEqual([{ userId: 'u7', reason: 'Audit review' }])
    expect(posts).toBe(2)
  })

  it('Correct posts a correction under an own note, with its reason', async () => {
    const user = userEvent.setup()
    let posted: { body: NoteDoc; correctsId: string; reason: string | null } | undefined
    const own = note({ id: 'n1', canCorrect: true, body: text('Cover of 1.2×') as never, text: 'Cover of 1.2×' })
    sheetReads({ entries: [own] })
    server.use(
      http.post(`${API_ORIGIN}/api/v1/memos/m1/notes`, async ({ request }) => {
        posted = (await request.json()) as typeof posted
        return HttpResponse.json(note({ id: 'n2', kind: 'CORRECTION', correctsId: 'n1' }))
      }),
    )
    const changed = vi.fn()
    renderWithProviders(<NoteSheet memoId="m1" onChanged={changed} />)
    await user.click(await screen.findByRole('button', { name: 'More actions for this note' }))
    await user.click(await screen.findByRole('menuitem', { name: /Correct/ }))
    const dialog = await screen.findByRole('dialog', { name: /^Correction of your note of / })
    expect(
      within(dialog).getByText('Notes cannot be edited. The correction appears under the original.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Your note')).toBeInTheDocument()

    // The corrected note starts from the original; the reason is required.
    const editor = await within(dialog).findByRole('textbox', { name: 'Note' })
    expect(editor).toHaveTextContent('Cover of 1.2×')
    await user.click(within(dialog).getByRole('button', { name: 'Post note' }))
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    expect(posted).toBeUndefined()

    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Wrong report')
    await user.click(within(dialog).getByRole('button', { name: 'Post note' }))
    await waitFor(() => {
      expect(changed).toHaveBeenCalled()
    })
    expect(posted?.correctsId).toBe('n1')
    // The reason goes in its own field; the corrected note is the note alone.
    expect(posted?.reason).toBe('Wrong report')
    expect(plainText(posted?.body ?? { type: 'doc', content: [] })).not.toContain('Reason')
  })
})
