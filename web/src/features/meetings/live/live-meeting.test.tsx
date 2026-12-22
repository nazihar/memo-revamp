import { QueryClient, useQueryClient } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AttendanceResponse,
  ItemNoteResponse,
  ItemProgressResponse,
  MeetingResponse,
  MemberAgendaResponse,
  MemberItemResponse,
} from '@/api/generated/types.gen'
import { NotesBox } from '@/features/decisions/NotesBox'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { LiveHints } from '@/lib/live/hints'
import { LiveContext, LiveStore } from '@/lib/live/live'
import { API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { AgendaView } from '../page/AgendaView'
import { FollowChip, FollowSwitch } from './Follow'
import { LiveMeetingProvider } from './LiveMeeting'
import { LiveStatus } from './LiveStatus'
import { PresenterStrip } from './PresenterStrip'

const API = `${API_ORIGIN}/api/v1`

/** MCC 12/2026, in progress (board B8's sample). */
const meeting = {
  id: 'm1',
  forumId: 'f1',
  forumCode: 'MCC',
  forumName: 'Management Credit Committee',
  kind: 'ORDINARY',
  label: 'MCC 12/2026',
  status: 'IN_PROGRESS',
  canManage: true,
  relation: 'OFFICER',
  timeZone: 'Asia/Dhaka',
  startsAt: '2026-11-18T03:00:00Z',
  endsAt: '2026-11-18T04:30:00Z',
  localStartsAt: '2026-11-18T09:00:00',
  localEndsAt: '2026-11-18T10:30:00',
  mode: 'IN_PERSON',
  classificationId: 'c1',
  guests: [],
  typeVersion: 3,
  version: 7,
} satisfies MeetingResponse

const member: MeetingResponse = { ...meeting, canManage: false, relation: 'MEMBER' }
const chair: MeetingResponse = { ...meeting, canManage: false, relation: 'OFFICER' }

const item = (id: string, number: string, title: string, extra: Partial<MemberItemResponse> = {}) =>
  ({
    id,
    number,
    title,
    kind: 'ITEM',
    access: 'FULL',
    late: 'NONE',
    purpose: 'DECISION',
    changes: [],
    papers: [],
    presenters: [],
    subItems: [],
    ...extra,
  }) satisfies MemberItemResponse

const agenda = (recusedFrom?: string): MemberAgendaResponse => ({
  meetingId: 'm1',
  status: 'IN_PROGRESS',
  startsAt: meeting.startsAt,
  endsAt: meeting.endsAt,
  timeZone: 'Asia/Dhaka',
  revision: 2,
  latestRevision: 2,
  publishedAt: '2026-11-17T06:00:00Z',
  preview: false,
  lastSeenRevision: 2,
  sections: [
    {
      id: 's1',
      title: 'For decision',
      kind: 'STANDARD',
      membersOnly: false,
      items: [
        item('i4', '4', 'Action taken report'),
        item('i5', '5', 'Credit facility, ABC Ltd', recusedFrom === 'i5' ? { recused: true, access: 'TITLE' } : {}),
        item('ib', '', 'Break', { kind: 'BREAK', number: null }),
        item('i6', '6', 'Jamuna Steel Mills'),
      ],
    },
  ],
})

const progress = (itemId: string, seq: number, by?: ItemProgressResponse['by']): ItemProgressResponse => ({
  itemId,
  seq,
  startedAt: '2026-11-18T03:57:00Z',
  by: by ?? { name: 'Nasrin Akter', role: 'SECRETARY' },
})

/** The register as the server answers it: the item in progress (it moves when [state].current changes). */
interface Backend {
  current: ItemProgressResponse | null
  mine: 'PRESENT' | 'EXPECTED'
  /** The server's presenter rule for the viewer (false unless set). */
  canPresent?: boolean
  /** In what capacity the viewer presents (with canPresent). */
  presentingAs?: AttendanceResponse['presentingAs']
  /** The viewer would preside but is recused from the item in progress. */
  presidingRecused?: boolean
  moves: { itemId: string; ifMatch: string | null }[]
  /** The next move is refused with this problem. */
  refuse?: object
}

function backend(state: Backend) {
  server.use(
    sessionHandler(signedInSession()),
    csrfHandler(),
    http.get(`${API}/meetings/m1/attendance`, () =>
      HttpResponse.json<AttendanceResponse>({
        meetingId: 'm1',
        status: 'IN_PROGRESS',
        canRecord: false,
        correcting: false,
        canPresent: state.canPresent ?? false,
        ...(state.presentingAs ? { presentingAs: state.presentingAs } : {}),
        presidingRecused: state.presidingRecused ?? false,
        counts: { inPerson: 3, remote: 0, apologies: 0, expected: 2, left: 0, absent: 0, total: 5 },
        itemInProgress: state.current,
        mine: {
          userId: 'u1',
          name: 'Abdul Kader',
          capacity: 'MEMBER',
          state: state.mine,
          counted: true,
          joinedLate: false,
          leftEarly: false,
          version: 1,
        },
      }),
    ),
    http.post(`${API}/meetings/m1/progress`, async ({ request }) => {
      const body = (await request.json()) as { itemId: string }
      state.moves.push({ itemId: body.itemId, ifMatch: request.headers.get('If-Match') })
      if (state.refuse) {
        const problem = state.refuse
        state.refuse = undefined
        return HttpResponse.json(problem, { status: (problem as { status: number }).status })
      }
      state.current = progress(body.itemId, (state.current?.seq ?? 0) + 1, { name: 'Abdul Kader', role: 'CHAIR' })
      return HttpResponse.json<ItemProgressResponse>(state.current)
    }),
  )
}

/** Grabs the page's query client, so a test can deliver what a live hint does (a refetch). */
function Client({ onClient }: { onClient: (client: QueryClient) => void }) {
  const client = useQueryClient()
  useEffect(() => {
    onClient(client)
  }, [client, onClient])
  return null
}

let client: QueryClient | undefined
const grab = (c: QueryClient) => {
  client = c
}

/** What `meeting.progress` does: the register is read again. */
async function hint() {
  await act(async () => {
    await client?.invalidateQueries()
  })
}

function show(m: MeetingResponse, a: MemberAgendaResponse = agenda(), paperOpen = false) {
  return renderWithProviders(
    <CatalogueGate parts={['meetingPage', 'meetingAttendance', 'declarations']}>
      <Client onClient={grab} />
      <LiveMeetingProvider meeting={m} agenda={a} paperOpen={paperOpen}>
        <PresenterStrip />
        <FollowSwitch />
        <AgendaView agenda={a} latest />
        <FollowChip />
      </LiveMeetingProvider>
    </CatalogueGate>,
  )
}

const strip = () => screen.findByRole('region', { name: 'The item in progress' })
const card = (title: string) => {
  const li = screen
    .getAllByRole('heading', { level: 4 })
    .find((h) => h.textContent.includes(title))
    ?.closest('li')
  if (!li) throw new Error('no item')
  return li
}

const scrolled: string[] = []

beforeEach(() => {
  scrolled.length = 0
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
    scrolled.push(this.getAttribute('data-agenda-item') ?? '')
  })
})

afterEach(() => {
  client = undefined
})

describe('the presenter strip (E07 T6, board B8)', () => {
  it('moves the meeting on with Next and Previous, from the keyboard, each move after the one on screen', async () => {
    const user = userEvent.setup()
    const state: Backend = { current: progress('i5', 3), mine: 'EXPECTED', moves: [] }
    backend(state)
    const { container } = show(meeting)

    const region = await strip()
    expect(await within(region).findByText('Now: item 5 — Credit facility, ABC Ltd')).toBeInTheDocument()
    expect(within(region).getByText('Moved by Nasrin Akter, 9:57 AM')).toBeInTheDocument()
    // The item in progress is marked; a presenter can make any other item current.
    expect(card('Credit facility')).toHaveAttribute('aria-current', 'step')
    expect(within(card('Credit facility')).getByText('Now')).toBeInTheDocument()
    expect(within(card('Credit facility')).queryByRole('button', { name: /current item/ })).not.toBeInTheDocument()
    expect(within(card('Jamuna')).getByRole('button', { name: 'Make item 6 the current item' })).toBeInTheDocument()
    await expectNoA11yViolations(container)

    // Next item, by the keyboard: the break is not an item the meeting is in.
    const next = within(region).getByRole('button', { name: 'Next item' })
    next.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(within(region).getByText('Now: item 6 — Jamuna Steel Mills')).toBeInTheDocument()
    })
    expect(state.moves).toEqual([{ itemId: 'i6', ifMatch: '"3"' }])
    expect(within(region).getByText('Moved by you, 9:57 AM')).toBeInTheDocument()
    expect(card('Jamuna')).toHaveAttribute('aria-current', 'step')
    // The last item: Next stays where it is, focusable but disabled; focus never left it.
    expect(next).toHaveFocus()
    expect(next).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Enter}')
    expect(state.moves).toHaveLength(1)

    await user.tab({ shift: true })
    expect(within(region).getByRole('button', { name: 'Previous item' })).toHaveFocus()
    await user.keyboard('{Enter}')
    await waitFor(() => {
      expect(within(region).getByText('Now: item 5 — Credit facility, ABC Ltd')).toBeInTheDocument()
    })
    expect(state.moves[1]).toEqual({ itemId: 'i5', ifMatch: '"4"' })
    // A presenter does not follow: the page did not move under them.
    expect(scrolled).toEqual([])
  })

  it('puts focus on the item made current (its button is gone), not the top of the page', async () => {
    const user = userEvent.setup()
    const state: Backend = { current: progress('i5', 3), mine: 'EXPECTED', moves: [] }
    backend(state)
    show(meeting)
    const region = await strip()
    await within(region).findByText('Now: item 5 — Credit facility, ABC Ltd')
    await user.click(within(card('Jamuna')).getByRole('button', { name: 'Make item 6 the current item' }))
    await waitFor(() => {
      expect(card('Jamuna')).toHaveFocus()
    })
    expect(within(card('Jamuna')).queryByRole('button', { name: /current item/ })).not.toBeInTheDocument()
    expect(state.moves).toEqual([{ itemId: 'i6', ifMatch: '"3"' }])
  })

  it('starts the meeting at its first item', async () => {
    const user = userEvent.setup()
    const state: Backend = { current: null, mine: 'EXPECTED', moves: [] }
    backend(state)
    show(meeting)
    const region = await strip()
    expect(await within(region).findByText('No item is in progress yet.')).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Previous item' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(within(region).getByRole('button', { name: 'Next item' }))
    await waitFor(() => {
      expect(state.moves).toEqual([{ itemId: 'i4', ifMatch: '"0"' }])
    })
  })

  it('says who moved first when a move comes too late, and shows where the meeting is', async () => {
    const user = userEvent.setup()
    const state: Backend = { current: progress('i5', 3), mine: 'EXPECTED', moves: [] }
    backend(state)
    show(meeting)
    const region = await strip()
    await within(region).findByText('Now: item 5 — Credit facility, ABC Ltd')
    // Meanwhile the chair moved to item 6.
    state.current = progress('i6', 4, { name: 'Abdul Kader', role: 'CHAIR' })
    state.refuse = { status: 409, reason: 'PROGRESS_MOVED', title: 'Conflict', seq: 4, itemId: 'i6' }
    await user.click(within(card('Action taken')).getByRole('button', { name: 'Make item 4 the current item' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The chair moved to item 6.')
    expect(alert).toHaveTextContent('Your move was not made. The strip shows item 6.')
    expect(within(region).getByText('Now: item 6 — Jamuna Steel Mills')).toBeInTheDocument()
    expect(within(region).getByText('Moved by the chair, 9:57 AM')).toBeInTheDocument()
    expect(state.moves).toEqual([{ itemId: 'i4', ifMatch: '"3"' }])
    // The next move goes after the chair's, and clears the notice.
    await user.click(within(region).getByRole('button', { name: 'Previous item' }))
    await waitFor(() => {
      expect(state.moves[1]).toEqual({ itemId: 'i5', ifMatch: '"4"' })
    })
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })

  it('names the secretary to the chair, and tells the chair why they present', async () => {
    const user = userEvent.setup()
    const state: Backend = {
      current: progress('i5', 3),
      mine: 'PRESENT',
      canPresent: true,
      presentingAs: 'CHAIR',
      moves: [],
    }
    backend(state)
    show(chair)
    const region = await strip()
    expect(
      await screen.findByText(
        'You chair this meeting and are recorded as present, so you move the item in progress; so do the secretaries.',
      ),
    ).toBeInTheDocument()
    state.current = progress('i6', 4)
    state.refuse = { status: 409, reason: 'PROGRESS_MOVED', title: 'Conflict', seq: 4, itemId: 'i6' }
    await user.click(within(region).getByRole('button', { name: 'Next item' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Nasrin Akter, the secretary, moved to item 6.')
  })

  it('is not shown to a chair who is not recorded as present, nor to a member', async () => {
    backend({ current: progress('i5', 3), mine: 'EXPECTED', moves: [] })
    const { unmount } = show(chair)
    expect(await screen.findByRole('switch', { name: 'Follow the meeting' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'The item in progress' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /current item/ })).not.toBeInTheDocument()
    unmount()
    show(member)
    expect(await screen.findByRole('switch', { name: 'Follow the meeting' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'The item in progress' })).not.toBeInTheDocument()
  })

  it('gives the strip to a vice-chair presiding while the chair is absent (the server says canPresent)', async () => {
    const user = userEvent.setup()
    const state: Backend = {
      current: progress('i5', 3),
      mine: 'PRESENT',
      canPresent: true,
      presentingAs: 'VICE_CHAIR',
      moves: [],
    }
    backend(state)
    show(member)
    const region = await strip()
    expect(
      await screen.findByText('You preside as vice-chair, so you move the item in progress; so do the secretaries.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: 'Follow the meeting' })).not.toBeInTheDocument()
    await user.click(within(region).getByRole('button', { name: 'Next item' }))
    await waitFor(() => {
      expect(state.moves).toEqual([{ itemId: 'i6', ifMatch: '"3"' }])
    })
  })

  it('words a vice-chair who is an officer (no chair in office) as the vice-chair, not the chair', async () => {
    backend({ current: progress('i5', 3), mine: 'PRESENT', canPresent: true, presentingAs: 'VICE_CHAIR', moves: [] })
    show(chair)
    await strip()
    expect(
      await screen.findByText('You preside as vice-chair, so you move the item in progress; so do the secretaries.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/You chair this meeting/)).not.toBeInTheDocument()
  })

  it('tells a chair recused from the item in progress that they do not preside over it, with no controls', async () => {
    backend({ current: progress('i5', 3), mine: 'PRESENT', presidingRecused: true, moves: [] })
    const { container } = show(chair, agenda('i5'))
    expect(
      await screen.findByText(
        'You are recused from this item, so you do not preside over it: the vice-chair or a secretary moves the meeting on. You preside again from the next item.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'The item in progress' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /current item/ })).not.toBeInTheDocument()
    // The item still says the chair will be asked to leave the room (RecusedNow, unchanged).
    expect(screen.getByText('This item is in progress now.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('says a refusal in words', async () => {
    const user = userEvent.setup()
    const state: Backend = { current: progress('i5', 3), mine: 'EXPECTED', moves: [] }
    backend(state)
    show(meeting)
    const region = await strip()
    await within(region).findByText('Now: item 5 — Credit facility, ABC Ltd')
    state.refuse = { status: 409, reason: 'WRONG_STATE', title: 'Conflict' }
    await user.click(within(region).getByRole('button', { name: 'Next item' }))
    expect(
      await screen.findByText('The meeting is not in progress, so the item cannot be changed.'),
    ).toBeInTheDocument()
  })
})

describe('following the meeting (E07 T6, board B8)', () => {
  it('takes a member following to each new item and says it politely, without moving the focus', async () => {
    const state: Backend = { current: progress('i4', 1), mine: 'PRESENT', moves: [] }
    backend(state)
    const { container } = show(member)
    const follow = await screen.findByRole('switch', { name: 'Follow the meeting' })
    expect(follow).toBeChecked()
    expect(
      screen.getByText('The page moves to the item in progress. It stops when you scroll or open a paper.'),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(card('Action taken')).toHaveAttribute('aria-current', 'step')
    })
    // Nothing is announced or scrolled when the page opens.
    expect(scrolled).toEqual([])
    expect(screen.getByRole('status')).toHaveTextContent('')
    await expectNoA11yViolations(container)

    const focused = document.activeElement
    state.current = progress('i6', 2, { name: 'Abdul Kader', role: 'CHAIR' })
    await hint()
    await waitFor(() => {
      expect(card('Jamuna')).toHaveAttribute('aria-current', 'step')
    })
    expect(scrolled).toEqual(['i6'])
    expect(screen.getByRole('status')).toHaveTextContent('Now: item 6, Jamuna Steel Mills')
    expect(document.activeElement).toBe(focused)
    expect(screen.queryByRole('button', { name: 'Go to it' })).not.toBeInTheDocument()
  })

  it('pauses when the member scrolls, shows the chip, and Go to it follows again', async () => {
    const user = userEvent.setup()
    const state: Backend = { current: progress('i4', 1), mine: 'PRESENT', moves: [] }
    backend(state)
    const { container } = show(member)
    const follow = await screen.findByRole('switch', { name: 'Follow the meeting' })
    await waitFor(() => {
      expect(card('Action taken')).toHaveAttribute('aria-current', 'step')
    })
    act(() => {
      window.dispatchEvent(new WheelEvent('wheel', { deltaY: 200 }))
    })
    expect(follow).not.toBeChecked()

    state.current = progress('i6', 2)
    await hint()
    await waitFor(() => {
      expect(card('Jamuna')).toHaveAttribute('aria-current', 'step')
    })
    // Paused: the page stays where the member is; the chip says where the meeting is.
    expect(scrolled).toEqual([])
    expect(screen.getByText('Now: item 6')).toBeInTheDocument()
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Go to it' }))
    expect(scrolled).toEqual(['i6'])
    expect(card('Jamuna')).toHaveFocus()
    expect(follow).toBeChecked()
    expect(screen.queryByRole('button', { name: 'Go to it' })).not.toBeInTheDocument()
  })

  it('pauses when a paper opens, and by the switch', async () => {
    const user = userEvent.setup()
    backend({ current: progress('i4', 1), mine: 'PRESENT', moves: [] })
    const { unmount } = show(member, agenda(), true)
    expect(await screen.findByRole('switch', { name: 'Follow the meeting' })).not.toBeChecked()
    expect(await screen.findByRole('button', { name: 'Go to it' })).toBeInTheDocument()
    unmount()

    show(member)
    const follow = await screen.findByRole('switch', { name: 'Follow the meeting' })
    await user.click(follow)
    expect(follow).not.toBeChecked()
    expect(await screen.findByRole('button', { name: 'Go to it' })).toBeInTheDocument()
    await user.click(follow)
    expect(follow).toBeChecked()
  })

  it('tells a recused member when their item comes up', async () => {
    const state: Backend = { current: progress('i4', 1), mine: 'PRESENT', moves: [] }
    backend(state)
    show(member, agenda('i5'))
    await screen.findByRole('switch', { name: 'Follow the meeting' })
    expect(screen.queryByText('This item is in progress now.')).not.toBeInTheDocument()
    state.current = progress('i5', 2)
    await hint()
    expect(await screen.findByText('This item is in progress now.')).toBeInTheDocument()
    expect(
      screen.getByText('You will be asked to leave the room for this item. Its papers are not shown to you.'),
    ).toBeInTheDocument()
  })
})

describe('the live status (E07 T6, board B8)', () => {
  it('says Live while the stream holds the meeting, and the polling interval otherwise', async () => {
    const store = new LiveStore()
    const { container } = renderWithProviders(
      <CatalogueGate parts={['meetingPage']}>
        <LiveContext.Provider value={store}>
          <LiveStatus meetingId="m1" />
        </LiveContext.Provider>
      </CatalogueGate>,
    )
    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('Updates every 15 seconds')
    act(() => {
      store.publish({ state: 'connecting', topics: [] })
    })
    expect(status).toHaveTextContent('')
    act(() => {
      store.publish({ state: 'live', meetingId: 'm1', topics: ['user', 'meeting'] })
    })
    expect(status).toHaveTextContent('Live')
    await expectNoA11yViolations(container)
    // The user's topic alone (the meeting's refused) still polls the meeting's screens.
    act(() => {
      store.publish({ state: 'live', topics: ['user'] })
    })
    expect(status).toHaveTextContent('Updates every 15 seconds')
    act(() => {
      store.publish({ state: 'polling', topics: [] })
    })
    expect(status).toHaveTextContent('Updates every 15 seconds')
  })

  it('reads in Arabic, right to left', async () => {
    const state: Backend = { current: progress('i5', 3), mine: 'EXPECTED', moves: [] }
    backend(state)
    renderWithProviders(
      <CatalogueGate parts={['meetingPage', 'meetingAttendance', 'declarations']}>
        <LiveMeetingProvider meeting={meeting} agenda={agenda()} paperOpen={false}>
          <PresenterStrip />
          <LiveStatus meetingId="m1" />
        </LiveMeetingProvider>
      </CatalogueGate>,
      { locale: 'ar' },
    )
    const region = await screen.findByRole('region', { name: 'البند الجاري' })
    expect(within(region).getByRole('button', { name: /البند التالي/ })).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: /البند السابق/ })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    expect(screen.getByText('تحديث كل 15 ثانية')).toBeInTheDocument()
  })
})

describe('the notes beside the item, live (E07 T6, design §9 L3)', () => {
  const notes = (seq: number, text: string, name = 'Nasrin Akter'): ItemNoteResponse => ({
    itemId: 'i5',
    seq,
    text,
    savedAt: '2026-11-18T03:58:00Z',
    savedBy: { id: 'u7', name },
  })

  function notesBackend(state: {
    notes: ItemNoteResponse
    saves: { text: string; ifMatch: string | null }[]
    /** Another officer's version, saved while this editor's save is in flight (it then gets 412). */
    theirs?: ItemNoteResponse
  }) {
    server.use(
      sessionHandler(signedInSession()),
      csrfHandler(),
      http.get(`${API}/meetings/m1/items/i5/notes`, () => HttpResponse.json<ItemNoteResponse>(state.notes)),
      http.put(`${API}/meetings/m1/items/i5/notes`, async ({ request }) => {
        const body = (await request.json()) as { text: string }
        state.saves.push({ text: body.text, ifMatch: request.headers.get('If-Match') })
        if (state.theirs) {
          state.notes = state.theirs
          state.theirs = undefined
          return HttpResponse.json({ status: 412, title: 'Precondition Failed' }, { status: 412 })
        }
        state.notes = notes(state.notes.seq + 1, body.text, 'Abdul Kader')
        return HttpResponse.json<ItemNoteResponse>(state.notes)
      }),
    )
  }

  function showNotes() {
    return renderWithProviders(
      <CatalogueGate parts={['decisions']}>
        <Client onClient={grab} />
        <NotesBox meetingId="m1" itemId="i5" timeZone="Asia/Dhaka" editable />
      </CatalogueGate>,
    )
  }

  it('takes another officer’s newer notes at once when nothing here is unsaved', async () => {
    const state = { notes: notes(2, 'Valuation discussed.'), saves: [] }
    notesBackend(state)
    showNotes()
    const box = await screen.findByRole('textbox', { name: /^Notes for the minutes/ })
    expect(box).toHaveValue('Valuation discussed.')
    state.notes = notes(3, 'Valuation discussed. Head of Credit to confirm the margin.', 'S. Ali')
    await hint()
    await waitFor(() => {
      expect(box).toHaveValue('Valuation discussed. Head of Credit to confirm the margin.')
    })
    expect(screen.getByText('Updated by S. Ali just now')).toBeInTheDocument()
    expect(state.saves).toEqual([])
  })

  it('offers Show theirs or Keep mine when this editor has unsaved text', async () => {
    const user = userEvent.setup()
    const state = { notes: notes(2, 'Valuation discussed.'), saves: [] as { text: string; ifMatch: string | null }[] }
    notesBackend(state)
    const { container } = showNotes()
    const box = await screen.findByRole('textbox', { name: /^Notes for the minutes/ })
    await user.type(box, ' Margin agreed.')
    state.notes = notes(3, 'Valuation discussed. Head of Credit to confirm.', 'S. Ali')
    await hint()
    expect(await screen.findByText('S. Ali saved newer notes.')).toBeInTheDocument()
    // Nothing overwritten and nothing saved, even when the box is left.
    expect(box).toHaveValue('Valuation discussed. Margin agreed.')
    await user.tab()
    expect(state.saves).toEqual([])
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Keep mine' }))
    await waitFor(() => {
      expect(state.saves).toEqual([{ text: 'Valuation discussed. Margin agreed.', ifMatch: '"3"' }])
    })
    expect(screen.queryByRole('button', { name: 'Show theirs' })).not.toBeInTheDocument()
    expect(box).toHaveValue('Valuation discussed. Margin agreed.')
  })

  it('keeps the typed text when another officer saved while this save was in flight (412), and offers theirs', async () => {
    const user = userEvent.setup()
    const state = {
      notes: notes(2, 'Valuation discussed.'),
      saves: [] as { text: string; ifMatch: string | null }[],
      theirs: notes(3, 'Valuation discussed. Head of Credit to confirm.', 'S. Ali') as ItemNoteResponse | undefined,
    }
    notesBackend(state)
    showNotes()
    const box = await screen.findByRole('textbox', { name: /^Notes for the minutes/ })
    await user.type(box, ' Margin agreed.')
    await user.tab()
    expect(await screen.findByText('S. Ali saved newer notes.')).toBeInTheDocument()
    expect(box).toHaveValue('Valuation discussed. Margin agreed.')
    expect(state.saves).toEqual([{ text: 'Valuation discussed. Margin agreed.', ifMatch: '"2"' }])

    await user.click(screen.getByRole('button', { name: 'Keep mine' }))
    await waitFor(() => {
      expect(state.saves[1]).toEqual({ text: 'Valuation discussed. Margin agreed.', ifMatch: '"3"' })
    })
    expect(box).toHaveValue('Valuation discussed. Margin agreed.')
  })

  it('shows theirs on request', async () => {
    const user = userEvent.setup()
    const state = { notes: notes(2, 'Valuation discussed.'), saves: [] as { text: string; ifMatch: string | null }[] }
    notesBackend(state)
    showNotes()
    const box = await screen.findByRole('textbox', { name: /^Notes for the minutes/ })
    await user.type(box, ' Mine.')
    state.notes = notes(3, 'Theirs.', 'S. Ali')
    await hint()
    await user.click(await screen.findByRole('button', { name: 'Show theirs' }))
    expect(box).toHaveValue('Theirs.')
    expect(screen.getByText('Updated by S. Ali just now')).toBeInTheDocument()
    expect(state.saves).toEqual([])
  })
})

describe('the notes hint (E07 T6)', () => {
  it('reads the notes of that meeting again (the open editor at once), no other meeting’s', async () => {
    vi.useFakeTimers()
    try {
      const queryClient = new QueryClient()
      const key = (meetingId: string) => [{ _id: 'getItemNotes', path: { meetingId, itemId: 'i5' } }]
      queryClient.setQueryData(key('m1'), { seq: 1 })
      queryClient.setQueryData(key('m2'), { seq: 1 })
      new LiveHints(queryClient).hint('meeting.notes', 'm1')
      await vi.advanceTimersByTimeAsync(300)
      expect(queryClient.getQueryState(key('m1'))?.isInvalidated).toBe(true)
      expect(queryClient.getQueryState(key('m2'))?.isInvalidated).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})
